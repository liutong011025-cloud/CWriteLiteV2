'use client';

import { useEffect, useState } from 'react';
import { Image } from 'lucide-react';

const endpoint = '/api/farm-reflection?settings=illustration';

export default function FarmIllustrationSwitch() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const active = new AbortController();
    fetch(endpoint, { cache: 'no-store', signal: active.signal }).then(async response => {
      if (!response.ok) throw new Error('Could not load the illustration setting.');
      const result = await response.json();
      if (!active.signal.aborted) setEnabled(result.illustrationsEnabled);
    }).catch(() => {
      if (!active.signal.aborted) setError('Could not load the illustration setting.');
    });
    return () => active.abort();
  }, []);

  async function toggle() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(endpoint, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !enabled }),
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error('Could not save the illustration setting.');
      setEnabled((await response.json()).illustrationsEnabled);
    } catch {
      setError('Could not save the illustration setting. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="mb-2">
    <button type="button" role="switch" aria-label="Automatic tree illustrations" aria-checked={enabled === true}
      className="process-open ml-auto" disabled={enabled === null || busy} onClick={() => void toggle()}>
      <Image size={16} aria-hidden="true"/>
      <span>Tree illustrations</span>
      <strong>{busy ? 'Saving…' : enabled === null ? '—' : enabled ? 'On' : 'Off'}</strong>
    </button>
    {error && <p className="mt-1 max-w-56 rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-950" role="status">{error}</p>}
  </div>;
}
