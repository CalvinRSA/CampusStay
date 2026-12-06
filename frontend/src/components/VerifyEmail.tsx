import { useState, type FormEvent } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { dashboardPath, resendVerification, useSession, verifyEmail } from '../utils/auth';
import Loading from './Loading';

export default function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const resendOnly = params.get('resend') === '1';
  const session = useSession();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [email, setEmail] = useState('');
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState('');

  async function confirm() {
    if (!token || pending) return;
    setPending(true);
    setError('');
    try {
      await verifyEmail(token);
      setConfirmed(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification could not be completed. Please try again.');
    } finally {
      setPending(false);
    }
  }

  async function resend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResending(true);
    setResendMessage('');
    try {
      setResendMessage((await resendVerification(email)).message);
    } catch (err) {
      setResendMessage(err instanceof Error ? err.message : 'Could not request another email.');
    } finally {
      setResending(false);
    }
  }

  if (confirmed && session.status === 'signed-in') {
    return <Navigate to={dashboardPath(session.user.role)} replace />;
  }

  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-br from-orange-50 to-red-50 p-4">
      <section className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl sm:p-9">
        <img src="/campusstay.svg" alt="CampusStay" className="mb-5 h-12 w-12" />
        <h1 className="text-2xl font-bold text-gray-900">{resendOnly ? 'Request a new verification link' : 'Verify your email'}</h1>
        {token ? (
          <>
            <p className="mt-2 text-gray-700">Confirm to verify your CampusStay account and sign in on this browser.</p>
            <button
              type="button"
              disabled={pending}
              onClick={() => void confirm()}
              className="mt-5 w-full rounded-lg bg-orange-700 px-4 py-3 font-semibold text-white disabled:opacity-60"
            >
              {pending ? <Loading inline label="Verifying your email…" /> : 'Verify and sign in'}
            </button>
          </>
        ) : !resendOnly && <p role="alert" className="mt-2 text-red-800">This verification link is missing its code.</p>}
        {error && <p role="alert" className="mt-4 rounded bg-red-50 p-3 text-red-800">{error}</p>}

        <form onSubmit={resend} className="mt-6 border-t border-gray-200 pt-5">
          <label htmlFor="resend-email" className="block text-sm font-semibold">Email for a new verification link</label>
          <input
            id="resend-email"
            type="email"
            name="email"
            autoComplete="email"
            required
            disabled={resending}
            value={email}
            onChange={event => setEmail(event.target.value)}
            className="my-2 w-full rounded-lg border border-gray-300 px-3 py-2"
          />
          <button type="submit" disabled={resending} className="text-sm font-semibold text-orange-800 disabled:opacity-60">
            {resending ? <Loading inline label="Requesting a link…" /> : 'Resend verification email'}
          </button>
          {resendMessage && <p role="status" className="mt-2 text-sm text-gray-700">{resendMessage}</p>}
        </form>
        <Link to="/" replace state={{ signIn: true }} className="mt-5 inline-block font-semibold text-orange-800">
          Go to sign in
        </Link>
      </section>
    </main>
  );
}
