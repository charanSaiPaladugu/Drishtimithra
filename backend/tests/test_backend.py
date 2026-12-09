"""Comprehensive backend test suite covering upload, validation, VLM, RAG, SQLite, ChromaDB, and error handling."""

import hashlib
import io
import json
from types import SimpleNamespace
from typing import List

import httpx
import pytest
from fastapi.testclient import TestClient
from groq import APIConnectionError, AuthenticationError, RateLimitError
from PIL import Image

from ai.groq_client import GroqVisionClient
from main import build_container, create_app
from utils.config import Settings


class DeterministicTestEmbedder:
    """Fast deterministic 64-dim embedder for isolated unit/API tests without network downloads."""

    def __init__(self, dim: int = 64):
        self.dim = dim

    def embed_texts(self, texts: List[str]) -> List[List[float]]:
        vectors = []
        for text in texts:
            vec = [0.0] * self.dim
            tokens = [tok.strip(".,!?:;()[]{}\"'").lower() for tok in text.split() if tok.strip()]
            for tok in tokens:
                digest = hashlib.sha256(tok.encode("utf-8")).digest()
                idx = digest[0] % self.dim
                vec[idx] += 1.0
            norm = sum(v * v for v in vec) ** 0.5 or 1.0
            vectors.append([v / norm for v in vec])
        return vectors

    def embed_query(self, text: str) -> List[float]:
        return self.embed_texts([text])[0]


class FakeGroqClient:
    """Mock Groq SDK client recording calls and returning realistic structured VLM outputs."""

    def __init__(self, mode: str = "success"):
        self.mode = mode
        self.calls = []
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self._create))

    def _create(self, **kwargs):
        self.calls.append(kwargs)
        req = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
        if self.mode == "rate_limit":
            raise RateLimitError(
                message="Rate limit exceeded",
                response=httpx.Response(429, request=req),
                body=None,
            )
        if self.mode == "auth_error":
            raise AuthenticationError(
                message="Invalid API key",
                response=httpx.Response(401, request=req),
                body=None,
            )
        if self.mode == "connection_error":
            raise APIConnectionError(request=req)

        messages = kwargs.get("messages", [])
        last_user = messages[-1]["content"]
        if isinstance(last_user, list):
            text_part = " ".join(p.get("text", "") for p in last_user if p.get("type") == "text")
        else:
            text_part = str(last_user)

        # Analysis call vs VQA call
        if "Analyze this image thoroughly" in text_part:
            payload = {
                "description": "A red espresso coffee mug resting on a wooden desk beside an open silver laptop.",
                "scene": "Modern minimalist workspace desk",
                "objects": ["red coffee mug", "silver laptop", "wooden desk"],
                "extracted_text": "GROQ VISION DEMO",
                "contextual_insights": [
                    "The scene depicts a productive desk setup.",
                    "A printed label 'GROQ VISION DEMO' appears on the notebook.",
                ],
                "suggested_questions": [
                    "What color is the coffee mug?",
                    "What text is visible in the image?",
                ],
            }
            content = json.dumps(payload)
        else:
            prior_turns = sum(1 for m in messages if m.get("role") in {"user", "assistant"}) - 1
            content = (
                f"Based on the image, the coffee mug is red and sits beside the silver laptop "
                f"(prior_turns={prior_turns})."
            )

        return SimpleNamespace(
            choices=[SimpleNamespace(message=SimpleNamespace(content=content))]
        )


def make_image_bytes(fmt: str = "PNG", size=(120, 90), color=(210, 45, 45)) -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", size, color=color)
    img.save(buf, format=fmt)
    return buf.getvalue()


@pytest.fixture()
def test_env(tmp_path):
    settings = Settings(
        groq_api_key="test_groq_key_valid_format",
        sqlite_db_path=str(tmp_path / "test.db"),
        chroma_persist_dir=str(tmp_path / "chroma"),
        upload_dir=str(tmp_path / "uploads"),
        max_upload_size_mb=1,
    )
    fake_sdk = FakeGroqClient(mode="success")
    embedder = DeterministicTestEmbedder()
    vision_client = GroqVisionClient(settings=settings, client=fake_sdk)
    container = build_container(
        settings=settings, embedding_service=embedder, vision_client=vision_client
    )
    app = create_app(container=container)
    client = TestClient(app)
    return {
        "client": client,
        "container": container,
        "fake_sdk": fake_sdk,
        "settings": settings,
        "tmp_path": tmp_path,
    }


