import type { Action, BoardAnswer, Room, Team } from './types';

export class ActionError extends Error {}

function isHost(room: Room, actorId: string) {
  return room.hostId === actorId;
}

function isPlayer(room: Room, actorId: string) {
  return room.players.some((p) => p.id === actorId);
}

function requireHost(room: Room, actorId: string) {
  if (!isHost(room, actorId)) throw new ActionError('Host only');
}

/** Normalize a raw vote for grouping during curation. */
export function normalizeAnswer(s: string): string {
  return s
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N} ]+/gu, '')
    .replace(/\s+/g, ' ');
}

/** Group raw votes for one question into candidate board answers, sorted by count. */
export function groupVotes(votes: Record<string, string>): BoardAnswer[] {
  const groups = new Map<string, { display: string; count: number }>();
  for (const raw of Object.values(votes)) {
    const text = (raw ?? '').trim();
    if (!text) continue;
    const key = normalizeAnswer(text);
    if (!key) continue;
    const existing = groups.get(key);
    if (existing) existing.count += 1;
    else groups.set(key, { display: text, count: 1 });
  }
  const total = Array.from(groups.values()).reduce((a, g) => a + g.count, 0);
  return Array.from(groups.values())
    .sort((a, b) => b.count - a.count)
    .map((g) => ({
      text: g.display,
      count: g.count,
      points: total > 0 ? Math.round((g.count / total) * 100) : 0,
      revealed: false,
    }));
}

/**
 * Pure game-logic reducer. Returns a NEW room (never mutates input).
 * Throws ActionError on invalid actions; the caller maps that to a 4xx.
 */
export function applyAction(prev: Room, actorId: string, action: Action): Room {
  const room: Room = structuredClone(prev);

  switch (action.type) {
    case 'assignTeam': {
      requireHost(room, actorId);
      const p = room.players.find((x) => x.id === action.payload.playerId);
      if (!p) throw new ActionError('No such player');
      p.team = action.payload.team;
      break;
    }

    case 'renameTeam': {
      requireHost(room, actorId);
      const name = action.payload.name.trim().slice(0, 24) || room.teams[action.payload.team].name;
      room.teams[action.payload.team].name = name;
      break;
    }

    case 'setQuestions': {
      requireHost(room, actorId);
      if (room.phase !== 'lobby') throw new ActionError('Edit questions in the lobby only');
      room.questions = action.payload.questions
        .map((q) => ({ id: q.id, text: q.text.trim() }))
        .filter((q) => q.text.length > 0)
        .slice(0, 30);
      break;
    }

    case 'setPhase': {
      requireHost(room, actorId);
      room.phase = action.payload.phase;
      break;
    }

    case 'submitVote': {
      if (!isPlayer(room, actorId)) throw new ActionError('Players only');
      if (room.phase !== 'voting') throw new ActionError('Voting is closed');
      const { questionId, answer } = action.payload;
      if (!room.questions.some((q) => q.id === questionId)) throw new ActionError('No such question');
      room.votes[questionId] = room.votes[questionId] || {};
      const clean = (answer ?? '').trim().slice(0, 80);
      if (clean) room.votes[questionId][actorId] = clean;
      else delete room.votes[questionId][actorId];
      break;
    }

    case 'curateBoard': {
      requireHost(room, actorId);
      const answers = action.payload.answers
        .map((a) => ({
          text: a.text.trim().slice(0, 60),
          count: Math.max(0, Math.floor(a.count)),
          points: Math.max(0, Math.floor(a.points)),
          revealed: false,
        }))
        .filter((a) => a.text.length > 0)
        .slice(0, 8);
      room.boards[action.payload.questionId] = answers;
      break;
    }

    case 'startQuestion': {
      requireHost(room, actorId);
      const { questionId } = action.payload;
      if (!room.boards[questionId]) throw new ActionError('That question has no board yet');
      room.phase = 'playing';
      room.play.questionId = questionId;
      room.play.strikes = 0;
      room.play.stealPending = false;
      room.play.roundPoints = 0;
      room.play.faceoff = { roundId: crypto.randomUUID(), buzzedBy: null };
      room.boards[questionId] = room.boards[questionId].map((a) => ({ ...a, revealed: false }));
      break;
    }

    case 'buzz': {
      // The route resolves the atomic winner and passes it in payload.playerId.
      if (!room.play.faceoff) throw new ActionError('No active face-off');
      if (room.play.faceoff.buzzedBy == null) {
        room.play.faceoff.buzzedBy = action.payload.playerId;
      }
      break;
    }

    case 'clearBuzz': {
      requireHost(room, actorId);
      if (room.play.faceoff) {
        room.play.faceoff = { roundId: crypto.randomUUID(), buzzedBy: null };
      }
      break;
    }

    case 'reveal': {
      requireHost(room, actorId);
      const qid = room.play.questionId;
      if (!qid) throw new ActionError('No active question');
      const board = room.boards[qid];
      const a = board?.[action.payload.index];
      if (!a) throw new ActionError('No such answer');
      if (!a.revealed) {
        a.revealed = true;
        room.play.roundPoints += a.points;
      }
      break;
    }

    case 'strike': {
      requireHost(room, actorId);
      room.play.strikes = Math.min(3, room.play.strikes + 1);
      if (room.play.strikes >= 3) room.play.stealPending = true;
      break;
    }

    case 'award': {
      requireHost(room, actorId);
      const qid = room.play.questionId;
      if (!qid) throw new ActionError('No active question');
      room.teams[action.payload.team as Team].score += room.play.roundPoints;
      if (!room.play.playedQuestionIds.includes(qid)) room.play.playedQuestionIds.push(qid);
      room.play.questionId = null;
      room.play.strikes = 0;
      room.play.stealPending = false;
      room.play.roundPoints = 0;
      room.play.faceoff = null;
      break;
    }

    case 'endGame': {
      requireHost(room, actorId);
      room.phase = 'gameover';
      break;
    }

    case 'playAgain': {
      requireHost(room, actorId);
      room.phase = 'lobby';
      room.teams.A.score = 0;
      room.teams.B.score = 0;
      room.votes = {};
      room.boards = {};
      room.play = {
        questionId: null,
        strikes: 0,
        stealPending: false,
        roundPoints: 0,
        faceoff: null,
        playedQuestionIds: [],
      };
      break;
    }

    default: {
      throw new ActionError(`Unknown action: ${(action as any).type}`);
    }
  }

  room.version = prev.version + 1;
  return room;
}
