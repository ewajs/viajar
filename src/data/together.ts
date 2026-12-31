/**
 * Keeps trips planned with someone else in step with the server (server/), which only ever sees
 * them encrypted: the key comes from the link's secret, and the secret stays on the devices.
 */
import { isMapLink } from '../core/map-links.ts';
import type { World } from '../core/planner/world.ts';
import { allKnown, packTrip, unpackTrip, type SharedTrip } from '../core/share.ts';
import { contentOf, hasNews, receive, type Received, type SyncState } from '../core/together.ts';
import type { Trip } from '../core/trip.ts';
import { readStored, type Opened, type Push, type Stored } from '../core/wire.ts';
import { deflate, fromLetters, inflate, toLetters } from './pack.ts';

/** More than any trip takes, unpacked, in characters. */
const MAX_TEXT = 1_000_000;
const TIMEOUT_MS = 15_000;

export const newSecret = (): string => toLetters(crypto.getRandomValues(new Uint8Array(16)));

// ---- Locked with the secret

interface Keys {
  /** What the server calls the trip. */
  readonly id: string;
  readonly key: CryptoKey;
}
const known = new Map<string, Promise<Keys>>();

/** Two things from one secret, neither of which gives the other or the secret away. */
function keysOf(secret: string): Promise<Keys> {
  const make = async (): Promise<Keys> => {
    const from = await crypto.subtle.importKey('raw', fromLetters(secret), 'HKDF', false, [
      'deriveBits',
      'deriveKey',
    ]);
    const use = (what: string) => ({
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(),
      info: new TextEncoder().encode(`viajar ${what}`),
    });
    const id = await crypto.subtle.deriveBits(use('id'), from, 128);
    const aes = { name: 'AES-GCM', length: 256 };
    const key = await crypto.subtle.deriveKey(use('key'), from, aes, false, ['encrypt', 'decrypt']);
    return { id: toLetters(new Uint8Array(id)), key };
  };
  const keys = known.get(secret) ?? make();
  known.set(secret, keys);
  return keys;
}

const IV = 12;

export async function lock(secret: string, trip: SharedTrip): Promise<string> {
  const { key } = await keysOf(secret);
  const iv = crypto.getRandomValues(new Uint8Array(IV));
  const text = await deflate(packTrip(trip));
  const locked = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, text));
  const all = new Uint8Array(IV + locked.length);
  all.set(iv);
  all.set(locked, IV);
  return toLetters(all);
}

/** `null` when it isn't a trip this version can read. */
export async function unlock(secret: string, data: string): Promise<SharedTrip | null> {
  try {
    const { key } = await keysOf(secret);
    const all = fromLetters(data);
    const text = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: all.slice(0, IV) },
      key,
      all.slice(IV),
    );
    const trip = await inflate(new Uint8Array(text), MAX_TEXT);
    return trip === null ? null : unpackTrip(trip);
  } catch {
    return null;
  }
}

// ---- The server

/** Nobody has it there, or not any more. */
type Gone = 'gone';

export class Server {
  readonly #url: string;
  constructor(url: string) {
    this.#url = url;
  }

  /** What's newer than `after`; `null` when nothing is. Throws without signal. */
  async get(secret: string, after = 0): Promise<Stored | null | Gone> {
    const response = await this.#ask(secret, after ? `?after=${after}` : '');
    if (response.status === 204) return null;
    return response.status === 404 ? 'gone' : this.#read(response);
  }

  /** The new version's number, or what somebody else sent first. */
  async put(secret: string, push: Push): Promise<number | Stored | Gone> {
    const body = JSON.stringify(push);
    const response = await this.#ask(secret, '', { method: 'PUT', body });
    if (response.status === 404) return 'gone';
    if (response.status === 409) return this.#read(response);
    if (!response.ok) throw new Error(`put: ${response.status}`);
    return ((await response.json()) as { version: number }).version;
  }

  /** Counts one more for a place of Google's that we don't have. It carries nothing else. */
  async missed(place: string): Promise<void> {
    await fetch(`${this.#url}/v1/misses/${place}`, { method: 'POST', keepalive: true });
  }

  /** Where one of Google's short links goes; `null` when it goes nowhere. Throws without signal. */
  async open(link: string): Promise<string | null> {
    const response = await fetch(`${this.#url}/v1/links?url=${encodeURIComponent(link)}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`open: ${response.status}`);
    const { url } = (await response.json()) as Opened;
    return isMapLink(url) ? url : null;
  }

  async #ask(secret: string, more: string, init: RequestInit = {}): Promise<Response> {
    const { id } = await keysOf(secret);
    return fetch(`${this.#url}/v1/trips/${id}${more}`, {
      ...init,
      ...(init.body && { headers: { 'content-type': 'application/json' } }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }

  async #read(response: Response): Promise<Stored> {
    const stored =
      response.ok || response.status === 409 ? readStored(await response.json()) : null;
    if (!stored) throw new Error(`get: ${response.status}`);
    return stored;
  }
}

// ---- In step

export interface Shelf {
  /** The trip as it is this very moment: it may change while the server answers. */
  trip(id: string): Trip | undefined;
  world(): World;
  /** What somebody else sent, already put together with what's here. */
  received(id: string, received: Received): void;
  /** `sent` is now what both ends have. */
  sent(id: string, version: number, sent: SharedTrip): void;
}

/** Somebody else can be first a few times in a row, but not forever. */
const TRIES = 5;

/** Brings what's new and sends what's ours. Never throws: without signal it's `waiting`. */
export async function sync(server: Server, shelf: Shelf, id: string): Promise<SyncState> {
  /** Whether what arrived could be put in. */
  const put = async (secret: string, stored: Stored): Promise<boolean> => {
    const theirs = await unlock(secret, stored.data);
    const world = shelf.world();
    if (!theirs || !allKnown(theirs, (place) => world.places.has(place))) return false;
    const trip = shelf.trip(id);
    if (trip?.together?.secret === secret)
      shelf.received(id, receive(world, trip, trip.together, stored.version, theirs));
    return true;
  };
  try {
    const first = shelf.trip(id)?.together;
    if (!first) return 'synced';
    const { secret, version } = first;
    // Deleted there after a long time unused: this copy starts it again.
    let gone = false;
    if (version) {
      const news = await server.get(secret, version);
      if (news === 'gone') gone = true;
      else if (news && !(await put(secret, news))) return 'old';
    }
    for (let n = 0; n < TRIES; n++) {
      const trip = shelf.trip(id);
      if (trip?.together?.secret !== secret || !(gone || hasNews(trip))) return 'synced';
      const content = contentOf(trip);
      const data = await lock(secret, content);
      const answer = await server.put(secret, { base: gone ? 0 : trip.together.version, data });
      gone = answer === 'gone';
      if (answer === 'gone') continue;
      if (typeof answer === 'number') shelf.sent(id, answer, content);
      else if (!(await put(secret, answer))) return 'old';
    }
    return 'waiting';
  } catch {
    return 'waiting';
  }
}