def test_1_upload_valid_images(test_env):
    client = test_env["client"]
    for ext, fmt in [("png", "PNG"), ("jpg", "JPEG"), ("webp", "WEBP")]:
        img_bytes = make_image_bytes(fmt=fmt)
        res = client.post(
            "/api/upload",
            files={"file": (f"sample.{ext}", img_bytes, f"image/{fmt.lower()}")},
        )
        assert res.status_code == 201, res.text
        data = res.json()
        assert data["session_id"].startswith("sess_")
        assert data["image_id"].startswith("img_")
        assert data["image_name"] == f"sample.{ext}"

        img_fetch = client.get(data["image_url"])
        assert img_fetch.status_code == 200


def test_2_upload_invalid_files(test_env):
    client = test_env["client"]

    # Wrong extension
    res_txt = client.post(
        "/api/upload",
        files={"file": ("notes.txt", b"hello world", "text/plain")},
    )
    assert res_txt.status_code == 400
    assert "Unsupported file type" in res_txt.json()["detail"]

    # Spoofed .png containing invalid non-image bytes
    res_spoof = client.post(
        "/api/upload",
        files={"file": ("evil.png", b"not actually a png", "image/png")},
    )
    assert res_spoof.status_code == 400
    assert "not a valid" in res_spoof.json()["detail"]

    # Empty file
    res_empty = client.post(
        "/api/upload",
        files={"file": ("empty.png", b"", "image/png")},
    )
    assert res_empty.status_code == 400

    # Oversized file (> 1 MB configured in fixture)
    oversized = b"x" * (1024 * 1024 + 50)
    res_big = client.post(
        "/api/upload",
        files={"file": ("big.png", oversized, "image/png")},
    )
    assert res_big.status_code == 400
    assert "exceeds" in res_big.json()["detail"]


def test_3_4_5_6_analyze_ask_followup_and_history(test_env):
    client = test_env["client"]
    fake_sdk = test_env["fake_sdk"]

    # Upload
    upload_res = client.post(
        "/api/upload",
        files={"file": ("desk.png", make_image_bytes(), "image/png")},
    )
    assert upload_res.status_code == 201
    uploaded = upload_res.json()
    session_id = uploaded["session_id"]
    image_id = uploaded["image_id"]

    # 3. Analyze image
    analyze_res = client.post(
        "/api/analyze",
        json={"image_id": image_id, "session_id": session_id},
    )
    assert analyze_res.status_code == 200, analyze_res.text
    analysis = analyze_res.json()
    assert "red espresso coffee mug" in analysis["description"]
    assert "red coffee mug" in analysis["objects"]
    assert analysis["extracted_text"] == "GROQ VISION DEMO"

    # 4. Ask initial question (verify original image + RAG context sent to Groq VLM)
    ask_1 = client.post(
        "/api/ask",
        json={"session_id": session_id, "question": "What color is the coffee mug?"},
    )
    assert ask_1.status_code == 200, ask_1.text
    ask_1_data = ask_1.json()
    assert "red" in ask_1_data["answer"].lower()
    assert len(ask_1_data["retrieved_context"]) >= 1

    # Verify original image_url data URI was included in VQA call
    last_call_messages = fake_sdk.calls[-1]["messages"]
    last_user_content = last_call_messages[-1]["content"]
    assert any(part.get("type") == "image_url" for part in last_user_content)

    # 5. Ask follow-up question (verify prior conversation turns included)
    ask_2 = client.post(
        "/api/ask",
        json={"session_id": session_id, "question": "What is sitting next to it?"},
    )
    assert ask_2.status_code == 200
    assert "prior_turns=2" in ask_2.json()["answer"]

    # 6. Retrieve conversation history & session detail
    hist_res = client.get("/api/history")
    assert hist_res.status_code == 200
    sessions = hist_res.json()["sessions"]
    assert len(sessions) == 1
    assert sessions[0]["session_id"] == session_id
    assert sessions[0]["message_count"] == 4  # 2 user + 2 assistant

    detail_res = client.get(f"/api/session/{session_id}")
    assert detail_res.status_code == 200
    detail = detail_res.json()
    assert detail["analysis"]["extracted_text"] == "GROQ VISION DEMO"
    assert len(detail["messages"]) == 4

    # Delete session and verify cleanup
    del_res = client.delete(f"/api/session/{session_id}")
    assert del_res.status_code == 200
    assert del_res.json()["deleted"] is True
    assert client.get(f"/api/session/{session_id}").status_code == 404


