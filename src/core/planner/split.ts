/** Breaking a drive that's too long with nights on the way. */
import type { TripQuery } from '../trip.ts';
import {
  drive,
  fitOf,
  hoursBetween,
  sleepable,
  tooLong,
  tooRough,
  tripMonth,
  type World,
} from './world.ts';

/** What one more night on the way costs, in hours of driving. */
const NIGHT = 4;

/**
 * Where to sleep between two places so that no day goes past the limits: the fewest nights
 * first, then the shortest detour, evenly cut days and the nicer towns.
 *
 * Every town near the way is a node, two towns within a day's drive are joined, and
 * Dijkstra's algorithm finds the cheapest chain. Works for one night as for five.
 * @returns The places to sleep in, in order; `[]` when a day is enough; `null` when nothing works.
 */
export function splitDrive(
  world: World,
  query: TripQuery,
  from: string,
  to: string,
  avoid: ReadonlySet<string> = new Set(),
): string[] | null {
  const direct = drive(world, query, [from, to]);
  if (!direct) return null;
  if (!tooLong(direct, query)) return [];
  const month = tripMonth(query);
  const ends = new Set([from, to]);
  const towns = [...world.places.values()].filter(
    (p) =>
      sleepable(p) &&
      !ends.has(p.id) &&
      !avoid.has(p.id) &&
      hoursBetween(world, query, from, p.id) + hoursBetween(world, query, p.id, to) <=
        direct.hours * 1.25 + 1,
  );
  const price = new Map<string, number>([[to, 0]]);
  for (const p of towns)
    price.set(
      p.id,
      NIGHT +
        Math.max(0, p.crowd[month]! - 3) * 0.6 -
        (p.role === 'stay' ? fitOf(p, query).score : 0),
    );

  const cost = new Map([[from, 0]]);
  const before = new Map<string, string>();
  const open = new Set([from]);
  while (open.size) {
    let id = from;
    let least = Infinity;
    for (const candidate of open) {
      const c = cost.get(candidate)!;
      if (c < least) [id, least] = [candidate, c];
    }
    if (id === to) break;
    open.delete(id);
    for (const [next, extra] of price) {
      if (next === id) continue;
      const day = drive(world, query, [id, next]);
      if (!day || tooLong(day, query) || tooRough(day, query)) continue;
      // The square makes 6 + 6 hours cheaper than 9 + 3.
      const c = least + day.hours + day.hours ** 2 * 0.02 + extra;
      if (c >= (cost.get(next) ?? Infinity)) continue;
      cost.set(next, c);
      before.set(next, id);
      open.add(next);
    }
  }
  if (!before.has(to)) return null;
  const chain: string[] = [];
  for (let id = before.get(to)!; id !== from; id = before.get(id)!) chain.unshift(id);
  return chain;
}
