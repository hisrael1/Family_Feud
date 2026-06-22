'use client';

import { use, useMemo, useState } from 'react';
import { lsGet, sendAction, usePolledRoom } from '@/lib/client';
import { groupVotes } from '@/lib/reducer';
import { Board, Scoreboard, Strikes } from '@/components/Board';
import type { BoardAnswer, Question, Room, Team } from '@/lib/types';

export default function HostPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const upper = code.toUpperCase();
  const { room, error } = usePolledRoom(upper);
  const hostId = lsGet(`ff:host:${upper}`) || '';

  if (error === 'Room not found') {
    return (
      <div className="center-screen">
        <h2>Room {upper} not found</h2>
        <a className="btn" href="/">
          Back to start
        </a>
      </div>
    );
  }
  if (!room) {
    return (
      <div className="center-screen">
        <h2 className="muted">Loading room {upper}…</h2>
      </div>
    );
  }
  if (room.hostId !== hostId) {
    return (
      <div className="center-screen">
        <div style={{ maxWidth: 420 }}>
          <h2>This device isn’t the host</h2>
          <p className="hint">
            The host screen must be opened from the device that created the game. Players join from{' '}
            <strong>the home page</strong> on their phones.
          </p>
          <a className="btn mt" href="/">
            Home
          </a>
        </div>
      </div>
    );
  }

  const act = (type: string, payload: Record<string, unknown> = {}) =>
    sendAction(upper, hostId, type, payload);

  return (
    <div className="wrap">
      {room.phase === 'lobby' && <Lobby room={room} act={act} />}
      {room.phase === 'voting' && <Voting room={room} act={act} />}
      {room.phase === 'curating' && <Curating room={room} act={act} />}
      {room.phase === 'playing' && <Playing room={room} act={act} />}
      {room.phase === 'gameover' && <GameOver room={room} act={act} />}
    </div>
  );
}

type Act = (type: string, payload?: Record<string, unknown>) => Promise<any>;

/* ----------------------------- LOBBY ----------------------------- */
function Lobby({ room, act }: { room: Room; act: Act }) {
  const [editing, setEditing] = useState(false);
  const teamA = room.players.filter((p) => p.team === 'A');
  const teamB = room.players.filter((p) => p.team === 'B');

  return (
    <>
      <div className="logo">
        <div className="top">FAMILY FEUD</div>
        <div className="sub">Family Edition</div>
      </div>
      <div className="code-banner">
        <div className="hint">Join at this site · room code</div>
        <div className="big">{room.code}</div>
      </div>

      <div className="row">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>{room.teams.A.name}</h3>
          {teamA.length === 0 && <p className="hint">No players yet</p>}
          {teamA.map((p) => (
            <span key={p.id} className="pill A" onClick={() => act('assignTeam', { playerId: p.id, team: 'B' })}>
              {p.name} →
            </span>
          ))}
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>{room.teams.B.name}</h3>
          {teamB.length === 0 && <p className="hint">No players yet</p>}
          {teamB.map((p) => (
            <span key={p.id} className="pill B" onClick={() => act('assignTeam', { playerId: p.id, team: 'A' })}>
              ← {p.name}
            </span>
          ))}
        </div>
      </div>
      <p className="hint center">Tap a player to switch their team. {room.players.length} joined.</p>

      <div className="card">
        <div className="row" style={{ alignItems: 'center' }}>
          <h3 style={{ margin: 0 }}>Questions ({room.questions.length})</h3>
          <button className="btn sm secondary" style={{ flex: '0 0 auto' }} onClick={() => setEditing((e) => !e)}>
            {editing ? 'Done' : 'Edit'}
          </button>
        </div>
        {editing ? (
          <QuestionEditor room={room} act={act} />
        ) : (
          <ol className="hint" style={{ paddingLeft: 18 }}>
            {room.questions.map((q) => (
              <li key={q.id}>{q.text}</li>
            ))}
          </ol>
        )}
      </div>

      <button
        className="btn good"
        disabled={room.players.length < 2}
        onClick={() => act('setPhase', { phase: 'voting' })}
      >
        {room.players.length < 2 ? 'Need at least 2 players' : 'Start voting →'}
      </button>
    </>
  );
}

