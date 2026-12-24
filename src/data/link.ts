/** Trips in links: deflated and in base 64, after the `#`, so no server ever sees them. */
import { packTrip, unpackTrip, type SharedTrip } from '../core/share.ts';

const PREFIX = '#viaje=';
/** A link that unpacks to more than this isn't a trip, in characters. */
const MAX_TEXT = 200_000;

export async function tripLink(trip: SharedTrip): Promise<string> {
  const packed = new Blob([packTrip(trip)])
    .stream()
    .pipeThrough(new CompressionStream('deflate-raw'));
  const bytes = new Uint8Array(await new Response(packed).arrayBuffer());
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const text = btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  return `${location.origin}${location.pathname}${PREFIX}${text}`;
}

export const hasTrip = (hash: string): boolean => hash.startsWith(PREFIX);

/** The trip's part of whatever was pasted: a link, or a message with one in it. */
export const hashIn = (text: string): string =>
  new RegExp(`${PREFIX}[\\w-]+`).exec(text)?.[0] ?? '';

/** The trip in an address's hash; `null` when it's damaged or isn't one. */
export async function tripFromHash(hash: string): Promise<SharedTrip | null> {
  try {
    const text = hash.slice(PREFIX.length).replaceAll('-', '+').replaceAll('_', '/');
    const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
    const reader = new Blob([bytes])
      .stream()
      .pipeThrough(new DecompressionStream('deflate-raw'))
      .getReader();
    const decoder = new TextDecoder();
    let json = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      json += decoder.decode(value, { stream: true });
      if (json.length > MAX_TEXT) return null;
    }
    return unpackTrip(json);
  } catch {
    return null;
  }
}
