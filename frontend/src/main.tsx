import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { initializeSession } from './utils/auth';

const { pathname, search, hash } = window.location;
const routes: Record<string, string> = {
  '/admin': '/admin/dashboard',
  '/admin/dashboard': '/admin/dashboard',
  '/student': '/student/dashboard',
  '/student/dashboard': '/student/dashboard',
  '/verify-email': '/verify-email',
  '/reset-password': '/reset-password',
};
const directRoute = routes[pathname.replace(/\/$/, '')];
if (pathname === '/index.html') {
  window.history.replaceState(window.history.state, '', `/${search}${hash}`);
} else if (!hash && directRoute) {
  window.history.replaceState(window.history.state, '', `/#${directRoute}${search}`);
}
initializeSession();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
