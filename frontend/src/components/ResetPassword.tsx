import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetcher } from '../utils/api';
import Loading from './Loading';
import PasswordInput from './PasswordInput';

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    setError('');
    if (password !== confirmation) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await fetcher('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, new_password: password }),
      });
      setPassword('');
      setConfirmation('');
      setSuccess(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset password. Request a new link if needed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-br from-orange-50 to-red-50 p-4">
      <section className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl sm:p-9">
        <img src="/campusstay.svg" alt="CampusStay" className="mb-5 h-12 w-12" />
        <h1 className="text-2xl font-bold text-gray-900">{success ? 'Password updated' : 'Reset your password'}</h1>
        {success ? (
          <p role="status" className="mt-3 text-gray-700">You can now sign in with your new password.</p>
        ) : token ? (
          <form className="mt-5 space-y-4" onSubmit={submit}>
            <PasswordInput
              label="New password"
              name="new-password"
              autoComplete="new-password"
              value={password}
              onChange={event => setPassword(event.target.value)}
              minLength={6}
              required
              disabled={loading}
            />
            <PasswordInput
              label="Confirm password"
              name="confirm-password"
              autoComplete="new-password"
              value={confirmation}
              onChange={event => setConfirmation(event.target.value)}
              minLength={6}
              required
              disabled={loading}
            />
            <button type="submit" disabled={loading} className="w-full rounded-lg bg-orange-700 px-4 py-3 font-semibold text-white disabled:opacity-60">
              {loading ? <Loading inline label="Resetting password…" /> : 'Reset password'}
            </button>
          </form>
        ) : <p role="alert" className="mt-3 text-red-800">This reset link is missing its code. Request a new link from sign in.</p>}
        {error && <p role="alert" className="mt-3 text-red-800">{error}</p>}
        <Link to="/" replace state={{ signIn: true }} className="mt-5 inline-block font-semibold text-orange-800">
          Go to sign in
        </Link>
      </section>
    </main>
  );
}
