"""Prompt engineering templates for image captioning, context extraction, and VQA."""

from typing import Any, Dict, List, Optional

IMAGE_ANALYSIS_SYSTEM_PROMPT = """You are an expert multimodal computer-vision and document-understanding assistant.
Your job is to inspect the provided image carefully and produce a thorough, accurate, structured analysis.

Rules:
1. Ground every observation strictly in what is visibly present in the image.
2. Do not invent unseen objects, unreadable words, or unsupported facts.
3. If no readable text is present, set "extracted_text" to "".
4. Return ONLY valid JSON matching the exact schema requested."""

IMAGE_ANALYSIS_USER_PROMPT = """Analyze this image thoroughly across four dimensions:
1. Detailed Image Captioning: Describe the overall scene, subjects, composition, colors, lighting, and activities.
2. Object & Visual Element Recognition: List key visible objects, people, symbols, UI elements, or landmarks.
3. Context & Activity Extraction: Infer practical, grounded context (setting, purpose, relationships, atmosphere).
4. Visible Text Extraction (OCR): Transcribe any legible signs, labels, documents, code, or captions verbatim.

Return ONLY a valid JSON object with this exact structure:
{
  "description": "A clear, detailed 2-4 sentence description of the image.",
  "scene": "Concise label and summary of the setting/environment.",
  "objects": ["object 1", "object 2", "object 3"],
  "extracted_text": "All legible text visible in the image, or empty string if none.",
  "contextual_insights": [
    "Grounded contextual insight 1",
    "Grounded contextual insight 2"
  ],
  "suggested_questions": [
    "Relevant follow-up question 1?",
    "Relevant follow-up question 2?",
    "Relevant follow-up question 3?"
  ]
}"""

VQA_SYSTEM_PROMPT = """You are an intelligent, grounded Visual Question Answering (VQA) assistant.
You are given:
1. The original uploaded image (always inspect it directly to answer visual questions).
2. Optional retrieved semantic context from prior image analysis and earlier conversation turns.
3. Conversation history for multi-turn follow-up continuity.

Guidelines:
- Answer clearly, accurately, and concisely in natural language.
- Base visual claims directly on the image. If a detail is obscured, too small, or not present in the image, state that clearly instead of guessing.
- Use retrieved context only to supplement your visual understanding, never to contradict what is directly visible in the image.
- Resolve pronouns and follow-up references (e.g., "it", "the one on the left", "what about the text?") using the conversation history and image."""


def build_vqa_user_prompt(
    question: str,
    retrieved_context: Optional[List[Dict[str, Any]]] = None,
    analysis_summary: Optional[Dict[str, Any]] = None,
) -> str:
    """Construct the user prompt combining retrieved RAG context and the user question."""
    sections: List[str] = []

    if retrieved_context:
        context_lines = [
            f"- [{item.get('metadata', {}).get('chunk_type', 'context')} | score={item.get('score', 0):.2f}] {item.get('text', '')}"
            for item in retrieved_context
            if item.get("text")
        ]
        if context_lines:
            sections.append(
                "Retrieved Semantic Context (supplementary memory from this session):\n"
                + "\n".join(context_lines)
            )
    elif analysis_summary and analysis_summary.get("description"):
        sections.append(
            f"Prior Image Summary:\n- Description: {analysis_summary.get('description', '')}"
        )

    sections.append(f"User Question:\n{question.strip()}")
    sections.append(
        "Inspect the attached image carefully and answer the user's question accurately."
    )
    return "\n\n".join(sections)
