import { NextRequest, NextResponse } from 'next/server';
import { claimBuzz, getRoom, saveRoom } from '@/lib/store';
import { applyAction, ActionError } from '@/lib/reducer';
import type { Action } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code: rawCode } = await params;
  const code = rawCode.toUpperCase();
  const body = await req.json().catch(() => ({}));
  const actorId = String(body.actorId ?? '');
  const type = String(body.type ?? '') as Action['type'];
  let payload = body.payload ?? {};

  const room = await getRoom(code);
  if (!room) return NextResponse.json({ error: 'Room not found' }, { status: 404 });
  if (!type) return NextResponse.json({ error: 'Missing action type' }, { status: 400 });

  // Buzz is resolved atomically so the first thumb provably wins, regardless
  // of who's request lands first at the reducer.
  if (type === 'buzz') {
    if (!room.play.faceoff) return NextResponse.json({ error: 'No active face-off' }, { status: 409 });
    const winner = await claimBuzz(code, room.play.faceoff.roundId, actorId);
    payload = { playerId: winner };
  }

  try {
    const next = applyAction(room, actorId, { type, payload } as Action);
    await saveRoom(next);
    return NextResponse.json({ room: next });
  } catch (e) {
    if (e instanceof ActionError) {
      return NextResponse.json({ error: e.message }, { status: 400 });
    }
    console.error(e);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
