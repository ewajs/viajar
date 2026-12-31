import { isMapLink, shortLink } from '../src/core/map-links.ts';
import type { Answer } from './trips.ts';

/** Some short links go through another first. */
const HOPS = 3;

/** Where one of Google's short links goes. Nothing else is asked for, and nothing is kept. */
export async function openLink(url: string): Promise<Answer> {
  let next = shortLink(url);
  for (let n = 0; next && n < HOPS; n++) {
    const response = await fetch(next, { redirect: 'manual' }).catch(() => null);
    const to = response?.headers.get('location') ?? '';
    if (!isMapLink(to)) break;
    next = shortLink(to);
    if (!next) return { status: 200, body: { url: to } };
  }
  return { status: 404 };
}