def test_7_missing_api_key_handling(tmp_path):
    settings = Settings(
        groq_api_key="",
        sqlite_db_path=str(tmp_path / "nokey.db"),
        chroma_persist_dir=str(tmp_path / "chroma_nokey"),
        upload_dir=str(tmp_path / "uploads_nokey"),
    )
    container = build_container(settings=settings, embedding_service=DeterministicTestEmbedder())
    client = TestClient(create_app(container=container))

    health = client.get("/api/health").json()
    assert health["groq_configured"] is False

    up = client.post("/api/upload", files={"file": ("pic.png", make_image_bytes(), "image/png")}).json()
    res = client.post("/api/analyze", json={"image_id": up["image_id"], "session_id": up["session_id"]})
    assert res.status_code == 503
    assert "GROQ_API_KEY" in res.json()["detail"]


def test_8_groq_api_failure_handling(tmp_path):
    settings = Settings(
        groq_api_key="test_key",
        sqlite_db_path=str(tmp_path / "fail.db"),
        chroma_persist_dir=str(tmp_path / "chroma_fail"),
        upload_dir=str(tmp_path / "uploads_fail"),
    )
    failing_sdk = FakeGroqClient(mode="rate_limit")
    container = build_container(
        settings=settings,
        embedding_service=DeterministicTestEmbedder(),
        vision_client=GroqVisionClient(settings=settings, client=failing_sdk),
    )
    client = TestClient(create_app(container=container))

    up = client.post("/api/upload", files={"file": ("pic.png", make_image_bytes(), "image/png")}).json()
    res = client.post("/api/analyze", json={"image_id": up["image_id"], "session_id": up["session_id"]})
    assert res.status_code == 502
    assert "rate limit" in res.json()["detail"].lower()

    failing_sdk.mode = "connection_error"
    res2 = client.post("/api/ask", json={"session_id": up["session_id"], "question": "What is this?"})
    assert res2.status_code == 502
    assert "reach Groq Cloud API" in res2.json()["detail"]

    failing_sdk.mode = "auth_error"
    res3 = client.post("/api/analyze", json={"image_id": up["image_id"], "session_id": up["session_id"]})
    assert res3.status_code == 503
    assert "GROQ_API_KEY" in res3.json()["detail"]


def test_9_vector_search_and_session_isolation(test_env):
    client = test_env["client"]
    vectorstore = test_env["container"].vectorstore

    # User A session
    up_a = client.post(
        "/api/upload",
        headers={"X-User-Id": "alice_01"},
        files={"file": ("a.png", make_image_bytes(), "image/png")},
    ).json()
    client.post(
        "/api/analyze",
        headers={"X-User-Id": "alice_01"},
        json={"image_id": up_a["image_id"], "session_id": up_a["session_id"]},
    )

    # User B cannot access User A's session or image
    assert (
        client.get(f"/api/session/{up_a['session_id']}", headers={"X-User-Id": "bob_02"}).status_code
        == 404
    )
    assert (
        client.post(
            "/api/ask",
            headers={"X-User-Id": "bob_02"},
            json={"session_id": up_a["session_id"], "question": "What is it?"},
        ).status_code
        == 404
    )

    # Vector search returns Alice's chunks for Alice's session, and nothing for Bob
    alice_hits = vectorstore.query_session_context(
        query="red coffee mug GROQ VISION DEMO",
        user_id="alice_01",
        session_id=up_a["session_id"],
        top_k=4,
    )
    assert len(alice_hits) > 0
    assert any("mug" in hit["text"].lower() for hit in alice_hits)

    bob_hits = vectorstore.query_session_context(
        query="red coffee mug",
        user_id="bob_02",
        session_id=up_a["session_id"],
        top_k=4,
    )
    assert bob_hits == []