function QuestionEditor({ room, act }: { room: Room; act: Act }) {
  const [list, setList] = useState<Question[]>(room.questions);
  const [text, setText] = useState('');

  const save = (next: Question[]) => {
    setList(next);
    act('setQuestions', { questions: next });
  };

  return (
    <div>
      {list.map((q, i) => (
        <div key={q.id} className="row" style={{ alignItems: 'center' }}>
          <input
            className="field"
            style={{ textAlign: 'left', margin: '4px 0' }}
            value={q.text}
            onChange={(e) => {
              const next = list.map((x, j) => (j === i ? { ...x, text: e.target.value } : x));
              setList(next);
            }}
            onBlur={() => act('setQuestions', { questions: list })}
          />
          <button
            className="btn sm danger"
            style={{ flex: '0 0 auto' }}
            onClick={() => save(list.filter((_, j) => j !== i))}
          >
            ✕
          </button>
        </div>
      ))}
      <div className="row" style={{ alignItems: 'center' }}>
        <input
          className="field"
          style={{ textAlign: 'left', margin: '4px 0' }}
          placeholder="Add a question…"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button
          className="btn sm"
          style={{ flex: '0 0 auto' }}
          onClick={() => {
            if (!text.trim()) return;
            save([...list, { id: `q_custom_${Date.now()}`, text: text.trim() }]);
            setText('');
          }}
        >
          Add
        </button>
      </div>
    </div>
  );
}

/* ----------------------------- VOTING ----------------------------- */
function Voting({ room, act }: { room: Room; act: Act }) {
  const totalPlayers = room.players.length;
  // count players who have answered every question
  const submitted = room.players.filter((p) =>
    room.questions.every((q) => Boolean(room.votes[q.id]?.[p.id]))
  ).length;

  return (
    <div className="center">
      <div className="logo">
        <div className="top">VOTE!</div>
      </div>
      <p className="q-text">Everyone answer all {room.questions.length} questions on your phone.</p>
      <p className="muted">No one sees anyone else’s answers.</p>

      <div className="card" style={{ maxWidth: 520, margin: '18px auto' }}>
        <div className="pts" style={{ fontSize: 60, fontWeight: 900, color: 'var(--gold)' }}>
          {submitted}/{totalPlayers}
        </div>
        <div className="muted">finished all questions</div>
      </div>

      <div className="row" style={{ maxWidth: 520, margin: '0 auto' }}>
        <button className="btn secondary" onClick={() => act('setPhase', { phase: 'lobby' })}>
          ← Lobby
        </button>
        <button className="btn good" onClick={() => act('setPhase', { phase: 'curating' })}>
          Close voting & build boards →
        </button>
      </div>
    </div>
  );
}

/* ----------------------------- CURATING ----------------------------- */
type Row = { text: string; count: number; include: boolean };

function Curating({ room, act }: { room: Room; act: Act }) {
  const curatable = room.questions.filter((q) => Object.keys(room.votes[q.id] || {}).length > 0);
  const [idx, setIdx] = useState(0);

  if (curatable.length === 0) {
    return (
      <div className="center">
        <h2>No answers were submitted.</h2>
        <button className="btn" onClick={() => act('setPhase', { phase: 'voting' })}>
          ← Back to voting
        </button>
      </div>
    );
  }

  const q = curatable[Math.min(idx, curatable.length - 1)];
  const totalVotes = Object.keys(room.votes[q.id] || {}).length;

  return (
    <CurateQuestion
      key={q.id}
      question={q}
      totalVotes={totalVotes}
      initial={groupVotes(room.votes[q.id] || {})}
      existing={room.boards[q.id]}
      index={idx}
      total={curatable.length}
      onSave={(answers) => act('curateBoard', { questionId: q.id, answers })}
      onPrev={() => setIdx((i) => Math.max(0, i - 1))}
      onNext={() => setIdx((i) => Math.min(curatable.length - 1, i + 1))}
      onStart={() => act('setPhase', { phase: 'playing' })}
      readyCount={curatable.filter((cq) => (room.boards[cq.id]?.length ?? 0) > 0).length}
    />
  );
}

