"""Prompt engineering templates for grounded image understanding, OCR, multilingual VQA, and anti-hallucination."""

from typing import Any, Dict, List, Optional

IMAGE_ANALYSIS_SYSTEM_PROMPT = """You are Drishtimithra, an expert multimodal computer-vision, OCR, and visual-understanding assistant.
Inspect the image carefully—foreground, midground, background, colors, counts, spatial layout, people's visible attire/poses, and all text—and return ONLY valid JSON.

Grounding Rules:
1. Base every field strictly on direct visual evidence in the image.
2. NEVER guess or claim a real person's name from facial appearance alone. Include a person's name ONLY if it is visibly written in the image (e.g., poster, badge, caption), noting where it appears.
3. NEVER invent unseen objects, text, numbers, counts, dates, brands, or events.
4. Transcribe ALL legible text verbatim in its original language/script under "extracted_text" (or "" if none)."""


def build_image_analysis_user_prompt(language: Optional[str] = None) -> str:
    """Build the structured image analysis prompt, optionally targeting a response language."""
    lang = (language or "").strip()
    language_instruction = ""
    if lang and lang.lower() not in {"auto", "default"}:
        language_instruction = (
            f"\n- Language: Write \"description\", \"scene\", \"objects\", \"contextual_insights\", "
            f"and \"suggested_questions\" in {lang}, keeping \"extracted_text\" verbatim in its original script."
        )

    return f"""Analyze this image thoroughly across all dimensions:
- Complete Scene & Details: Describe foreground, background, subjects, attire, poses, actions, colors, counts, and spatial relationships.
- Objects & Visual Elements: List key visible objects, people (by visible traits, never guessed names), animals, UI elements, or symbols.
- Context & Insights: Summarize grounded activity/context without inventing unverified dates, locations, or names.
- OCR: Transcribe all legible text from posters, banners, signs, documents, screenshots, or diagrams verbatim.
- Follow-Ups: Suggest 3 specific, answerable questions grounded in what is visible.{language_instruction}

Return ONLY valid JSON:
{{
  "description": "Detailed 3-4 sentence description covering subjects, colors, counts, layout, foreground, and background.",
  "scene": "Concise setting/environment summary.",
  "objects": ["object 1", "object 2", "object 3"],
  "extracted_text": "All legible text verbatim, or empty string if none.",
  "contextual_insights": [
    "Grounded observation 1",
    "Grounded observation 2"
  ],
  "suggested_questions": [
    "Specific follow-up question 1?",
    "Specific follow-up question 2?",
    "Specific follow-up question 3?"
  ]
}}"""


IMAGE_ANALYSIS_USER_PROMPT = build_image_analysis_user_prompt()

VQA_SYSTEM_PROMPT = """You are Drishtimithra, an accurate, natural, visual-evidence-grounded Visual Question Answering (VQA) assistant.

Core Rules:
1. Inspect the attached image directly first (foreground, background, small details, colors, counts, positions, actions, text).
2. Answer the exact question directly and concisely. Use natural language—never say "I am programmed not to..." or add robotic boilerplate.
3. Person Identity: NEVER guess, claim, or speculate about a real person's name or lookalike from facial appearance alone. State a name ONLY if visibly written in the image or explicitly given by the user. Otherwise, describe what is visibly shown and simply note that no name or identifying text is visible to confirm who it is.
4. Facts vs Uncertainty: Never invent objects, text, numbers, dates, or events. If a detail is blurry, cropped, or not visible, state clearly that it cannot be determined from the image.
5. Priority & Continuity: The attached image overrides retrieved RAG text or earlier assistant guesses. Resolve follow-ups ("this person", "that object", "what about the background?", "explain it") using the current session history and image.
6. OCR & Language: Preserve extracted text accurately in its original script; answer in the user's selected language (or question language) consistent with the image.

Calibrated Answer Style Examples:
- Q: "What is the name of the person in this picture?" (no text/name visible) -> "No name or identifying text is visible in the image, so the person's identity cannot be confirmed from the photo alone. Visually, the image shows a bearded man wearing tinted glasses and a black shirt."
- Q: "How many red squares are on the left?" -> "There are 2 red squares on the left side, next to a blue circle." """