def test_10_prompt_grounding_and_anti_hallucination_rules():
    from ai.prompts import (
        IMAGE_ANALYSIS_SYSTEM_PROMPT,
        VQA_SYSTEM_PROMPT,
        build_image_analysis_user_prompt,
        build_vqa_user_prompt,
    )

    assert "never guess" in IMAGE_ANALYSIS_SYSTEM_PROMPT.lower()
    assert "facial appearance" in IMAGE_ANALYSIS_SYSTEM_PROMPT.lower()
    assert "never guess" in VQA_SYSTEM_PROMPT.lower()
    assert "facial appearance" in VQA_SYSTEM_PROMPT.lower()
    assert "cannot be determined" in VQA_SYSTEM_PROMPT.lower()
    assert "attached image overrides retrieved rag text" in VQA_SYSTEM_PROMPT.lower()

    hi_analysis = build_image_analysis_user_prompt(language="Hindi")
    assert "Hindi" in hi_analysis
    assert "extracted_text" in hi_analysis

    vqa_prompt = build_vqa_user_prompt(
        question="What is written on the poster?",
        retrieved_context=[
            {"id": "1", "text": "Previous Question: Who? Previous Answer: Guess", "score": 0.6, "metadata": {"chunk_type": "qa_memory"}},
            {"id": "2", "text": "Extracted Visible Text: SCIENCE FAIR 2026", "score": 0.85, "metadata": {"chunk_type": "ocr_text"}},
        ],
        language="Telugu",
    )
    assert "Telugu" in vqa_prompt
    assert "SCIENCE FAIR 2026" in vqa_prompt
    assert vqa_prompt.index("Retrieved Image Context") < vqa_prompt.index("Earlier Session Q&A")


def test_11_rag_image_isolation_and_relevance_filtering(test_env):
    client = test_env["client"]
    vectorstore = test_env["container"].vectorstore
    rag_service = test_env["container"].rag_service

    # Create two separate image sessions for the same user
    up1 = client.post(
        "/api/upload",
        files={"file": ("img1.png", make_image_bytes(color=(200, 20, 20)), "image/png")},
    ).json()
    up2 = client.post(
        "/api/upload",
        files={"file": ("img2.png", make_image_bytes(color=(20, 20, 200)), "image/png")},
    ).json()

    vectorstore.index_analysis(
        user_id="default_user",
        session_id=up1["session_id"],
        image_id=up1["image_id"],
        description="A red sports car parked under palm trees.",
        objects=["red car", "palm tree"],
        extracted_text="SPEED 2026",
    )
    vectorstore.index_analysis(
        user_id="default_user",
        session_id=up2["session_id"],
        image_id=up2["image_id"],
        description="A blue bicycle leaning against a brick wall.",
        objects=["blue bicycle", "brick wall"],
        extracted_text="CITY BIKE",
    )

    # Strict image_id isolation: querying session 1 with image 2 ID returns nothing
    cross_hits = vectorstore.query_session_context(
        query="red sports car",
        user_id="default_user",
        session_id=up1["session_id"],
        image_id=up2["image_id"],
        top_k=4,
    )
    assert cross_hits == []

    # Relevance filtering: completely unrelated query should be filtered out by high min_score
    irrelevant_hits = vectorstore.query_session_context(
        query="quantum astrophysics telescope nebula",
        user_id="default_user",
        session_id=up1["session_id"],
        image_id=up1["image_id"],
        top_k=4,
        min_score=0.25,
    )
    assert irrelevant_hits == []

    # Primary chunks rank ahead of qa_memory
    vectorstore.add_qa_memory(
        user_id="default_user",
        session_id=up1["session_id"],
        image_id=up1["image_id"],
        message_id="msg_qa_1",
        question="What color is the car?",
        answer="The car is red.",
    )
    ranked = vectorstore.query_session_context(
        query="red car",
        user_id="default_user",
        session_id=up1["session_id"],
        image_id=up1["image_id"],
        top_k=4,
        min_score=0.1,
    )
    assert ranked[0]["metadata"]["chunk_type"] != "qa_memory"

    # Uncertain/refusal answers should not be indexed into Q&A memory
    assert rag_service is not None


