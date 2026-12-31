/**
 * Google Maps links in what the traveller writes: the hotel's in a booking, the restaurant's in a
 * note. They're found wherever they are, and what they say about the place (its name, its point)
 * is read from the link itself, so it costs nothing and works without a key.
 */
import type { LatLng } from './providers.ts';
import type { Trip } from './trip.ts';

/** What a link says about its place. */
export interface MapSpot {
  readonly name: string | null;
  readonly pos: LatLng | null;
}

const URLS = /https?:\/\/[^\s<>"]+/gi;
/** What comes after a link in a sentence, not in the link. */
const TRAILING = /[.,;:!?)\]]+$/;
const MAPS =
  /^https?:\/\/(maps\.app\.goo\.gl\/|goo\.gl\/maps\/|(www\.)?google\.[a-z.]{2,6}\/maps\b|maps\.google\.[a-z.]{2,6}\/)/i;
const SHORT = /^https?:\/\/(maps\.app\.goo\.gl\/|goo\.gl\/maps\/)([\w-]{4,40})/i;

export const isMapLink = (url: string): boolean => MAPS.test(url);

/** A short link without what sharing adds to it; `null` when it isn't one. It says nothing itself. */
export function shortLink(url: string): string | null {
  const found = SHORT.exec(url);
  return found && `https://${found[1]!.toLowerCase()}${found[2]}`;
}

export type Piece =
  { readonly text: string } | { readonly url: string; readonly kind: 'map' | 'web' };

/** A text cut at its links. */
export function piecesOf(text: string): Piece[] {
  const pieces: Piece[] = [];
  let from = 0;
  for (const found of text.matchAll(URLS)) {
    const url = found[0].replace(TRAILING, '');
    if (found.index > from) pieces.push({ text: text.slice(from, found.index) });
    pieces.push({ url, kind: isMapLink(url) ? 'map' : 'web' });
    from = found.index + url.length;
  }
  if (from < text.length) pieces.push({ text: text.slice(from) });
  return pieces;
}

export const mapLinksIn = (text: string | undefined): string[] =>
  piecesOf(text ?? '').flatMap((p) => ('url' in p && p.kind === 'map' ? [p.url] : []));

const point = (lat: string, lng: string): LatLng | null => {
  const pos: LatLng = [Number(lat), Number(lng)];
  return Math.abs(pos[0]) <= 90 && Math.abs(pos[1]) <= 180 ? pos : null;
};

function decoded(text: string): string {
  try {
    return decodeURIComponent(text.replaceAll('+', ' ')).trim();
  } catch {
    return '';
  }
}

/** What a whole link says; both `null` when it says nothing, as with a short one. */
export function readMapLink(url: string): MapSpot {
  const written = decoded(
    /\/place\/([^/@?]+)/.exec(url)?.[1] ??
      /[?&](?:q|query|destination)=([^&#]+)/.exec(url)?.[1] ??
      '',
  );
  // A dropped pin is called by its coordinates, one way or the other.
  const numbers = /^(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)$/.exec(written);
  const pin = /!3d(-?[\d.]+)!4d(-?[\d.]+)/.exec(url);
  const pos = pin ? point(pin[1]!, pin[2]!) : numbers && point(numbers[1]!, numbers[2]!);
  // What people share from the phone is the name with its address after it.
  const name = numbers || /\d°/.test(written) ? '' : written.split(', ')[0]!.slice(0, 100);
  return { name: name || null, pos };
}

/** A map link somebody wrote, and the place of the trip it's about; `null` for a plan of a day. */
export interface Written {
  readonly url: string;
  readonly place: string | null;
}

/** Every map link in a trip's bookings, notes and own plans. */
export const mapLinksOf = ({ notes, plan }: Pick<Trip, 'notes' | 'plan'>): Written[] => [
  ...Object.entries(notes).flatMap(([place, note]) =>
    [note.contact, note.stay, note.ref, note.text]
      .flatMap(mapLinksIn)
      .map((url) => ({ url, place })),
  ),
  ...(plan.own ?? []).flatMap((o) => mapLinksIn(o.text)).map((url) => ({ url, place: null })),
];
