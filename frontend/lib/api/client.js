const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api/v1";

const TOKEN_KEY = "playchain_auth_token";
const IDENTITY_KEY = "playchain_auth_identity";
export const AUTH_EXPIRED_EVENT = "playchain:auth-expired";

let memoryToken = null;

export function getAuthToken() {
  if (typeof window === "undefined") return memoryToken;
  return window.localStorage.getItem(TOKEN_KEY) ?? memoryToken;
}

export function setAuthToken(token) {
  memoryToken = token ?? null;
  if (typeof window !== "undefined") {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  }
}

export function getAuthIdentity() {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(IDENTITY_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setAuthIdentity(identity) {
  if (typeof window === "undefined") return;
  if (identity)
    window.localStorage.setItem(IDENTITY_KEY, JSON.stringify(identity));
  else window.localStorage.removeItem(IDENTITY_KEY);
}

export function clearAuthToken() {
  setAuthToken(null);
  setAuthIdentity(null);
}

async function request(path, options = {}) {
  const token = getAuthToken();
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

  if (response.status === 401 && !options.skipAuthExpired) {
    clearAuthToken();
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
    }
  }

  if (!response.ok) {
    throw new Error(`API request failed: ${response.status}`);
  }

  return response.json();
}

export function apiGet(path, options) {
  return request(path, { ...options, method: "GET" });
}

export function apiPost(path, body, options) {
  return request(path, {
    ...options,
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function apiPut(path, body, options) {
  return request(path, {
    ...options,
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function apiPatch(path, body, options) {
  return request(path, {
    ...options,
    method: "PATCH",
    body: JSON.stringify(body),
  });
}
