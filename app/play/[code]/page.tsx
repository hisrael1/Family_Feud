'use client';

import { use, useEffect, useState } from 'react';
import { lsGet, lsSet, sendAction, usePolledRoom } from '@/lib/client';
import type { Room } from '@/lib/types';

export default function PlayPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const upper = code.toUpperCase();
  const { room, error } = usePolledRoom(upper);
  const [playerId, setPlayerId] = useState<string | null>(null);

  useEffect(() => {
    setPlayerId(lsGet(`ff:player:${upper}`));
  }, [upper]);

  if (error === 'Room not found') {
    return (
      <div className="center-screen">
        <h2>Room {upper} not found</h2>
        <a className="btn" href="/">
          Back
        </a>
      </div>
    );
  }
  if (!room) {
    return (
      <div className="center-screen">
        <h2 className="muted">Connecting to {upper}…</h2>
      </div>
    );
  }

  const me = playerId ? room.players.find((p) => p.id === playerId) : null;
  if (!me) {
    return <JoinInline code={upper} onJoined={(id) => setPlayerId(id)} />;
  }

  return (
    <div className="phone">
      <div className="row" style={{ alignItems: 'center', flex: '0 0 auto' }}>
        <span className="pill">Room {room.code}</span>
        <span className={`pill ${me.team || ''}`} style={{ textAlign: 'right' }}>
          {me.name} · {me.team ? room.teams[me.team].name : 'no team'}
        </span>
      </div>

      {room.phase === 'lobby' && <WaitLobby room={room} />}
      {room.phase === 'voting' && <Vote room={room} playerId={me.id} code={room.code} />}
      {room.phase === 'curating' && (
        <Centered title="Hang tight…" sub="The host is building the answer boards." />
      )}
      {room.phase === 'playing' && <Play room={room} playerId={me.id} code={room.code} />}
      {room.phase === 'gameover' && <GameOverPhone room={room} />}
    </div>
  );
}

function JoinInline({ code, onJoined }: { code: string; onJoined: (id: string) => void }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function join() {
    if (!name.trim()) return setErr('Enter your name');
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/room/${code}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      lsSet(`ff:player:${code}`, data.playerId);
      lsSet(`ff:name:${code}`, data.name);
      onJoined(data.playerId);
    } catch (e: any) {
      setErr(e.message);
      setBusy(false);
    }
  }

  return (
    <div className="center-screen">
      <div style={{ width: '100%', maxWidth: 420 }}>
        <h2>Join room {code}</h2>
        <input
          className="field"
          placeholder="Your name"
          maxLength={24}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button className="btn" disabled={busy} onClick={join}>
          {busy ? 'Joining…' : 'Join'}
        </button>
        {err && <p className="err">{err}</p>}
      </div>
    </div>
  );
}

function Centered({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="spacer" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', textAlign: 'center' }}>
      <h1 style={{ margin: 0 }}>{title}</h1>
      {sub && <p className="muted">{sub}</p>}
    </div>
  );
}

function WaitLobby({ room }: { room: Room }) {
  return (
    <Centered
      title="You’re in! 🎉"
      sub={`Waiting for the host to start. ${room.players.length} players in the room — watch the big screen.`}
    />
  );
}

/* ----------------------------- VOTE ----------------------------- */
function Vote({ room, playerId, code }: { room: Room; playerId: string; code: string }) {
  const [answers, setAnswers] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const q of room.questions) init[q.id] = room.votes[q.id]?.[playerId] || '';
    return init;
  });
  const [saved, setSaved] = useState<Record<string, boolean>>({});

  const save = async (qid: string) => {
    const answer = answers[qid] ?? '';
    const res = await sendAction(code, playerId, 'submitVote', { questionId: qid, answer });
    if (!res.error) setSaved((s) => ({ ...s, [qid]: true }));
  };

  const doneCount = room.questions.filter((q) => Boolean((answers[q.id] || '').trim())).length;

  return (
    <div style={{ flex: 1, overflowY: 'auto', paddingBottom: 20 }}>
      <h2 className="center">Your answers</h2>
      <p className="hint center">
        {doneCount}/{room.questions.length} answered · type what you think your family will say most.
      </p>
      {room.questions.map((q) => (
        <div className="card" key={q.id}>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>{q.text}</div>
          <input
            className="field"
            style={{ margin: 0, textAlign: 'left' }}
            value={answers[q.id] || ''}
            placeholder="Your answer…"
            maxLength={80}
            onChange={(e) => {
              setAnswers((a) => ({ ...a, [q.id]: e.target.value }));
              setSaved((s) => ({ ...s, [q.id]: false }));
            }}
            onBlur={() => save(q.id)}
          />
          <div className="hint" style={{ marginTop: 6, minHeight: 18 }}>
            {saved[q.id] ? '✓ saved' : answers[q.id]?.trim() ? 'tap away to save' : ''}
          </div>
        </div>
      ))}
      <p className="hint center">Your answers are private until the host reveals the board.</p>
    </div>
  );
}

/* ----------------------------- PLAY ----------------------------- */
function Play({ room, playerId, code }: { room: Room; playerId: string; code: string }) {
  const faceoff = room.play.faceoff;
  const buzzedBy = faceoff?.buzzedBy ?? null;
  const iBuzzed = buzzedBy === playerId;
  const buzzer = buzzedBy ? room.players.find((p) => p.id === buzzedBy) : null;
  const canBuzz = Boolean(faceoff) && buzzedBy == null;

  const buzz = () => {
    if (navigator.vibrate) navigator.vibrate(60);
    sendAction(code, playerId, 'buzz');
  };

  if (!room.play.questionId) {
    return <Centered title="Get ready…" sub="The host is picking the next question. Watch the big screen!" />;
  }

  if (buzzedBy) {
    return (
      <Centered
        title={iBuzzed ? '🔔 You buzzed first!' : `🔔 ${buzzer?.name} buzzed`}
        sub={iBuzzed ? 'Say your answer out loud!' : 'Watch the big screen.'}
      />
    );
  }

  return (
    <button className="buzz" disabled={!canBuzz} onClick={buzz}>
      {canBuzz ? 'BUZZ' : 'Wait…'}
    </button>
  );
}

function GameOverPhone({ room }: { room: Room }) {
  const a = room.teams.A;
  const b = room.teams.B;
  const winner = a.score === b.score ? 'Tie game!' : (a.score > b.score ? a.name : b.name) + ' win!';
  return (
    <Centered title={winner} sub={`${a.name} ${a.score} — ${b.name} ${b.score}. Thanks for playing!`} />
  );
}