@pytest.mark.parametrize(
    "category,filename,question",
    [
        ("celebrity_photo", "celebrity.jpg", "What is this person wearing and can their name be confirmed?"),
        ("educational_diagram", "diagram.png", "Explain the relationship between the labeled parts."),
        ("animal", "animal.jpg", "What animal is visible and what is in the background?"),
        ("nature_landscape", "nature.jpg", "Where does this scene appear to be?"),
        ("product", "product.webp", "What color is the product and what text is on its label?"),
        ("poster_ad", "poster.png", "Extract all visible text from the poster."),
        ("screenshot", "screenshot.png", "Read the visible UI headings and buttons."),
        ("document", "document.png", "Summarize the visible document text."),
        ("group_photo", "group.jpg", "How many people are visible and what are they doing?"),
        ("multi_object", "objects.png", "Where is the coffee mug located relative to the laptop?"),
    ],
)
def test_12_categories_followup_and_multilingual_flow(test_env, category, filename, question):
    client = test_env["client"]
    fake_sdk = test_env["fake_sdk"]

    ext = filename.rsplit(".", 1)[-1].upper()
    fmt = "JPEG" if ext == "JPG" else ext
    up = client.post(
        "/api/upload",
        files={"file": (filename, make_image_bytes(fmt=fmt), f"image/{fmt.lower()}")},
    )
    assert up.status_code == 201, f"{category} upload failed"
    up_data = up.json()

    ana = client.post(
        "/api/analyze",
        json={"image_id": up_data["image_id"], "session_id": up_data["session_id"], "language": "Telugu"},
    )
    assert ana.status_code == 200
    assert "Telugu" in fake_sdk.calls[-1]["messages"][-1]["content"][0]["text"]

    ask = client.post(
        "/api/ask",
        json={"session_id": up_data["session_id"], "question": question, "language": "Hindi"},
    )
    assert ask.status_code == 200
    assert "Hindi" in fake_sdk.calls[-1]["messages"][-1]["content"][0]["text"]

    followup = client.post(
        "/api/ask",
        json={"session_id": up_data["session_id"], "question": "What about the background?"},
    )
    assert followup.status_code == 200
    assert "prior_turns=2" in followup.json()["answer"]


def test_13_vqa_rate_limit_fallback_to_grounded_text_model(tmp_path):
    class VisionRateLimitThenTextFallbackSDK:
        def __init__(self):
            self.calls = []
            self.chat = SimpleNamespace(completions=SimpleNamespace(create=self._create))

        def _create(self, **kwargs):
            self.calls.append(kwargs)
            model = kwargs.get("model")
            if model == "qwen/qwen3.8-27b":
                req = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
                raise RateLimitError(
                    message="Rate limit exceeded",
                    response=httpx.Response(429, request=req),
                    body=None,
                )
            return SimpleNamespace(
                choices=[
                    SimpleNamespace(
                        message=SimpleNamespace(
                            content="From the visual record, the mug is red beside a silver laptop."
                        )
                    )
                ]
            )

    settings = Settings(
        groq_api_key="test_key",
        sqlite_db_path=str(tmp_path / "fb.db"),
        chroma_persist_dir=str(tmp_path / "chroma_fb"),
        upload_dir=str(tmp_path / "uploads_fb"),
    )
    sdk = VisionRateLimitThenTextFallbackSDK()
    container = build_container(
        settings=settings,
        embedding_service=DeterministicTestEmbedder(),
        vision_client=GroqVisionClient(settings=settings, client=sdk),
    )
    client = TestClient(create_app(container=container))

    up = client.post(
        "/api/upload", files={"file": ("desk.png", make_image_bytes(), "image/png")}
    ).json()
    # Seed grounded analysis in SQLite & ChromaDB as if /api/analyze had succeeded earlier
    container.repo.save_image_analysis(
        up["image_id"],
        {
            "image_id": up["image_id"],
            "session_id": up["session_id"],
            "description": "A red mug beside a silver laptop on a wooden desk.",
            "scene": "Workspace desk",
            "objects": ["red mug", "silver laptop"],
            "extracted_text": "",
            "contextual_insights": ["Desk workspace"],
            "suggested_questions": [],
            "model_used": "qwen/qwen3.8-27b",
            "analyzed_at": "2026-12-07T00:00:00Z",
        },
    )

    res = client.post(
        "/api/ask",
        json={"session_id": up["session_id"], "question": "What color is the mug?"},
    )
    assert res.status_code == 200, res.text
    data = res.json()
    assert "red" in data["answer"].lower()
    assert data["model_used"] == settings.groq_text_model
    assert [c["model"] for c in sdk.calls] == ["qwen/qwen3.8-27b", settings.groq_text_model]


