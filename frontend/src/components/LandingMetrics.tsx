import { useEffect, useState } from 'react';
import { fetcher } from '../utils/api';
import Loading from './Loading';

interface Metrics {
  listings: number;
  verified_students: number;
}

let inFlight: Promise<Metrics> | undefined;

function getMetrics() {
  inFlight ??= fetcher<Metrics>('/public/metrics').then(data => {
    if (!Number.isSafeInteger(data.listings) || !Number.isSafeInteger(data.verified_students)) {
      throw new Error('Invalid public metrics');
    }
    return data;
  }).finally(() => { inFlight = undefined; });
  return inFlight;
}

export default function LandingMetrics() {
  const [result, setResult] = useState<Metrics | 'unavailable'>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void getMetrics().then(
      data => { if (active) setResult(data); },
      () => { if (active) setResult('unavailable'); },
    );
    return () => { active = false; };
  }, [attempt]);

  return (
    <div className="min-h-20 pt-4">
      {result === undefined ? <Loading inline label="Loading CampusStay figures…" /> :
        result === 'unavailable' ? (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span role="status">CampusStay figures are currently unavailable.</span>
            <button type="button" className="font-semibold text-orange-800 underline" onClick={() => {
              setResult(undefined);
              setAttempt(value => value + 1);
            }}>Retry</button>
          </div>
        ) : (
          <dl className="flex flex-wrap gap-x-8 gap-y-3">
            <div className="flex flex-col-reverse">
              <dt className="text-gray-600">Listings</dt>
              <dd className="text-3xl font-bold text-gray-900">{result.listings.toLocaleString()}</dd>
            </div>
            <div className="flex flex-col-reverse">
              <dt className="text-gray-600">Verified Students</dt>
              <dd className="text-3xl font-bold text-gray-900">{result.verified_students.toLocaleString()}</dd>
            </div>
          </dl>
        )}
    </div>
  );
}
