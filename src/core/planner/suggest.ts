/** What could be added or changed, each with what it costs and why it's worth it. */
import type { Plan, TripQuery } from '../trip.ts';
import { legsOf, outingOf, type Leg, type Outing } from './read.ts';
import {
  drivable,
  drive,
  fitOf,
  openInMonth,
  placeOf,
  tooLong,
  tooRough,
  tripMonth,
  usedIn,
  type Fit,
  type World,
} from './world.ts';

/** The longest one-way drive for a day trip, in hours. */
const DAY_TRIP_HOURS = 2.6;
/** The longest day out, visit included, in hours. */
const DAY_OUT_HOURS = 12.5;

export interface TripIdea extends Outing {
  readonly id: string;
  readonly fit: Fit;
}

/** Day trips from a place, best first: how well they fit, less the hours at the wheel. */
export function tripIdeas(
  world: World,
  query: TripQuery,
  base: string,
  used: ReadonlySet<string> = new Set(),
): TripIdea[] {
  const month = tripMonth(query);
  const limit = Math.min(DAY_TRIP_HOURS, query.maxHours / 2);
  const ideas: TripIdea[] = [];
  for (const place of world.places.values()) {
    if (place.id === base || used.has(place.id) || place.role === 'stopover') continue;
    if (place.id === query.origin || !openInMonth(place, month) || !drivable(place, query))
      continue;
    const there = drive(world, query, [base, place.id]);
    if (!there || there.hours > (place.tour ? 0.75 : limit) || tooRough(there, query)) continue;
    const outing = outingOf(world, query, base, place.id)!;
    if (outing.totalHours > DAY_OUT_HOURS) continue;
    ideas.push({ id: place.id, fit: fitOf(place, query), ...outing });
  }
  const worth = (i: TripIdea) => i.fit.score - i.driveHours * 0.05;
  return ideas.sort((x, y) => worth(y) - worth(x));
}

export interface WayIdea {
  readonly id: string;
  /** What the detour adds, in hours. */
  readonly extraHours: number;
  readonly fit: Fit;
}

/** Places to see on a drive without going much out of the way. */
export function wayIdeas(world: World, query: TripQuery, plan: Plan, leg: Leg): WayIdea[] {
  const used = usedIn(plan);
  const month = tripMonth(query);
  const ideas: WayIdea[] = [];
  for (const place of world.places.values()) {
    if (used.has(place.id) || place.tour || place.role === 'stopover') continue;
    if (place.id === query.origin || !openInMonth(place, month) || !drivable(place, query))
      continue;
    const route = drive(world, query, [leg.from, ...leg.via, place.id, leg.to]);
    const last = drive(world, query, [place.id, leg.to]);
    if (!route || !last || last.hours < 0.3 || tooRough(route, query)) continue;
    const first = drive(world, query, [leg.via.at(-1) ?? leg.from, place.id]);
    const extraHours = route.hours - leg.hours;
    if (!first || first.hours < 0.3 || extraHours > 1) continue;
    if (tooLong(route, query) && !leg.over) continue;
    ideas.push({ id: place.id, extraHours: Math.max(0, extraHours), fit: fitOf(place, query) });
  }
  const worth = (i: WayIdea) => i.fit.score - i.extraHours * 0.3;
  return ideas.sort((x, y) => worth(y) - worth(x)).slice(0, 5);
}

/** The best position for a new stop, and the hours it adds. */
export function bestPosition(
  world: World,
  query: TripQuery,
  plan: Plan,
  id: string,
): { index: number; extraHours: number } {
  const ids = [query.origin, ...plan.stops.map((s) => s.id), query.origin];
  let best = { index: 0, extraHours: Infinity };
  for (let i = 1; i < ids.length; i++) {
    const now = drive(world, query, [ids[i - 1]!, ids[i]!])?.hours ?? 0;
    const then = drive(world, query, [ids[i - 1]!, id, ids[i]!])?.hours ?? Infinity;
    if (then - now < best.extraHours - 1e-6) best = { index: i - 1, extraHours: then - now };
  }
  return best;
}

export interface StopIdea {
  readonly id: string;
  /** Hours at the wheel compared with now: negative is less. */
  readonly extraHours: number;
  readonly fit: Fit;
}

/** Other places to stay instead of a stop, within the limits on both sides. */
export function swapIdeas(world: World, query: TripQuery, plan: Plan, index: number): StopIdea[] {
  const ids = [query.origin, ...plan.stops.map((s) => s.id), query.origin];
  const [from, now, to] = [ids[index]!, ids[index + 1]!, ids[index + 2]!];
  const current = placeOf(world, now);
  const used = usedIn(plan);
  const today = drive(world, query, [from, now, to])?.hours ?? 0;
  const ideas: (StopIdea & { worth: number })[] = [];
  for (const place of world.places.values()) {
    if (place.role !== 'stay' || used.has(place.id) || place.id === query.origin) continue;
    const into = drive(world, query, [from, place.id]);
    const out = drive(world, query, [place.id, to]);
    if (!into || !out || tooRough(into, query) || tooRough(out, query)) continue;
    if (tooLong(into, query) || tooLong(out, query)) continue;
    const fit = fitOf(place, query);
    const extraHours = into.hours + out.hours - today;
    const alike = current.tags.filter((t) => place.tags.includes(t)).length / place.tags.length;
    ideas.push({
      id: place.id,
      extraHours,
      fit,
      worth: fit.score + alike * 0.25 - Math.max(0, extraHours) * 0.05,
    });
  }
  return ideas.sort((x, y) => y.worth - x.worth).slice(0, 3);
}

/** Places to stay that would add the most to a plan for the driving they take. */
export function stopIdeas(world: World, query: TripQuery, plan: Plan): StopIdea[] {
  const used = usedIn(plan);
  const worth = (i: StopIdea) => i.fit.score - Math.max(0, i.extraHours) * 0.06;
  return [...world.places.values()]
    .filter(
      (p) =>
        p.role === 'stay' &&
        !used.has(p.id) &&
        p.id !== query.origin &&
        openInMonth(p, tripMonth(query)) &&
        drivable(p, query),
    )
    .map((p) => ({
      id: p.id,
      fit: fitOf(p, query),
      extraHours: bestPosition(world, query, plan, p.id).extraHours,
    }))
    .filter((i) => Number.isFinite(i.extraHours))
    .sort((x, y) => worth(y) - worth(x))
    .slice(0, 4);
}

/** The drives that break the limits. */
export const brokenLegs = (world: World, query: TripQuery, plan: Plan): Leg[] =>
  legsOf(world, query, plan).filter((l) => l.over || l.noRoad || tooRough(l, query));
