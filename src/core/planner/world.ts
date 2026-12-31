/** What the planner reasons over, and the questions every part of it asks. */
import { monthOf, addDays, nightsBetween } from '../dates.ts';
import type { Activity, Place } from '../places.ts';
import type { Route, TravelTable } from '../providers.ts';
import { INTERESTS, type Interest, type Plan, type TripQuery } from '../trip.ts';

export interface World {
  readonly places: ReadonlyMap<string, Place>;
  readonly table: TravelTable;
}

export function placeOf(world: World, id: string): Place {
  const place = world.places.get(id);
  if (!place) throw new Error(`Unknown place: ${id}`);
  return place;
}

/** Something to do at a place in a day, however its entry says it. */
export interface Visit {
  /** The activity's; `visit` when the entry has none. */
  readonly id: string;
  readonly hours: number;
  readonly effort: 1 | 2 | 3;
  /** Where the car is left: the place itself, unless it starts somewhere else. */
  readonly node: string;
  readonly activity?: Activity;
}

const known = new WeakMap<Place, readonly Visit[]>();

/** What can be done there within a day, the usual one first; treks of several days aren't. */
export function visitsOf(place: Place): readonly Visit[] {
  const before = known.get(place);
  if (before) return before;
  const visits: Visit[] = place.plans
    ? place.plans
        .filter((p) => !p.days)
        .map((activity) => {
          const { id, hours, effort, from } = activity;
          return { id, hours, effort, node: from ?? place.id, activity };
        })
    : [
        {
          id: 'visit',
          // A walk round a town.
          hours: 2.5,
          effort: 1,
          node: place.id,
        },
      ];
  known.set(place, visits);
  return visits;
}

/**
 * What one would do there coming from `near`: the usual, unless another starts closer. Champaquí
 * is climbed from either side, and which one depends on where one sleeps.
 */
export function visitOf(world: World, query: TripQuery, id: string, near?: string): Visit {
  const place = placeOf(world, id);
  const [first, ...others] = visitsOf(place);
  // Only a trek of several days: its first day stands for it.
  if (!first) return { id: 'visit', hours: 8, effort: 3, node: place.plans?.[0]?.from ?? id };
  if (!near || others.every((v) => v.node === first.node)) return first;
  const far = (v: Visit) =>
    v.node === near ? 0 : (world.table.route(near, v.node, query.gravel)?.hours ?? Infinity);
  return others.reduce((best, v) => (far(v) < far(best) - 0.01 ? v : best), first);
}

/** Where the car goes for each of `ids`, driven to in that order. */
export function nodesOf(world: World, query: TripQuery, ids: readonly string[]): string[] {
  const nodes: string[] = [];
  for (const id of ids) nodes.push(visitOf(world, query, id, nodes.at(-1)).node);
  return nodes;
}

/** Whether it has somewhere to sleep. */
export const sleepable = (place: Place): boolean => place.role !== 'visit';

/** Gravel a trip that avoids it still accepts in one drive, in km: a town's or a park's last stretch. */
export const SHORT_GRAVEL_KM = 20;

/** The drive through all of `ids`, in order; `null` when some part has no road. */
export function drive(world: World, query: TripQuery, ids: readonly string[]): Route | null {
  let hours = 0;
  let km = 0;
  let unpavedKm = 0;
  // A town one sleeps in is where the car is, whatever there is to do in it.
  const nodes = nodesOf(world, query, ids);
  for (let i = 1; i < nodes.length; i++) {
    const from = nodes[i - 1]!;
    const to = nodes[i]!;
    if (from === to) continue;
    const route = world.table.route(from, to, query.gravel);
    if (!route) return null;
    hours += route.hours;
    km += route.km;
    unpavedKm += route.unpavedKm;
  }
  return { hours, km, unpavedKm };
}

/** Hours of the drive; `Infinity` when there's no road. */
export const hoursBetween = (world: World, query: TripQuery, a: string, b: string): number =>
  drive(world, query, [a, b])?.hours ?? Infinity;

/** Whether a drive goes past what the traveller accepts in a day. */
export const tooLong = (route: Route, query: TripQuery): boolean =>
  route.hours > query.maxHours + 0.01 || (query.maxKm !== null && route.km > query.maxKm);

