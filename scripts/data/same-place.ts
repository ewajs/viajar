/** Whether a place found by its name is the one we meant: Google always finds something. */
import type { LatLng } from '../../src/core/providers.ts';

const words = (name: string): string[] =>
  name
    .normalize('NFD')
    .replaceAll(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !/^(de|del|la|las|el|los|y|en|a|san|santa|villa)$/.test(w));

/** What covers so much ground that two people put its point far apart. */
const WIDE =
  /parque|reserva|laguna|lago|salar|salina|glaciar|quebrada|valle|bosque|esteros|ruta|camino|cuesta|dique|embalse|cerro|volcan|peninsula|bajo|monumento natural/;

const kmBetween = ([a, b]: LatLng, [c, d]: LatLng): number =>
  111.2 * Math.hypot(a - c, (b - d) * Math.cos((a * Math.PI) / 180));

export interface Named {
  readonly name: string;
  readonly pos: LatLng;
}

export function samePlace(ours: Named, theirs: Named, town = false): boolean {
  const [a, b] = [words(ours.name), words(theirs.name)];
  if (!a.length || !b.length) return false;
  const shared = a.filter((w) => b.includes(w)).length;
  // One name says all the other does, or nearly: "Museo Rocsen" and "Museo Polifacético Rocsen".
  if (shared / Math.min(a.length, b.length) < 1 && shared / Math.max(a.length, b.length) < 0.6)
    return false;
  // A town and something called after it share a word: a town's name has to be the whole of it.
  if (town && b.length > a.length) return false;
  const wide = WIDE.test(
    ours.name
      .normalize('NFD')
      .replaceAll(/\p{Diacritic}/gu, '')
      .toLowerCase(),
  );
  return kmBetween(ours.pos, theirs.pos) <= (town ? 10 : wide ? 25 : 3);
}
