import { NextRequest, NextResponse } from 'next/server';
import { getRoom, saveRoom } from '@/lib/store';
import type { Team } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const room = await getRoom(code.toUpperCase());
  if (!room) return NextResponse.json({ error: 'Room not found' }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  let name = String(body.name ?? '').trim().slice(0, 24);
  if (!name) return NextResponse.json({ error: 'Name required' }, { status: 400 });

  // de-dupe display names
  const taken = new Set(room.players.map((p) => p.name.toLowerCase()));
  if (taken.has(name.toLowerCase())) {
    let n = 2;
    while (taken.has(`${name} (${n})`.toLowerCase())) n++;
    name = `${name} (${n})`;
  }

  const playerId = crypto.randomUUID();
  // auto-balance teams by current counts
  const aCount = room.players.filter((p) => p.team === 'A').length;
  const bCount = room.players.filter((p) => p.team === 'B').length;
  const team: Team = aCount <= bCount ? 'A' : 'B';

  room.players.push({ id: playerId, name, team });
  room.version += 1;
  await saveRoom(room);

  return NextResponse.json({ playerId, name, team });
}
