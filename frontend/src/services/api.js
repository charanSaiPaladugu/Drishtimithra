const RAW_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export const API_BASE_URL = RAW_BASE;

async function parseResponse(response) {
  let payload = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    payload = await response.json().catch(() => null);
  } else {
    const text = await response.text().catch(() => '');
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

export async function uploadImage(file, userId, targetLanguage = 'English') {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('target_language', targetLanguage || 'English');

  const res = await fetch(`${API_BASE_URL}/api/upload`, {
    method: 'POST',
    headers: buildHeaders(userId),
    body: formData,
  });
  return parseResponse(res);
}

export async function analyzeImage(imageId, sessionId, userId, targetLanguage = 'English') {
  const res = await fetch(`${API_BASE_URL}/api/analyze`, {
    method: 'POST',
    headers: buildHeaders(userId, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      image_id: imageId,
      session_id: sessionId,
      target_language: targetLanguage,
    }),
  });
  return parseResponse(res);
}

export async function askQuestion(
  sessionId,
  question,
  userId,
  includeRag = true,
  targetLanguage = null
) {
  const body = {
    session_id: sessionId,
    question,
    include_rag: includeRag,
  };
  if (targetLanguage) {
    body.target_language = targetLanguage;
  }
  const res = await fetch(`${API_BASE_URL}/api/ask`, {
    method: 'POST',
    headers: buildHeaders(userId, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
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
