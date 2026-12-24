/** What the planner reasons over, and the questions every part of it asks. */
import { monthOf, addDays, nightsBetween } from '../dates.ts';
import type { Place } from '../places.ts';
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

/** Hours it takes to see: what it says, the tour's, or a walk round a town. */
export const visitHours = (place: Place): number => place.tour?.hours ?? place.hours ?? 2.5;

/** Whether it has somewhere to sleep. */
export const sleepable = (place: Place): boolean => place.role !== 'visit';

/** Gravel a trip that avoids it still accepts in one drive, in km: a town's or a park's last stretch. */
export const SHORT_GRAVEL_KM = 20;

/** Where the car goes for a place: a tour is driven to where it leaves from. */
const nodeOf = (world: World, id: string) => placeOf(world, id).tour?.from ?? id;

/** The drive through all of `ids`, in order; `null` when some part has no road. */
export function drive(world: World, query: TripQuery, ids: readonly string[]): Route | null {
  let hours = 0;
  let km = 0;
  let unpavedKm = 0;
  for (let i = 1; i < ids.length; i++) {
    const from = nodeOf(world, ids[i - 1]!);
    const to = nodeOf(world, ids[i]!);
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
export const tripMonth = (query: TripQuery): number =>
  monthOf(addDays(query.start, Math.floor(nightsBetween(query.start, query.end) / 2)));

/** Every place a plan already uses. */
export const usedIn = (plan: Plan): Set<string> =>
  new Set([...plan.stops.flatMap((s) => [s.id, ...s.trips.flat(), ...s.via]), ...plan.homeVia]);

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
 * and nobody expects it.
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
    return { score: top / 15, reasons: [] };
  }
  const average = (list: typeof parts) =>
    list.reduce((sum, p) => sum + p.weight * p.value, 0) /
    list.reduce((sum, p) => sum + p.weight * 5, 0);
  const strongest = [...parts].sort((x, y) => y.weight * y.value - x.weight * x.value);
  return {
    score: (average(parts) + average(strongest.slice(0, 3))) / 2,
    reasons: strongest
      .filter((p) => p.value >= 4)
      .map((p) => p.interest)
      .slice(0, 3),
  };
}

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
