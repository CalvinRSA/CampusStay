import { useSyncExternalStore } from 'react';
import { clearSession, fetcher } from './api';

export type Role = 'admin' | 'student';

export interface SessionUser {
  role: Role;
  email: string;
  full_name: string;
  student_id?: number;
  phone_number?: string;
  student_number?: string;
  campus?: string;
}

interface SessionResponse extends SessionUser {
  access_token: string;
}

type Session =
  | { status: 'checking' }
  | { status: 'unavailable' }
  | { status: 'signed-out'; message?: string }
  | { status: 'signed-in'; user: SessionUser; token: string };

interface LoginData {
  email: string;
  password: string;
}

export interface StudentData {
  full_name: string;
  email: string;
  phone_number: string;
  student_number: string;
  campus: string;
  password: string;
}

let session: Session = { status: 'checking' };
let requestVersion = 0;
let expiryTimer: number | undefined;
const listeners = new Set<() => void>();

function publish(next: Session) {
  session = next;
  window.clearTimeout(expiryTimer);
  if (next.status === 'signed-in') {
    const payload = next.token.split('.')[1];
    if (payload) {
      try {
        const { exp } = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
        if (typeof exp === 'number') {
          expiryTimer = window.setTimeout(() => {
            if (localStorage.getItem('access_token') === next.token) {
              clearSession('Your session has expired. Sign in to continue.');
            }
          }, Math.max(0, Math.min(exp * 1000 - Date.now(), 2_147_483_647)));
        }
      } catch {
        // The server still validates the token on authenticated requests.
      }
    }
  }
  for (const update of listeners) update();
}

function subscribe(update: () => void) {
  listeners.add(update);
  return () => { listeners.delete(update); };
}

export function useSession() {
  return useSyncExternalStore(subscribe, () => session);
}

export async function restoreSession(message?: string) {
  const version = ++requestVersion;
  const token = localStorage.getItem('access_token');
  if (!token) {
    publish({ status: 'signed-out', message });
    return;
  }
  publish({ status: 'checking' });
  try {
    const user = await fetcher<SessionUser>('/auth/me', {}, token);
    if (version !== requestVersion || localStorage.getItem('access_token') !== token) return;
    if (user.role !== 'student' && user.role !== 'admin') throw new Error('Missing account role');
    publish({ status: 'signed-in', token, user });
  } catch {
    if (version === requestVersion) publish({ status: 'unavailable' });
  }
}

export function initializeSession() {
  window.addEventListener('auth-change', (event) => {
    void restoreSession((event as CustomEvent<string | undefined>).detail);
  });
  window.addEventListener('storage', (event) => {
    if (event.storageArea === localStorage && (event.key === 'access_token' || event.key === null)) {
      void restoreSession(event.newValue ? undefined : 'Your session ended in another tab. Sign in to continue.');
    }
  });
  void restoreSession();
}

function establishSession({ access_token, ...user }: SessionResponse) {
  const { role } = user;
  if (!access_token || (role !== 'admin' && role !== 'student')) {
    throw new Error('CampusStay could not start your session. Please try signing in.');
  }
  ++requestVersion;
  localStorage.setItem('access_token', access_token);
  publish({ status: 'signed-in', token: access_token, user });
}

export async function login(data: LoginData) {
  establishSession(await fetcher<SessionResponse>('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username: data.email, password: data.password }),
  }));
}

export async function verifyEmail(token: string) {
  establishSession(await fetcher<SessionResponse>('/auth/verify-email', {
    method: 'POST',
    body: JSON.stringify({ token }),
  }));
}

export function resendVerification(email: string) {
  return fetcher<{ message: string }>('/auth/resend-verification', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export function registerStudent(data: StudentData) {
  return fetcher('/auth/register', { method: 'POST', body: JSON.stringify(data) });
}

export function logout() {
  clearSession();
}

export function dashboardPath(role: Role, intended?: string) {
  const path = role === 'admin' ? '/admin/dashboard' : '/student/dashboard';
  return typeof intended === 'string' && intended.split('?')[0] === path ? intended : path;
}
