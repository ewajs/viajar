/**
 * From what one would like to do to days: each wish goes to the stop it's nearest to, the sure
 * ones first and then the maybes, at the traveller's pace. What has an hour of its own stays.
 */
import { addDays } from '../dates.ts';
import type { Plan, Stop, TripQuery } from '../trip.ts';
import { fillDays, fullDays, outingOf, seatDays, trimmed, whyNot } from './days.ts';
import { usedIn, type World } from './world.ts';

/** The stop from which a place takes the least driving, or -1 when none can. */
export function nearestStop(world: World, query: TripQuery, plan: Plan, id: string): number {
  let [best, least] = [-1, Infinity];
  plan.stops.forEach((stop, i) => {
    if (stop.overnight || stop.id === id || whyNot(world, query, stop.id, id)) return;
    const hours = outingOf(world, query, stop.id, [id])!.driveHours;
    if (hours < least - 0.01) [best, least] = [i, hours];
  });
  return best;
}

export interface Wishes {
  readonly yes: readonly string[];
  readonly maybe: readonly string[];
}

/** Wishes a plan has no day for. */
export const pending = (plan: Plan, { yes, maybe }: Wishes): string[] => {
  const used = usedIn(plan);
  return [...yes, ...maybe].filter((id) => !used.has(id));
};

export function arrangeDays(world: World, query: TripQuery, plan: Plan, wishes: Wishes): Plan {
  const fixed = new Set(Object.keys(plan.hours ?? {}));
  const cleared: Plan = {
    ...plan,
    stops: plan.stops.map((stop) => ({
      ...stop,
      trips: trimmed(stop.trips.map((day) => day.filter((id) => fixed.has(id)))),
      arrival: (stop.arrival ?? []).filter((id) => fixed.has(id)),
    })),
  };
  const taken = usedIn(cleared);
  const home = new Map<string, number>();
  for (const id of [...wishes.yes, ...wishes.maybe])
    if (!taken.has(id)) home.set(id, nearestStop(world, query, cleared, id));
  let date = query.start;
  const stops = cleared.stops.map((stop, i): Stop => {
    const first = addDays(date, 1);
    date = addDays(date, stop.nights);
    const mine = (list: readonly string[]) => new Set(list.filter((id) => home.get(id) === i));
    let next: Stop = stop;
    for (const wish of [mine(wishes.yes), mine(wishes.maybe)])
      if (wish.size) next = fillDays(world, query, next, first, taken, wish, fullDays(stop), wish);
    next.trips.flat().forEach((id) => taken.add(id));
    // Only what isn't tied to its day can move to one when it opens.
    return stop.trips.some((day) => day.length) ? next : seatDays(world, next, first);
  });
  return { ...cleared, stops };
}
