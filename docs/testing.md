# Testing Documentation

## Automated Backend Test Suite (`pytest`)

Location: `backend/tests/test_backend.py`

### Covered Scenarios
1. **Valid Image Upload (`test_1_upload_valid_images`)**: Uploads PNG, JPG, and WEBP images, verifies `201 Created`, session/image IDs, and image serving endpoint.
2. **Invalid File Rejection (`test_2_upload_invalid_files`)**: Tests `.txt` rejection, spoofed `.png` containing text bytes (caught by Pillow verification), empty files, and oversized files exceeding `MAX_UPLOAD_SIZE_MB`.
3. **Image Analysis (`test_3_4_5_6_analyze_ask_followup_and_history`)**: Verifies structured JSON extraction (description, objects, scene, OCR text, contextual insights, suggested questions).
4. **Visual Question Answering (`test_3_4_5_6_analyze_ask_followup_and_history`)**: Verifies original image `image_url` data URI and ChromaDB retrieved context are passed to the Groq Vision client.
5. **Follow-up Conversation Continuity**: Verifies multi-turn history is persisted in SQLite and passed into subsequent VQA calls.
6. **Conversation History & Deletion**: Tests `/api/history`, `/api/session/{session_id}`, and `DELETE /api/session/{session_id}` cleanup.
7. **Missing API Key Handling (`test_7_missing_api_key_handling`)**: Verifies `/api/health` reports `groq_configured=false` and `/api/analyze` returns HTTP `503` without exposing secrets.
8. **Groq API Failure Handling (`test_8_groq_api_failure_handling`)**: Tests `RateLimitError` and `APIConnectionError` mapping to clean HTTP `502` responses.
9. **Vector Search & User/Session Isolation (`test_9_vector_search_and_session_isolation`)**: Verifies ChromaDB semantic query hits for `alice_01` and strict `404`/empty-result isolation when accessed by `bob_02`.

### Running Backend Tests
```bash
cd backend
.venv\Scripts\python.exe -m pytest -v
```

## Frontend Build & Responsive Verification
```bash
cd frontend
npm run build
```
- Verified responsive breakpoints across desktop (`lg:grid-cols-12`), tablet (`md:`), and mobile drawer navigation.
- Verified Dark Mode and Light Mode class toggling via `ThemeProvider`.
