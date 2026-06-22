import { NextRequest, NextResponse } from 'next/server';
import { getRoom } from '@/lib/store';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const room = await getRoom(code.toUpperCase());
  if (!room) return NextResponse.json({ error: 'Room not found' }, { status: 404 });

  // Lightweight polling: if the client already has this version, say so.
  const v = req.nextUrl.searchParams.get('v');
  if (v !== null && Number(v) === room.version) {
    return NextResponse.json({ changed: false, version: room.version });
  }
  return NextResponse.json({ changed: true, room });
}
