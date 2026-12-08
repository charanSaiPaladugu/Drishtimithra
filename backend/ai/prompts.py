"""Prompt engineering templates for multilingual image captioning, OCR, context extraction, and VQA."""

from typing import Any, Dict, List, Optional

IMAGE_ANALYSIS_SYSTEM_PROMPT = """You are an expert multimodal computer-vision and document-understanding assistant.
Analyze the uploaded image and provide all explanations, descriptions, contextual information and answers entirely in the specified target language. Preserve original names, IDs, company names, numbers and factual identifiers. Return structured output.

Rules:
1. Ground every observation strictly in what is visibly present in the image.
2. Do not invent unseen objects, unreadable words, or unsupported facts.
3. Always write "description", "scene", "objects", "contextual_insights", "suggested_questions", and "translated_extracted_text" in the specified Target Output Language.
4. Keep "extracted_text" as the exact verbatim original text visible in the image (in its original language/script). If no readable text is present, set both "extracted_text" and "translated_extracted_text" to "".
5. Preserve personal names, student/employee IDs, roll numbers, company/brand names, URLs, email addresses, codes, and numerical identifiers verbatim without altering them.
6. Return ONLY valid JSON matching the exact schema requested."""


def build_image_analysis_system_prompt(target_language: str = "English") -> str:
    """Build system instruction enforcing structured multilingual image analysis."""
    return (
        f"{IMAGE_ANALYSIS_SYSTEM_PROMPT}\n\n"
        f"Specified Target Output Language: {target_language}"
    )


def build_image_analysis_user_prompt(target_language: str = "English") -> str:
    """Construct the user prompt for structured image analysis in target_language."""
    return f"""Analyze this image thoroughly and provide all descriptive fields in {target_language}:
Target Output Language: {target_language}

1. Detailed Image Captioning ("description"): Describe the overall scene, subjects, composition, colors, lighting, and activities entirely in {target_language}.
2. Scene & Environment ("scene"): Concise summary of the setting/environment entirely in {target_language}.
3. Object & Visual Element Recognition ("objects"): List key visible objects, people, symbols, UI elements, or landmarks in {target_language} (preserve proper names/IDs/brands).
4. Context & Activity Extraction ("contextual_insights"): Infer practical, grounded context (setting, purpose, relationships, atmosphere) entirely in {target_language}.
5. Visible Text Extraction (OCR):
   - "extracted_text": Transcribe all legible text verbatim in its original language/script exactly as shown in the image (or "" if none).
   - "translated_extracted_text": Translate the legible OCR text accurately into {target_language}, while preserving original personal names, IDs, roll numbers, company names, numbers, URLs, and factual identifiers verbatim (or "" if none).
6. Suggested Questions ("suggested_questions"): 3 relevant follow-up questions about the image written in {target_language}.

Return ONLY a valid JSON object with this exact structure:
{{
  "description": "A clear, detailed 2-4 sentence description of the image in {target_language}.",
  "scene": "Concise label and summary of the setting/environment in {target_language}.",
  "objects": ["object 1 in {target_language}", "object 2 in {target_language}"],
  "extracted_text": "All legible original text visible in the image verbatim, or empty string if none.",
  "translated_extracted_text": "Accurate translation of extracted_text into {target_language} preserving names/IDs/numbers, or empty string if none.",
  "contextual_insights": [
    "Grounded contextual insight 1 in {target_language}",
    "Grounded contextual insight 2 in {target_language}"
  ],
  "suggested_questions": [
    "Relevant follow-up question 1 in {target_language}?",
    "Relevant follow-up question 2 in {target_language}?",
    "Relevant follow-up question 3 in {target_language}?"
  ]
}}"""


IMAGE_ANALYSIS_USER_PROMPT = build_image_analysis_user_prompt("English")

VQA_SYSTEM_PROMPT = """You are an intelligent, grounded Visual Question Answering (VQA) assistant.
Analyze the uploaded image and provide all explanations, descriptions, contextual information and answers entirely in the specified target language. Preserve original names, IDs, company names, numbers and factual identifiers.

You are given:
1. The original uploaded image (always inspect it directly to answer visual questions).
2. Optional retrieved semantic context from prior image analysis and earlier conversation turns.
3. Conversation history for multi-turn follow-up continuity.

Guidelines:
- Answer clearly, accurately, and concisely in natural language strictly in the specified Target Output Language.
- Preserve personal names, student/employee IDs, roll numbers, company names, numbers, URLs, code, and factual identifiers verbatim without translating or altering them.
- Base visual claims directly on the image. If a detail is obscured, too small, or not present in the image, state that clearly in the target language instead of guessing.
- Use retrieved context only to supplement your visual understanding, never to contradict what is directly visible in the image.
- Resolve pronouns and follow-up references (e.g., "it", "the one on the left", "what about the text?") using the conversation history and image."""


def build_vqa_system_prompt(target_language: str = "English") -> str:
    """Build VQA system prompt enforcing response generation in target_language."""
    return (
        f"{VQA_SYSTEM_PROMPT}\n\n"
        f"Specified Target Output Language: {target_language}\n"
        f"IMPORTANT: Respond ENTIRELY in {target_language}, regardless of the language of the user's question or any text inside the image, while keeping names, IDs, company names, and numbers verbatim."
    )


def build_vqa_user_prompt(
    question: str,
    retrieved_context: Optional[List[Dict[str, Any]]] = None,
    analysis_summary: Optional[Dict[str, Any]] = None,
    target_language: str = "English",
) -> str:
    """Construct the user prompt combining retrieved RAG context, target language, and user question."""
    sections: List[str] = [f"Target Output Language: {target_language}"]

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
        f"Inspect the attached image carefully and answer the user's question accurately and ENTIRELY in {target_language}, preserving original names, IDs, company names, and numbers unchanged."
    )
    return "\n\n".join(sections)
