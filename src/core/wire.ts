/**
 * What the app and the server (server/) say to each other about a trip planned together. The
 * server keeps `data` without being able to read it: it's encrypted on the phone, and the key
 * never leaves the link (src/data/together.ts).
 *
 *     GET /v1/trips/<id>?after=<version>  → 200 Stored, 204 nothing newer, 404
 *     PUT /v1/trips/<id>  Push            → 200 { version }, 409 Stored (somebody was first), 404
 */

/**
 * And about Google's short links, which only their redirect says where they go, and a page can't
 * see redirects:
 *
 *     GET /v1/links?url=<short link>  → 200 Opened, 404
 */
export interface Opened {
  readonly url: string;
}

/**
 * And which of Google's places people open that we don't have, counted by their id:
 *
 *     POST /v1/misses/<place id>  → 204
 */
export const isPlaceId = (x: unknown): x is string =>
  typeof x === 'string' && /^[\w-]{20,200}$/.test(x);

/** A trip as the server has it. */
export interface Stored {
  /** 1 the first time, and one more with every change. */
  readonly version: number;
  /** Base 64. */
  readonly data: string;
}

export interface Push {
  /** The version these changes were made on; 0 to put a trip there for the first time. */
  readonly base: number;
  readonly data: string;
}

/** Far more than any trip, in characters. */
export const MAX_DATA = 150_000;

export const isTripId = (x: unknown): x is string => typeof x === 'string' && /^[\w-]{22}$/.test(x);

const isVersion = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0;
const isData = (x: unknown): x is string =>
  typeof x === 'string' && x.length <= MAX_DATA && /^[\w+/-]+=*$/.test(x);

export function readPush(raw: unknown): Push | null {
  const { base, data } = (raw ?? {}) as Record<string, unknown>;
  return isVersion(base) && isData(data) ? { base, data } : null;
}

export function readStored(raw: unknown): Stored | null {
  const { version, data } = (raw ?? {}) as Record<string, unknown>;
  return isVersion(version) && isData(data) ? { version, data } : null;
}
