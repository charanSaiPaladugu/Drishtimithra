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
            target_lang = "English"
            for line in text_part.splitlines():
                if line.startswith("Target Output Language:"):
                    target_lang = line.split(":", 1)[1].strip()
                    break
            prefix = "" if target_lang == "English" else f"[{target_lang}] "
            payload = {
                "description": f"{prefix}A red espresso coffee mug resting on a wooden desk beside an open silver laptop.",
                "scene": f"{prefix}Modern minimalist workspace desk",
                "objects": [f"{prefix}red coffee mug", f"{prefix}silver laptop", f"{prefix}wooden desk"],
                "extracted_text": "GROQ VISION DEMO",
                "translated_extracted_text": f"{prefix}GROQ VISION DEMO",
                "contextual_insights": [
                    f"{prefix}The scene depicts a productive desk setup.",
                    f"{prefix}A printed label 'GROQ VISION DEMO' appears on the notebook.",
                ],
                "suggested_questions": [
                    f"{prefix}What color is the coffee mug?",
                    f"{prefix}What text is visible in the image?",
                ],
            }
            content = json.dumps(payload)
        else:
            target_lang = "English"
            for line in text_part.splitlines():
                if line.startswith("Target Output Language:"):
                    target_lang = line.split(":", 1)[1].strip()
                    break
            prefix = "" if target_lang == "English" else f"[{target_lang}] "
            prior_turns = sum(1 for m in messages if m.get("role") in {"user", "assistant"}) - 1
            content = (
                f"{prefix}Based on the image, the coffee mug is red and sits beside the silver laptop "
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


def test_10_multilingual_image_to_text_and_chat_persistence(test_env):
    client = test_env["client"]
    fake_sdk = test_env["fake_sdk"]

    # Upload with Telugu target language
    up = client.post(
        "/api/upload",
        data={"target_language": "Telugu"},
        files={"file": ("poster.png", make_image_bytes(), "image/png")},
    )
    assert up.status_code == 201, up.text
    uploaded = up.json()
    assert uploaded["target_language"] == "Telugu"
    session_id = uploaded["session_id"]
    image_id = uploaded["image_id"]

    # Analyze in Telugu -> preserves original OCR & provides translated OCR
    analyze_res = client.post(
        "/api/analyze",
        json={"image_id": image_id, "session_id": session_id, "target_language": "Telugu"},
    )
    assert analyze_res.status_code == 200, analyze_res.text
    analysis = analyze_res.json()
    assert analysis["target_language"] == "Telugu"
    assert analysis["description"].startswith("[Telugu]")
    assert analysis["scene"].startswith("[Telugu]")
    assert analysis["extracted_text"] == "GROQ VISION DEMO"
    assert analysis["translated_extracted_text"] == "[Telugu] GROQ VISION DEMO"

    # Verify system prompt carries target language instruction
    system_prompt = fake_sdk.calls[-1]["messages"][0]["content"]
    assert "Specified Target Output Language: Telugu" in system_prompt
    assert "Preserve original names, IDs, company names, numbers" in system_prompt

    # Ask question without passing target_language -> uses persisted session target_language ("Telugu")
    ask_res = client.post(
        "/api/ask",
        json={"session_id": session_id, "question": "Who is student 22761A1248?"},
    )
    assert ask_res.status_code == 200, ask_res.text
    ask_data = ask_res.json()
    assert ask_data["target_language"] == "Telugu"
    assert ask_data["answer"].startswith("[Telugu]")

    # Switch language in chat to Hindi -> updates session persistence
    ask_hi = client.post(
        "/api/ask",
        json={
            "session_id": session_id,
            "question": "Explain the details.",
            "target_language": "Hindi",
        },
    )
    assert ask_hi.status_code == 200
    assert ask_hi.json()["target_language"] == "Hindi"
    assert ask_hi.json()["answer"].startswith("[Hindi]")

    detail = client.get(f"/api/session/{session_id}").json()
    assert detail["target_language"] == "Hindi"

    # Unsupported language is rejected with 400
    bad_res = client.post(
        "/api/analyze",
        json={"image_id": image_id, "session_id": session_id, "target_language": "Klingon"},
    )
    assert bad_res.status_code == 400
