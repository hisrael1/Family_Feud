import type { Room } from './types';

const TTL_SECONDS = 60 * 60 * 24; // rooms self-expire after 24h
const ROOM_KEY = (code: string) => `room:${code}`;
const BUZZ_KEY = (code: string, roundId: string) => `room:${code}:buzz:${roundId}`;

// Vercel's Upstash integration injects KV_REST_API_* (and/or UPSTASH_REDIS_REST_*).
const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const hasRedis = Boolean(REDIS_URL && REDIS_TOKEN);

// ---------- In-memory fallback (single-process `next dev` only) ----------
type MemEntry = { value: any; expires: number };
const g = globalThis as any;
if (!g.__ffMem) g.__ffMem = new Map<string, MemEntry>();
const mem: Map<string, MemEntry> = g.__ffMem;

function memGet<T>(key: string): T | null {
  const e = mem.get(key);
  if (!e) return null;
  if (e.expires < Date.now()) {
    mem.delete(key);
    return null;
  }
  return e.value as T;
}
function memSet(key: string, value: any) {
  mem.set(key, { value, expires: Date.now() + TTL_SECONDS * 1000 });
}
function memSetNX(key: string, value: any): boolean {
  if (memGet(key) != null) return false;
  memSet(key, value);
  return true;
}

// ---------- Upstash Redis implementation ----------
async function redisClient() {
  const { Redis } = await import('@upstash/redis');
  return new Redis({ url: REDIS_URL!, token: REDIS_TOKEN! });
}

export async function getRoom(code: string): Promise<Room | null> {
  if (!hasRedis) return memGet<Room>(ROOM_KEY(code));
  const redis = await redisClient();
  return (await redis.get<Room>(ROOM_KEY(code))) ?? null;
}

export async function saveRoom(room: Room): Promise<void> {
  if (!hasRedis) {
    memSet(ROOM_KEY(room.code), room);
    return;
  }
  const redis = await redisClient();
  await redis.set(ROOM_KEY(room.code), room, { ex: TTL_SECONDS });
}

export async function roomExists(code: string): Promise<boolean> {
  return (await getRoom(code)) != null;
}

/**
 * Atomically claim the buzz for a face-off round. Returns the winning playerId.
 * First caller wins via SET NX; later callers read back the existing winner.
 */
export async function claimBuzz(code: string, roundId: string, playerId: string): Promise<string> {
  const key = BUZZ_KEY(code, roundId);
  if (!hasRedis) {
    if (memSetNX(key, playerId)) return playerId;
    return memGet<string>(key) ?? playerId;
  }
  const redis = await redisClient();
  const ok = await redis.set(key, playerId, { nx: true, ex: 3600 });
  if (ok === 'OK') return playerId;
  return (await redis.get<string>(key)) ?? playerId;
}