/** Whether a drive has more gravel than the traveller accepts. */
export const tooRough = (route: Route, query: TripQuery): boolean =>
  query.gravel === 'avoid' && route.unpavedKm > SHORT_GRAVEL_KM;

/** The month the trip is mostly in, 0 to 11. */
export function tripMonth(query: TripQuery): number {
  // Asked for every place from every base.
  let month = months.get(query);
  if (month === undefined) {
    month = monthOf(addDays(query.start, Math.floor(nightsBetween(query.start, query.end) / 2)));
    months.set(query, month);
  }
  return month;
}
const months = new WeakMap<TripQuery, number>();

/** Every place a plan already uses. */
export const usedIn = (plan: Plan): Set<string> =>
  new Set([
    ...plan.stops.flatMap((s) => [s.id, ...s.trips.flat(), ...(s.arrival ?? []), ...s.via]),
    ...plan.homeVia,
  ]);

/** How good a place is at something, 0 to 5, that month. */
export function appealOf(place: Place, interest: Interest, month: number): number {
  if (interest !== 'quiet') return place.appeal[interest] ?? 0;
  return ((5 - place.crowd[month]!) / 4) * 5;
}

export interface Fit {
  /** 0 to 1. Only for ordering and for {@link fitLevel}: too rough to show as a number. */
  readonly score: number;
  /** What it's good at among what the traveller asked for, best first: the "why". */
  readonly reasons: readonly Interest[];
}

/**
 * How well a place suits the traveller. Half of it is the average over everything they care
 * about; the other half, its three strongest points, because nowhere is good at everything
 * and nobody expects it. A place one only visits needs a single good reason to go, so its
 * strongest point counts more than all the rest.
 */
export function fitOf(place: Place, query: TripQuery): Fit {
  const month = tripMonth(query);
  const parts = INTERESTS.map((interest) => {
    const weight = query.interests[interest] ?? 0;
    return { interest, weight, value: appealOf(place, interest, month) };
  }).filter((p) => p.weight > 0);
  if (!parts.length) {
    // Nothing in particular: whatever a place does best counts, three things of it.
    const best = Object.values(place.appeal).sort((x, y) => y - x);
    const top = best.slice(0, 3).reduce((sum, value) => sum + value, 0);
    return { score: forVisit(place, top / 15, (best[0] ?? 0) / 5), reasons: [] };
  }
  const average = (list: typeof parts) =>
    list.reduce((sum, p) => sum + p.weight * p.value, 0) /
    list.reduce((sum, p) => sum + p.weight * 5, 0);
  const strongest = [...parts].sort((x, y) => y.weight * y.value - x.weight * x.value);
  const overall = (average(parts) + average(strongest.slice(0, 3))) / 2;
  const most = Math.max(...parts.map((p) => p.weight));
  const point = strongest[0]!;
  return {
    score: forVisit(place, overall, ((point.weight / most) * point.value) / 5),
    reasons: strongest
      .filter((p) => p.value >= 4)
      .map((p) => p.interest)
      .slice(0, 3),
  };
}

const forVisit = (place: Place, overall: number, strongest: number): number =>
  place.role === 'visit' ? strongest * 0.6 + overall * 0.4 : overall;

/** The fit in words' worth of precision. */
export type FitLevel = 'great' | 'good' | 'fair';
export const fitLevel = (score: number): FitLevel =>
  score >= 0.72 ? 'great' : score >= 0.55 ? 'good' : 'fair';

/** Whether the traveller would take their car there: rough roads are only for who doesn't mind them. */
export const drivable = (place: Place, query: TripQuery): boolean =>
  place.access !== 'rough' || query.gravel === 'any';

/** Whether a place can be visited at all in the trip's month. */
export const openInMonth = (place: Place, month: number): boolean =>
  !place.closedMonths?.includes(month + 1);

/** Whether that month there's something to go for: what one goes to see may be away. */
export const inSeason = (place: Place, month: number): boolean =>
  !place.plans?.length || place.plans.some((p) => !p.months || p.months.includes(month + 1));

/** Whether to offer it that month. */
export const worthInMonth = (place: Place, month: number): boolean =>
  openInMonth(place, month) && inSeason(place, month);
