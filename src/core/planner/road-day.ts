/** What to know before setting off on a drive. */
import type { LatLng } from '../providers.ts';
import { sunOn } from '../sky.ts';
import type { TripQuery } from '../trip.ts';
import type { Leg } from './read.ts';
import { placeOf, visitHours, type World } from './world.ts';

/** A stretch without fuel worth a warning, in km. */
export const LONG_GAP_KM = 120;
/** A quarter of an hour's rest every two hours. */
const REST = 0.25 / 2;

export interface FuelGap {
  /** Where the last station is, in km from the start; 0 is before leaving. */
  readonly fromKm: number;
  readonly km: number;
  /** A place we know near that last station. */
  readonly near: string | null;
}

export interface RoadDay {
  /**
   * The latest to leave and arrive before sunset, visits and rests included, as an hour of
   * the day; `null` where the Sun doesn't set.
   */
  readonly leaveBy: number | null;
  readonly sunset: number | null;
  readonly gaps: readonly FuelGap[];
}

const nodeOf = (world: World, id: string) => placeOf(world, id).tour?.from ?? id;

export function roadDay(world: World, query: TripQuery, leg: Leg, date: string): RoadDay {
  const sunset = sunOn(date, placeOf(world, leg.to).pos)?.set ?? null;
  const visits = leg.via.reduce((sum, id) => sum + visitHours(placeOf(world, id)), 0);
  const leaveBy = sunset === null ? null : sunset - leg.hours * (1 + REST) - visits;
  return { leaveBy, sunset, gaps: fuelGaps(world, query, leg) };
}

/** The long stretches of a drive without fuel, from the last station before each. */
export function fuelGaps(world: World, query: TripQuery, leg: Leg): FuelGap[] {
  const { table } = world;
  if (!table.fuel || leg.noRoad) return [];
  const ids = [leg.from, ...leg.via, leg.to].map((id) => nodeOf(world, id));
  const marks: number[] = [];
  const line: LatLng[] = [];
  let start = 0;
  for (let i = 1; i < ids.length; i++) {
    const [from, to] = [ids[i - 1]!, ids[i]!];
    if (from === to) continue;
    marks.push(...table.fuel(from, to, query.gravel).map((km) => start + km));
    line.push(...table.line(from, to, query.gravel));
    start += table.route(from, to, query.gravel)?.km ?? 0;
  }
  // One leaves with a full tank, and arriving counts as finding fuel.
  const stops = [0, ...marks, leg.km];
  return stops.slice(1).flatMap((km, i) => {
    const fromKm = stops[i]!;
    if (km - fromKm < LONG_GAP_KM) return [];
    const at = pointAt(line, leg.km ? fromKm / leg.km : 0);
    return [{ fromKm, km: km - fromKm, near: at ? nearest(world, at) : null }];
  });
}

const distance = (a: LatLng, b: LatLng) =>
  Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos((a[0] * Math.PI) / 180)) * 111.2;

/** The point at a share of a line's length. */
function pointAt(line: readonly LatLng[], share: number): LatLng | null {
  const lengths = line.slice(1).map((p, i) => distance(line[i]!, p));
  let left = lengths.reduce((sum, l) => sum + l, 0) * share;
  for (const [i, length] of lengths.entries()) {
    if (left <= length) {
      const [a, b] = [line[i]!, line[i + 1]!];
      const part = length ? left / length : 0;
      return [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part];
    }
    left -= length;
  }
  return line.at(-1) ?? null;
}

/** The closest town in the catalogue, if it's close enough to name. */
function nearest(world: World, at: LatLng): string | null {
  let best: string | null = null;
  let least = 20;
  for (const place of world.places.values()) {
    if (place.role === 'visit') continue;
    const km = distance(at, place.pos);
    if (km < least) [best, least] = [place.id, km];
  }
  return best;
}
