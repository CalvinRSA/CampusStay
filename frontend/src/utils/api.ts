const DEFAULT_API_BASE = import.meta.env.DEV
  ? '/api'
  : 'https://campusstay-backend.onrender.com';

export const API_BASE = (import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE).replace(/\/+$/, '');

export function clearSession(message?: string) {
  localStorage.removeItem('access_token');
  localStorage.removeItem('user');
  window.dispatchEvent(new CustomEvent('auth-change', { detail: message }));
}

export async function apiRequest(endpoint: string, options: RequestInit = {}, token?: string) {
  const headers = new Headers(options.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (options.body && !headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  const timeout = AbortSignal.timeout(75_000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options, headers, signal, ...(token ? { cache: 'no-store' } : {}),
  });
  if (token && response.status === 401 && localStorage.getItem('access_token') === token) {
    clearSession('Your session has ended. Sign in to continue.');
  }
  return response;
}

export async function fetcher<T>(endpoint: string, options: RequestInit = {}, token?: string): Promise<T> {
  let response: Response;
  try {
    response = await apiRequest(endpoint, options, token);
  } catch {
    throw new Error('Could not reach CampusStay. Check your connection and try again.');
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    const detail = data?.detail ?? data?.message;
    throw new Error(typeof detail === 'string' ? detail : `Request failed (${response.status}). Please try again.`);
  }
  return response.json();
}
