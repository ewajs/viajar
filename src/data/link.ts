/** Links: a trip whole, deflated after the `#` so no server ever sees it, or the way into one. */
import { packTrip, unpackTrip, type SharedTrip } from '../core/share.ts';
import { isSecret } from '../core/together.ts';
import { deflate, fromLetters, inflate, toLetters } from './pack.ts';

const COPY = '#viaje=';
const TOGETHER = '#juntos=';
/** A link that unpacks to more than this isn't a trip, in characters. */
export const MAX_TEXT = 1_000_000;

const here = () => `${location.origin}${location.pathname}`;

/** A copy of the trip: whoever opens it gets their own. */
export const tripLink = async (trip: SharedTrip): Promise<string> =>
  `${here()}${COPY}${toLetters(await deflate(packTrip(trip)))}`;

/** The way into a trip that's planned together. */
export const togetherLink = (secret: string): string => `${here()}${TOGETHER}${secret}`;

export const hasTrip = (hash: string): boolean =>
  hash.startsWith(COPY) || hash.startsWith(TOGETHER);

/** The trip's part of whatever was pasted: a link, or a message with one in it. */
export const hashIn = (text: string): string =>
  new RegExp(`(${COPY}|${TOGETHER})[\\w-]+`).exec(text)?.[0] ?? '';

/** What opens the trip in an address's hash; `null` when that isn't what it has. */
export function secretIn(hash: string): string | null {
  const secret = hash.startsWith(TOGETHER) ? hash.slice(TOGETHER.length) : null;
  return isSecret(secret) ? secret : null;
}

/** The trip in an address's hash; `null` when it's damaged or isn't one. */
export async function tripFromHash(hash: string): Promise<SharedTrip | null> {
  if (!hash.startsWith(COPY)) return null;
  try {
    const text = await inflate(fromLetters(hash.slice(COPY.length)), MAX_TEXT);
    return text === null ? null : unpackTrip(text);
  } catch {
    return null;
  }
}
