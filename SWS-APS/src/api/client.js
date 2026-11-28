// Fetch wrapper of the SWS API: JSON in/out, bearer token, { success, data | error } unwrapped.
const TOKEN_KEY = 'sws_token';
let onUnauthorized = () => {};

export function getToken() {
  try { return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
}

export function setToken(token, remember) {
  try {
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
    if (token) (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
  } catch { /* storage blocked: the session lasts until reload */ }
}

export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

export async function api(path, { method = 'GET', body, query } = {}) {
  const qs = query
    ? `?${new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString()}`
    : '';
  const headers = { Accept: 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch(`/api${path}${qs}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error('Không kết nối được máy chủ SWS');
  }
  const payload = await response.json().catch(() => ({}));
  if (response.status === 401 && path !== '/auth/login') onUnauthorized();
  if (!response.ok || payload.success === false) {
    const err = new Error(payload.error || `Lỗi ${response.status}`);
    err.status = response.status;
    if (payload.field) err.field = payload.field; // form field the error is about
    throw err;
  }
  return payload.data;
}

// Image of the API as an object URL (the token goes in the header, not in the address). Caller revokes it.
export async function fetchImage(path) {
  const token = getToken();
  let response;
  try {
    response = await fetch(path, { headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: 'no-store' });
  } catch {
    throw new Error('Mất kết nối máy chủ');
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.error || (response.status === 404 ? 'Không có ảnh' : `Lỗi ${response.status}`));
  }
  return URL.createObjectURL(await response.blob());
}

export const scaleStreamUrl =() => `/api/scale/stream?token=${encodeURIComponent(getToken())}`;
