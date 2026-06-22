import { NextResponse } from 'next/server';
import { getRoom, saveRoom } from '@/lib/store';
import { freshQuestions } from '@/lib/questions';
import type { Room } from '@/lib/types';

export const dynamic = 'force-dynamic';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I/O for clarity

function randomCode(): string {
  let c = '';
  for (let i = 0; i < 4; i++) c += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return c;
}

async function uniqueCode(): Promise<string> {
  for (let i = 0; i < 10; i++) {
    const c = randomCode();
    if (!(await getRoom(c))) return c;
  }
  return randomCode() + Math.floor(Math.random() * 10);
}

export async function POST() {
  const code = await uniqueCode();
  const hostId = crypto.randomUUID();
  const room: Room = {
    code,
    version: 1,
    hostId,
    phase: 'lobby',
    createdAt: Date.now(),
    players: [],
    teams: { A: { name: 'Team 1', score: 0 }, B: { name: 'Team 2', score: 0 } },
    questions: freshQuestions(),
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
  await saveRoom(room);
  return NextResponse.json({ code, hostId });
}
