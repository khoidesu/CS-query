const TOKEN_KEY = 'cq_auth_token_v2';
const SEB_TOKEN_KEY = 'cq_seb_token_v1';

let unauthorizedHandler = null;
let sebInvalidHandler = null;

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

export function setSebInvalidHandler(fn) {
  sebInvalidHandler = fn;
}

export function getMainAuthToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function getSebToken() {
  try {
    return sessionStorage.getItem(SEB_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setSebToken(token) {
  try {
    if (token) sessionStorage.setItem(SEB_TOKEN_KEY, token);
    else sessionStorage.removeItem(SEB_TOKEN_KEY);
  } catch {
    // ignore
  }
}

export function getAuthToken() {
  return getSebToken() || getMainAuthToken();
}

export function setAuthToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore
  }
}

export async function apiFetch(url, options = {}) {
  const sebToken = getSebToken();
  const token = sebToken || getMainAuthToken();
  const headers = new Headers(options.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (options.body && typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...options, headers });

  if (res.status === 401 && token && !options.skipAuthRedirect) {
    let msg = 'Phiên đăng nhập đã hết hạn.';
    let code = null;
    try {
      const cloned = res.clone();
      const body = await cloned.json();
      if (body?.error) msg = body.error;
      if (body?.code) code = body.code;
    } catch {
      // ignore
    }

    if (code === 'SEB_SESSION_INVALID' || sebToken) {
      setSebToken('');
      if (sebInvalidHandler) {
        sebInvalidHandler(msg);
        return res;
      }
    }

    setAuthToken('');
    if (unauthorizedHandler) unauthorizedHandler(msg);
  }

  return res;
}

export async function apiJson(url, options = {}) {
  const res = await apiFetch(url, options);
  const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  return { status: res.status, ...data };
}
