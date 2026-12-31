import {
  isPlaceId,
  isTripId,
  MAX_DATA,
  readPush,
  type Opened,
  type Push,
  type Stored,
} from '../src/core/wire.ts';
import { openLink } from './links.ts';

export interface Env {
  readonly DB: D1Database;
  readonly REQUESTS: RateLimit;
  readonly NEW_TRIPS: RateLimit;
  /** Separated by spaces. */
  readonly ORIGINS: string;
}

export interface Answer {
  readonly status: number;
  readonly body?: Stored | Opened | { readonly version: number };
}

const DAY_MS = 86_400_000;
/** How long a trip nobody opens is kept, in days: each phone still has its copy. */
export const KEPT_DAYS = 400;
/** Opening a trip writes down the day only this often, in days. */
const NOTED_DAYS = 30;
/** No new trips past this size: well inside what the plan includes. */
const MAX_BYTES = 1_000_000_000;

export async function answer(request: Request, env: Env, now: number): Promise<Answer> {
  const url = new URL(request.url);
  const id = /^\/v1\/trips\/([^/]+)$/.exec(url.pathname)?.[1];
  const link = url.pathname === '/v1/links' && request.method === 'GET';
  const missed = /^\/v1\/misses\/([^/]+)$/.exec(url.pathname)?.[1];
  if (!link && !isPlaceId(missed) && !isTripId(id)) return { status: 404 };
  const who = request.headers.get('cf-connecting-ip') ?? '';
  if (!(await env.REQUESTS.limit({ key: who })).success) return { status: 429 };
  if (link) return openLink(url.searchParams.get('url') ?? '');
  const today = Math.floor(now / DAY_MS);
  if (isPlaceId(missed))
    return request.method === 'POST' ? count(env.DB, missed, today) : { status: 405 };
  if (!isTripId(id)) return { status: 404 };
  if (request.method === 'GET')
    return read(env.DB, id, Number(url.searchParams.get('after')) || 0, today);
  if (request.method !== 'PUT') return { status: 405 };
  // The length comes first, so nobody makes us read something huge.
  if (Number(request.headers.get('content-length') ?? Infinity) > MAX_DATA + 100)
    return { status: 413 };
  const push = readPush(await request.json().catch(() => null));
  if (!push) return { status: 400 };
  if (push.base === 0 && !(await env.NEW_TRIPS.limit({ key: who })).success) return { status: 429 };
  return write(env.DB, id, push, today);
}

const find = (db: D1Database, id: string) =>
  db.prepare('SELECT version, data, used FROM trips WHERE id = ?').bind(id);

async function read(db: D1Database, id: string, after: number, today: number): Promise<Answer> {
  const trip = await find(db, id).first<Stored & { used: number }>();
  if (!trip) return { status: 404 };
  if (trip.used <= today - NOTED_DAYS)
    await db.prepare('UPDATE trips SET used = ? WHERE id = ?').bind(today, id).run();
  const { version, data } = trip;
  // Not `<=`: after a restored backup ours may be older than what the phone knows.
  return version === after ? { status: 204 } : { status: 200, body: { version, data } };
}

/** Only on top of the version it was made on, in one statement: two at once can't both win. */
async function write(
  db: D1Database,
  id: string,
  { base, data }: Push,
  today: number,
): Promise<Answer> {
  if (base === 0) {
    const { meta } = await db.prepare('SELECT 1').run();
    if (meta.size_after > MAX_BYTES) return { status: 507 };
  }
  const statement = base
    ? db
        .prepare(
          'UPDATE trips SET version = version + 1, data = ?, used = ? WHERE id = ? AND version = ?',
        )
        .bind(data, today, id, base)
    : db
        .prepare(
          'INSERT INTO trips (data, used, id, version) VALUES (?, ?, ?, 1) ON CONFLICT DO NOTHING',
        )
        .bind(data, today, id);
  const { meta } = await statement.run();
  if (meta.changes) return { status: 200, body: { version: base + 1 } };
  const trip = await find(db, id).first<Stored>();
  return trip ? { status: 409, body: { version: trip.version, data: trip.data } } : { status: 404 };
}

/** Only Google's id and how many times: not who, nor what for. */
async function count(db: D1Database, place: string, today: number): Promise<Answer> {
  const { meta } = await db.prepare('SELECT 1').run();
  if (meta.size_after > MAX_BYTES) return { status: 507 };
  await db
    .prepare(
      'INSERT INTO misses (place, times, last) VALUES (?, 1, ?) ON CONFLICT DO UPDATE SET times = times + 1, last = excluded.last',
    )
    .bind(place, today)
    .run();
  return { status: 204 };
}

export const forgetOld = (db: D1Database, now: number) =>
  db
    .prepare('DELETE FROM trips WHERE used < ?')
    .bind(Math.floor(now / DAY_MS) - KEPT_DAYS)
    .run();
