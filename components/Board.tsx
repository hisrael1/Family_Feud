'use client';

import type { BoardAnswer } from '@/lib/types';

export function Board({
  answers,
  onReveal,
}: {
  answers: BoardAnswer[];
  onReveal?: (index: number) => void;
}) {
  const slots = answers.length;
  return (
    <div className={`board ${slots > 4 ? 'two-col' : ''}`}>
      {answers.map((a, i) => {
        const clickable = Boolean(onReveal) && !a.revealed;
        return (
          <div
            key={i}
            className={`tile ${a.revealed ? 'revealed' : ''} ${clickable ? 'clickable' : ''}`}
            onClick={clickable ? () => onReveal!(i) : undefined}
          >
            {a.revealed ? (
              <>
                <div className="num">{i + 1}</div>
                <div className="answer">
                  <span className="txt">{a.text}</span>
                  <span className="pts">{a.points}</span>
                </div>
              </>
            ) : (
              <div className="hidden-num">{i + 1}</div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function Strikes({ count }: { count: number }) {
  return (
    <div className="strikes">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="strike">
          ✗
        </div>
      ))}
    </div>
  );
}

export function Scoreboard({
  teams,
  activeTeam,
  roundPoints,
}: {
  teams: { A: { name: string; score: number }; B: { name: string; score: number } };
  activeTeam?: 'A' | 'B' | null;
  roundPoints?: number;
}) {
  return (
    <div className="scoreboard">
      <div className={`score ${activeTeam === 'A' ? 'active' : ''}`}>
        <div className="name">{teams.A.name}</div>
        <div className="pts">{teams.A.score}</div>
      </div>
      <div className="round-pot">{roundPoints ?? 0}</div>
      <div className={`score ${activeTeam === 'B' ? 'active' : ''}`}>
        <div className="name">{teams.B.name}</div>
        <div className="pts">{teams.B.score}</div>
      </div>
    </div>
  );
}
