const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

export function getStoredToken() {
  return localStorage.getItem('mandapampro_token') || '';
}

export function setStoredToken(token) {
  if (token) localStorage.setItem('mandapampro_token', token);
  else localStorage.removeItem('mandapampro_token');
}

export async function apiRequest(endpoint, { method = 'GET', body = null, headers = {}, skipAuth = false } = {}) {
  const url = endpoint.startsWith('http') ? endpoint : `${API_BASE.replace(/\/$/, '')}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  const reqHeaders = { ...headers };

  if (body && !(body instanceof FormData)) {
    reqHeaders['Content-Type'] = 'application/json';
  }
  if (!skipAuth) {
    const token = getStoredToken();
    if (token) reqHeaders.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, {
    method,
    headers: reqHeaders,
    body: body ? (body instanceof FormData ? body : JSON.stringify(body)) : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/pdf') || contentType.includes('spreadsheetml') || contentType.includes('text/csv')) {
    if (!res.ok) throw new Error(`Download failed (${res.status})`);
    return res.blob();
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Request failed (${res.status})`);
    err.code = data?.error?.code || 'API_ERROR';
    err.status = res.status;
    err.details = data?.error?.details;
    throw err;
  }
  return data;
}

export async function downloadApiFile(endpoint, filename) {
  const blob = await apiRequest(endpoint);
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}
