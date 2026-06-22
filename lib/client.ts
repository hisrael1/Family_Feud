'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Room } from './types';

export function lsGet(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function lsSet(key: string, value: string) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

/** Poll room state ~every second, skipping unchanged payloads via the version param. */
export function usePolledRoom(code: string) {
  const [room, setRoom] = useState<Room | null>(null);
  const [error, setError] = useState<string | null>(null);
  const versionRef = useRef<number>(-1);

  const tick = useCallback(async () => {
    if (typeof document !== 'undefined' && document.hidden) return;
    try {
      const res = await fetch(`/api/room/${code}/state?v=${versionRef.current}`, {
        cache: 'no-store',
      });
      if (res.status === 404) {
        setError('Room not found');
        return;
      }
      const data = await res.json();
      if (data.changed === false) return;
      if (data.room) {
        versionRef.current = data.room.version;
        setRoom(data.room);
        setError(null);
      }
    } catch {
      /* transient; keep last state */
    }
  }, [code]);

  useEffect(() => {
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [tick]);

  // Allow optimistic local updates after a successful action POST.
  const setRoomDirect = useCallback((r: Room) => {
    versionRef.current = r.version;
    setRoom(r);
  }, []);

  return { room, error, setRoomDirect, refresh: tick };
}

export async function sendAction(
  code: string,
  actorId: string,
  type: string,
  payload: Record<string, unknown> = {}
): Promise<{ room?: Room; error?: string }> {
  try {
    const res = await fetch(`/api/room/${code}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actorId, type, payload }),
    });
    const data = await res.json();
    if (!res.ok) return { error: data.error || 'Action failed' };
    return { room: data.room };
  } catch {
    return { error: 'Network error' };
  }
}
