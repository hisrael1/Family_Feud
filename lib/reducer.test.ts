import { describe, expect, it } from 'vitest';
import { applyAction, groupVotes, normalizeAnswer, ActionError } from './reducer';
import type { Room } from './types';

function makeRoom(): Room {
  return {
    code: 'TEST',
    version: 1,
    hostId: 'host',
    phase: 'lobby',
    createdAt: 0,
    players: [
      { id: 'p1', name: 'Al', team: 'A' },
      { id: 'p2', name: 'Bo', team: 'B' },
    ],
    teams: { A: { name: 'Team 1', score: 0 }, B: { name: 'Team 2', score: 0 } },
    questions: [{ id: 'q1', text: 'Q?' }],
    votes: {},
    boards: {},
    play: {
      questionId: null,
      strikes: 0,
      stealPending: false,
      roundPoints: 0,
      faceoff: null,
      playedQuestionIds: [],
    },
  };
}

describe('normalize + group', () => {
  it('groups case/punctuation-insensitive answers', () => {
    const groups = groupVotes({ a: 'Yelling', b: 'yelling!', c: 'Shouting' });
    expect(groups[0].text.toLowerCase()).toBe('yelling');
    expect(groups[0].count).toBe(2);
    expect(groups[0].points).toBe(67); // 2/3
  });
  it('normalizes', () => {
    expect(normalizeAnswer('  Hello, World!! ')).toBe('hello world');
  });
});

describe('host guards', () => {
  it('rejects non-host setPhase', () => {
    const room = makeRoom();
    expect(() => applyAction(room, 'p1', { type: 'setPhase', payload: { phase: 'voting' } })).toThrow(
      ActionError
    );
  });
  it('does not mutate the input room', () => {
    const room = makeRoom();
    applyAction(room, 'host', { type: 'setPhase', payload: { phase: 'voting' } });
    expect(room.phase).toBe('lobby');
  });
});

describe('voting', () => {
  it('records a vote during voting', () => {
    let room = applyAction(makeRoom(), 'host', { type: 'setPhase', payload: { phase: 'voting' } });
    room = applyAction(room, 'p1', { type: 'submitVote', payload: { questionId: 'q1', answer: 'Pizza' } });
    expect(room.votes.q1.p1).toBe('Pizza');
  });
  it('blocks voting when closed', () => {
    const room = makeRoom();
    expect(() =>
      applyAction(room, 'p1', { type: 'submitVote', payload: { questionId: 'q1', answer: 'x' } })
    ).toThrow(ActionError);
  });
});

describe('full game flow', () => {
  it('reveal accrues points; 3 strikes flag steal; award banks the pot', () => {
    let room = makeRoom();
    room = applyAction(room, 'host', {
      type: 'curateBoard',
      payload: {
        questionId: 'q1',
        answers: [
          { text: 'A', count: 5, points: 50, revealed: false },
          { text: 'B', count: 3, points: 30, revealed: false },
        ],
      },
    });
    room = applyAction(room, 'host', { type: 'startQuestion', payload: { questionId: 'q1' } });
    expect(room.phase).toBe('playing');

    room = applyAction(room, 'host', { type: 'reveal', payload: { index: 0 } });
    expect(room.play.roundPoints).toBe(50);
    // revealing again is idempotent
    room = applyAction(room, 'host', { type: 'reveal', payload: { index: 0 } });
    expect(room.play.roundPoints).toBe(50);

    room = applyAction(room, 'host', { type: 'strike', payload: {} });
    room = applyAction(room, 'host', { type: 'strike', payload: {} });
    expect(room.play.stealPending).toBe(false);
    room = applyAction(room, 'host', { type: 'strike', payload: {} });
    expect(room.play.strikes).toBe(3);
    expect(room.play.stealPending).toBe(true);

    room = applyAction(room, 'host', { type: 'award', payload: { team: 'B' } });
    expect(room.teams.B.score).toBe(50);
    expect(room.play.questionId).toBeNull();
    expect(room.play.playedQuestionIds).toContain('q1');
  });

  it('first buzz wins; later buzz ignored by reducer', () => {
    let room = makeRoom();
    room = applyAction(room, 'host', {
      type: 'curateBoard',
      payload: { questionId: 'q1', answers: [{ text: 'A', count: 1, points: 100, revealed: false }] },
    });
    room = applyAction(room, 'host', { type: 'startQuestion', payload: { questionId: 'q1' } });
    room = applyAction(room, 'p1', { type: 'buzz', payload: { playerId: 'p1' } });
    room = applyAction(room, 'p2', { type: 'buzz', payload: { playerId: 'p2' } });
    expect(room.play.faceoff?.buzzedBy).toBe('p1');
  });
});
