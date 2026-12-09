const RAW_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export const API_BASE_URL = RAW_BASE;

async function parseResponse(response) {
  let payload = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    payload = await response.json().catch(() => null);
  } else {
    const text = await response.text().catch(() => '');
    const trimmed = text.trim().toLowerCase();
    if (
      contentType.includes('text/html') ||
      trimmed.startsWith('<!doctype') ||
      trimmed.startsWith('<html')
    ) {
      throw new Error(
        'API returned HTML instead of JSON. Ensure VITE_API_BASE_URL points to your FastAPI backend.'
      );
    }
    payload = text ? { detail: text } : null;
  }

  if (!response.ok) {
    const message =
      (payload && (payload.detail || payload.message)) ||
      `Request failed with status ${response.status}`;
    const err = new Error(message);
    err.status = response.status;
    err.payload = payload;
    throw err;
  }

  return payload;
}

function buildHeaders(userId, extra = {}) {
  return {
    'X-User-Id': userId || 'default_user',
    ...extra,
  };
}

export async function checkHealth() {
  const res = await fetch(`${API_BASE_URL}/api/health`);
  return parseResponse(res);
}

export async function uploadImage(file, userId) {
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch(`${API_BASE_URL}/api/upload`, {
    method: 'POST',
    headers: buildHeaders(userId),
    body: formData,
  });
  return parseResponse(res);
}

export async function analyzeImage(imageId, sessionId, userId, language = null) {
  const payload = { image_id: imageId, session_id: sessionId };
  if (language && language !== 'Auto') payload.language = language;

  const res = await fetch(`${API_BASE_URL}/api/analyze`, {
    method: 'POST',
    headers: buildHeaders(userId, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return parseResponse(res);
}

export async function askQuestion(
  sessionId,
  question,
  userId,
  includeRag = true,
  language = null
) {
  const payload = {
    session_id: sessionId,
    question,
    include_rag: includeRag,
  };
  if (language && language !== 'Auto') payload.language = language;

  const res = await fetch(`${API_BASE_URL}/api/ask`, {
    method: 'POST',
    headers: buildHeaders(userId, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return parseResponse(res);
}

export async function translateTexts(texts, targetLanguage, userId) {
  const res = await fetch(`${API_BASE_URL}/api/translate`, {
    method: 'POST',
    headers: buildHeaders(userId, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      texts,
      target_language: targetLanguage,
    }),
  });
  return parseResponse(res);
}

export async function transcribeAudio(blob, userId, language = null) {
  const formData = new FormData();
  formData.append('file', blob, 'voice.webm');
  const query = language ? `?language=${encodeURIComponent(language)}` : '';
  const res = await fetch(`${API_BASE_URL}/api/transcribe${query}`, {
    method: 'POST',
    headers: buildHeaders(userId),
    body: formData,
  });
  return parseResponse(res);
}

export async function getHistory(userId) {
  const res = await fetch(`${API_BASE_URL}/api/history`, {
    headers: buildHeaders(userId),
  });
  return parseResponse(res);
}

export async function getSessionDetail(sessionId, userId) {
  const res = await fetch(`${API_BASE_URL}/api/session/${encodeURIComponent(sessionId)}`, {
    headers: buildHeaders(userId),
  });
  return parseResponse(res);
}

export async function deleteSession(sessionId, userId) {
  const res = await fetch(`${API_BASE_URL}/api/session/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
    headers: buildHeaders(userId),
  });
  return parseResponse(res);
}

export function resolveImageUrl(imageUrl, userId) {
  if (!imageUrl) return '';
  const separator = imageUrl.includes('?') ? '&' : '?';
  return `${API_BASE_URL}${imageUrl}${separator}user_id=${encodeURIComponent(
    userId || 'default_user'
  )}`;
}