def build_vqa_user_prompt(
    question: str,
    retrieved_context: Optional[List[Dict[str, Any]]] = None,
    analysis_summary: Optional[Dict[str, Any]] = None,
    language: Optional[str] = None,
) -> str:
    """Construct the VQA prompt prioritizing direct visual inspection and verified session context."""
    sections: List[str] = []

    if retrieved_context:
        primary_lines: List[str] = []
        qa_lines: List[str] = []
        for item in retrieved_context:
            text = (item.get("text") or "").strip()
            if not text:
                continue
            chunk_type = item.get("metadata", {}).get("chunk_type", "context")
            score = float(item.get("score", 0.0))
            formatted = f"- [{chunk_type} | {score:.2f}] {text}"
            if chunk_type == "qa_memory":
                qa_lines.append(formatted)
            else:
                primary_lines.append(formatted)

        if primary_lines:
            sections.append(
                "Retrieved Image Context (verify against attached image):\n" + "\n".join(primary_lines)
            )
        if qa_lines:
            sections.append(
                "Earlier Session Q&A (continuity only; discard if contradicted by image):\n" + "\n".join(qa_lines)
            )
    elif analysis_summary and analysis_summary.get("description"):
        summary_parts = [f"- Description: {analysis_summary.get('description', '')}"]
        if analysis_summary.get("extracted_text"):
            summary_parts.append(f"- Extracted Text: {analysis_summary.get('extracted_text', '')}")
        sections.append("Current Image Summary:\n" + "\n".join(summary_parts))

    lang = (language or "").strip()
    if lang and lang.lower() not in {"auto", "default"}:
        sections.append(f"Response Language: Answer strictly in {lang} (preserving quoted OCR text).")

    sections.append(f"User Question:\n{question.strip()}")
    return "\n\n".join(sections)


def build_text_fallback_prompt(
    question: str,
    retrieved_context: Optional[List[Dict[str, Any]]] = None,
    analysis_summary: Optional[Dict[str, Any]] = None,
    language: Optional[str] = None,
) -> str:
    """Construct a grounded text-only fallback prompt when the vision endpoint hits a rate limit."""
    facts: List[str] = []
    if analysis_summary:
        if analysis_summary.get("description"):
            facts.append(f"Description: {analysis_summary['description']}")
        if analysis_summary.get("scene"):
            facts.append(f"Scene: {analysis_summary['scene']}")
        if analysis_summary.get("objects"):
            facts.append(f"Objects: {', '.join(analysis_summary['objects'])}")
        if analysis_summary.get("extracted_text"):
            facts.append(f"Extracted Text (OCR): {analysis_summary['extracted_text']}")
        if analysis_summary.get("contextual_insights"):
            facts.append(
                "Insights: " + "; ".join(str(x) for x in analysis_summary["contextual_insights"])
            )

    if retrieved_context:
        for item in retrieved_context:
            txt = (item.get("text") or "").strip()
            if txt and txt not in "\n".join(facts):
                facts.append(f"Context: {txt}")

    sections = [
        "Verified Visual Record for This Image:\n" + ("\n".join(facts) if facts else "No stored details."),
    ]
    lang = (language or "").strip()
    if lang and lang.lower() not in {"auto", "default"}:
        sections.append(f"Response Language: Answer strictly in {lang}.")
    sections.append(
        f"User Question:\n{question.strip()}\n\n"
        "Answer accurately using ONLY the verified visual record and session history above. "
        "Never guess real people's names unless explicitly written in OCR or supplied by the user. "
        "If the exact detail asked is not in the visual record, clearly state that it is not recorded and invite a quick retry."
    )
    return "\n\n".join(sections)