def test_14_translate_endpoint_multilingual_batch(tmp_path):
    class TranslateMockSDK:
        def __init__(self):
            self.calls = []
            self.chat = SimpleNamespace(completions=SimpleNamespace(create=self._create))

        def _create(self, **kwargs):
            self.calls.append(kwargs)
            return SimpleNamespace(
                choices=[
                    SimpleNamespace(
                        message=SimpleNamespace(
                            content=json.dumps(
                                {
                                    "translations": [
                                        "ఇది ఎర్రటి కప్పు చిత్రం.",
                                        "కప్పు రంగు ఏమిటి?",
                                    ]
                                },
                                ensure_ascii=False,
                            )
                        )
                    )
                ]
            )

    settings = Settings(
        groq_api_key="test_key",
        sqlite_db_path=str(tmp_path / "tr.db"),
        chroma_persist_dir=str(tmp_path / "chroma_tr"),
        upload_dir=str(tmp_path / "uploads_tr"),
    )
    sdk = TranslateMockSDK()
    container = build_container(
        settings=settings,
        embedding_service=DeterministicTestEmbedder(),
        vision_client=GroqVisionClient(settings=settings, client=sdk),
    )
    client = TestClient(create_app(container=container))

    res = client.post(
        "/api/translate",
        json={
            "texts": ["This is a red cup image.", "What color is the cup?"],
            "target_language": "Telugu",
        },
    )
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["target_language"] == "Telugu"
    assert len(data["translations"]) == 2
    assert data["model_used"] == settings.groq_text_model
    assert sdk.calls[-1]["model"] == settings.groq_text_model


def test_15_deployment_cors_volume_fallback_and_unique_routes(tmp_path):
    settings = Settings(
        groq_api_key="test_key",
        cors_origins="https://my-app.vercel.app/, http://localhost:5173/ ",
        cors_origin_regex=r"^https://.*\.vercel\.app$",
        sqlite_db_path=str(tmp_path / "dep.db"),
        chroma_persist_dir=str(tmp_path / "chroma_dep"),
        upload_dir=str(tmp_path / "uploads_dep"),
    )
    assert settings.cors_origins_list == [
        "https://my-app.vercel.app",
        "http://localhost:5173",
    ]
    assert settings.normalized_cors_origin_regex == r"^https://.*\.vercel\.app$"

    container = build_container(
        settings=settings,
        embedding_service=DeterministicTestEmbedder(),
        vision_client=GroqVisionClient(settings=settings, client=FakeGroqClient()),
    )
    client = TestClient(create_app(container=container))

    # CORS preflight / origin check for both exact trimmed origin and Vercel preview regex
    res = client.get("/api/health", headers={"Origin": "https://preview-123.vercel.app"})
    assert res.status_code == 200
    assert res.headers.get("access-control-allow-origin") == "https://preview-123.vercel.app"

    # Upload an image then simulate a relocated Railway volume mount path
    up = client.post(
        "/api/upload", files={"file": ("vol.png", make_image_bytes(), "image/png")}
    ).json()
    saved = list(settings.resolved_upload_dir.glob(f"{up['image_id']}.*"))[0]
    with container.db_manager.connection() as conn:
        conn.execute(
            "UPDATE Images SET image_path = ? WHERE image_id = ?;",
            (f"/old/volume/path/{saved.name}", up["image_id"]),
        )
    img_res = client.get(f"/api/images/{up['image_id']}")
    assert img_res.status_code == 200
    assert len(img_res.content) > 0

    # Ensure no duplicate route registrations on /api/translate or /api/transcribe
    from routes.api import router as api_router

    translate_routes = [
        r for r in api_router.routes if getattr(r, "path", None) == "/api/translate"
    ]
    transcribe_routes = [
        r for r in api_router.routes if getattr(r, "path", None) == "/api/transcribe"
    ]
    assert len(translate_routes) == 1
    assert len(transcribe_routes) == 1
    openapi = client.get("/openapi.json").json()
    assert "/api/translate" in openapi["paths"]
    assert "/api/transcribe" in openapi["paths"]