function CurateQuestion({
  question,
  totalVotes,
  initial,
  existing,
  index,
  total,
  onSave,
  onPrev,
  onNext,
  onStart,
  readyCount,
}: {
  question: Question;
  totalVotes: number;
  initial: BoardAnswer[];
  existing?: BoardAnswer[];
  index: number;
  total: number;
  onSave: (answers: BoardAnswer[]) => void;
  onPrev: () => void;
  onNext: () => void;
  onStart: () => void;
  readyCount: number;
}) {
  const start: Row[] =
    existing && existing.length
      ? existing.map((a) => ({ text: a.text, count: a.count, include: true }))
      : initial.map((a, i) => ({ text: a.text, count: a.count, include: i < 7 }));
  const [rows, setRows] = useState<Row[]>(start);

  const pointsOf = (count: number) => (totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0);

  const update = (i: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const mergeUp = (i: number) =>
    setRows((rs) => {
      if (i === 0) return rs;
      const next = [...rs];
      next[i - 1] = { ...next[i - 1], count: next[i - 1].count + next[i].count };
      next.splice(i, 1);
      return next;
    });

  const board = (): BoardAnswer[] =>
    rows
      .filter((r) => r.include && r.text.trim())
      .slice(0, 8)
      .map((r) => ({ text: r.text.trim(), count: r.count, points: pointsOf(r.count), revealed: false }));

  const saveAndNext = () => {
    onSave(board());
    onNext();
  };

  return (
    <>
      <div className="row" style={{ alignItems: 'center' }}>
        <span className="pill">
          Question {index + 1} / {total}
        </span>
        <span className="pill">{readyCount} boards ready</span>
      </div>
      <p className="q-text">{question.text}</p>
      <p className="hint center">
        Pick the top answers for the board, merge duplicates, tidy the wording. {totalVotes} votes.
      </p>

      <ul className="list">
        {rows.map((r, i) => (
          <li key={i}>
            <input
              type="checkbox"
              checked={r.include}
              onChange={(e) => update(i, { include: e.target.checked })}
              style={{ width: 22, height: 22, flex: '0 0 auto' }}
            />
            <input
              className="field"
              style={{ textAlign: 'left', margin: 0, flex: 1 }}
              value={r.text}
              onChange={(e) => update(i, { text: e.target.value })}
            />
            <span className="pill" style={{ flex: '0 0 auto' }}>
              {r.count} · {pointsOf(r.count)}pts
            </span>
            <button className="btn sm secondary" style={{ flex: '0 0 auto' }} disabled={i === 0} onClick={() => mergeUp(i)}>
              ⬆ merge
            </button>
          </li>
        ))}
      </ul>

      <div className="row">
        <button className="btn secondary" disabled={index === 0} onClick={onPrev}>
          ← Prev
        </button>
        <button className="btn" onClick={() => onSave(board())}>
          Save board
        </button>
        {index < total - 1 ? (
          <button className="btn good" onClick={saveAndNext}>
            Save & next →
          </button>
        ) : (
          <button
            className="btn good"
            onClick={() => {
              onSave(board());
              onStart();
            }}
          >
            Save & start game ▶
          </button>
        )}
      </div>

      {(() => {
        const ready = readyCount + (board().length > 0 ? 1 : 0);
        return (
          <button
            className="btn"
            style={{ marginTop: 10 }}
            disabled={ready === 0}
            onClick={() => {
              onSave(board());
              onStart();
            }}
          >
            ▶ Start game now ({ready} board{ready === 1 ? '' : 's'} ready)
          </button>
        );
      })()}
      <p className="hint center">
        You don’t have to curate every question — start whenever you have enough boards.
      </p>
    </>
  );
}

/* ----------------------------- PLAYING ----------------------------- */
function Playing({ room, act }: { room: Room; act: Act }) {
  const qid = room.play.questionId;
  const question = room.questions.find((q) => q.id === qid);
  const board = qid ? room.boards[qid] : undefined;
  const buzzer = room.play.faceoff?.buzzedBy
    ? room.players.find((p) => p.id === room.play.faceoff!.buzzedBy)
    : null;

  const playableLeft = room.questions.filter(
    (q) => room.boards[q.id]?.length && !room.play.playedQuestionIds.includes(q.id)
  );

  // Question picker
  if (!qid || !board) {
    return (
      <>
        <Scoreboard teams={room.teams} />
        <h2 className="center mt">Choose the next question</h2>
        {playableLeft.length === 0 ? (
          <div className="center">
            <p className="muted">All questions played.</p>
            <button className="btn good" onClick={() => act('endGame')}>
              See final scores →
            </button>
          </div>
        ) : (
          <>
            <ul className="list">
              {playableLeft.map((q) => (
                <li key={q.id}>
                  <span>{q.text}</span>
                  <button className="btn sm" style={{ flex: '0 0 auto' }} onClick={() => act('startQuestion', { questionId: q.id })}>
                    Play ▶
                  </button>
                </li>
              ))}
            </ul>
            <button className="btn secondary" onClick={() => act('endGame')}>
              End game now
            </button>
          </>
        )}
      </>
    );
  }

  return (
    <>
      <Scoreboard teams={room.teams} roundPoints={room.play.roundPoints} />
      <p className="q-text">{question?.text}</p>

      <div className="center" style={{ minHeight: 30 }}>
        {buzzer ? (
          <span className="pill" style={{ fontSize: 18 }}>
            🔔 {buzzer.name} buzzed first!
          </span>
        ) : (
          <span className="muted">Waiting for someone to buzz…</span>
        )}
      </div>

      <Board answers={board} onReveal={(i) => act('reveal', { index: i })} />
      <Strikes count={room.play.strikes} />

      {room.play.stealPending && (
        <p className="center" style={{ color: 'var(--gold)', fontWeight: 800 }}>
          3 strikes! The other team gets one steal guess.
        </p>
      )}

      <div className="row">
        <button className="btn danger" onClick={() => act('strike')}>
          ✗ Strike
        </button>
        <button className="btn secondary" onClick={() => act('clearBuzz')}>
          ↻ Reset buzz
        </button>
      </div>
      <div className="row mt">
        <button className="btn good" onClick={() => act('award', { team: 'A' as Team })}>
          Award {room.play.roundPoints} → {room.teams.A.name}
        </button>
        <button className="btn good" onClick={() => act('award', { team: 'B' as Team })}>
          Award {room.play.roundPoints} → {room.teams.B.name}
        </button>
      </div>
    </>
  );
}

/* ----------------------------- GAME OVER ----------------------------- */
function GameOver({ room, act }: { room: Room; act: Act }) {
  const a = room.teams.A;
  const b = room.teams.B;
  const winner = a.score === b.score ? null : a.score > b.score ? a : b;
  return (
    <div className="center">
      <div className="logo">
        <div className="top">{winner ? `${winner.name} WIN!` : 'IT’S A TIE!'}</div>
      </div>
      <Scoreboard teams={room.teams} />
      <div className="row mt" style={{ maxWidth: 460, margin: '20px auto' }}>
        <button className="btn" onClick={() => act('playAgain')}>
          Play again
        </button>
        <a className="btn secondary" href="/">
          Exit
        </a>
      </div>
    </div>
  );
}
