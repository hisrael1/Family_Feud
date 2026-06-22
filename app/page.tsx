'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { lsSet } from '@/lib/client';

export default function Home() {
  const router = useRouter();
  const [mode, setMode] = useState<'home' | 'join'>('home');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function createRoom() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/room/create', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      lsSet(`ff:host:${data.code}`, data.hostId);
      router.push(`/host/${data.code}`);
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  }

  async function joinRoom() {
    const c = code.trim().toUpperCase();
    const n = name.trim();
    if (c.length < 4) return setError('Enter the 4-letter room code');
    if (!n) return setError('Enter your name');
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/room/${c}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: n }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to join');
      lsSet(`ff:player:${c}`, data.playerId);
      lsSet(`ff:name:${c}`, data.name);
      router.push(`/play/${c}`);
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <div className="center-screen">
      <div style={{ width: '100%', maxWidth: 460 }}>
        <div className="logo" style={{ marginBottom: 28 }}>
          <div className="top">FAMILY FEUD</div>
          <div className="sub">Family Edition</div>
        </div>

        {mode === 'home' ? (
          <>
            <button className="btn" disabled={busy} onClick={createRoom}>
              {busy ? 'Starting…' : '📺 Host a game (use this on the TV)'}
            </button>
            <div className="mt" />
            <button className="btn secondary" disabled={busy} onClick={() => setMode('join')}>
              📱 Join on my phone
            </button>
            <p className="hint mt">
              One person hosts on a laptop or TV. Everyone else joins on their phones with the room
              code.
            </p>
          </>
        ) : (
          <>
            <input
              className="field code"
              placeholder="CODE"
              maxLength={5}
              value={code}
              inputMode="text"
              autoCapitalize="characters"
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
            <input
              className="field"
              placeholder="Your name"
              maxLength={24}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <button className="btn" disabled={busy} onClick={joinRoom}>
              {busy ? 'Joining…' : 'Join game'}
            </button>
            <div className="mt" />
            <button className="btn secondary" disabled={busy} onClick={() => setMode('home')}>
              ← Back
            </button>
          </>
        )}

        {error && <p className="err">{error}</p>}
      </div>
    </div>
  );
}
