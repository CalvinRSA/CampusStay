import { lazy, Suspense, Component, type ReactNode } from 'react';
import { HashRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import LandingPage from './components/LandingPage';
import Loading from './components/Loading';
import { dashboardPath, logout, restoreSession, useSession, type Role } from './utils/auth';

const AdminDashboard = lazy(() => import('./components/AdminDashboard'));
const StudentsDashboard = lazy(() => import('./components/StudentsDashboard'));
const VerifyEmail = lazy(() => import('./components/VerifyEmail'));
const ResetPassword = lazy(() => import('./components/ResetPassword'));

function PageLoading({ label }: { label: string }) {
  return <main className="grid min-h-screen place-items-center bg-orange-50"><Loading label={label} /></main>;
}

function SessionUnavailable() {
  return (
    <main className="grid min-h-screen place-content-center gap-4 bg-orange-50 p-6 text-center">
      <p role="alert">CampusStay could not check your session. Check your connection and try again.</p>
      <div className="flex justify-center gap-4">
        <button className="rounded bg-orange-700 px-4 py-2 text-white" onClick={() => void restoreSession()}>Retry</button>
        <button className="rounded border border-orange-700 px-4 py-2 text-orange-800" onClick={logout}>Clear session</button>
      </div>
    </main>
  );
}

function ProtectedRoute({ role }: { role: Role }) {
  const session = useSession();
  const { pathname, search } = useLocation();
  if (session.status === 'checking') return <PageLoading label="Checking your session…" />;
  if (session.status === 'unavailable') return <SessionUnavailable />;
  if (session.status === 'signed-out') {
    return <Navigate to="/" replace state={{ from: pathname + search, message: session.message || 'Sign in to continue.' }} />;
  }
  if (session.user.role !== role) {
    return (
      <main className="grid min-h-screen place-content-center gap-4 bg-orange-50 p-6 text-center">
        <p role="alert">Your account does not have access to this dashboard.</p>
        <Link to={dashboardPath(session.user.role)} replace className="font-semibold text-orange-800 underline">
          Go to your dashboard
        </Link>
      </main>
    );
  }
  const Dashboard = role === 'admin' ? AdminDashboard : StudentsDashboard;
  return <Dashboard key={session.user.email} token={session.token} user={session.user} />;
}

function HomeRoute() {
  const session = useSession();
  const { state } = useLocation();
  if (session.status === 'checking') return <PageLoading label="Checking your session…" />;
  if (session.status === 'unavailable') return <SessionUnavailable />;
  if (session.status === 'signed-in') return <Navigate to={dashboardPath(session.user.role, state?.from)} replace />;
  return (
    <LandingPage
      signInRequested={Boolean(state?.from || state?.signIn)}
      sessionMessage={session.message || state?.message}
    />
  );
}

class PageErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="grid min-h-screen place-content-center gap-4 bg-orange-50 p-6 text-center">
        <p role="alert">CampusStay could not load this page.</p>
        <button className="rounded bg-orange-700 px-4 py-2 text-white" onClick={() => window.location.reload()}>
          Reload page
        </button>
      </main>
    );
  }
}

export default function App() {
  return (
    <HashRouter>
      <PageErrorBoundary>
        <Suspense fallback={<PageLoading label="Loading page…" />}>
          <Routes>
            <Route path="/verify-email" element={<VerifyEmail />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/student/dashboard" element={<ProtectedRoute role="student" />} />
            <Route path="/admin/dashboard" element={<ProtectedRoute role="admin" />} />
            <Route path="/" element={<HomeRoute />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </PageErrorBoundary>
    </HashRouter>
  );
}
