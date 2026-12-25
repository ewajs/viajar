/**
 * From what one would like to do to days: each wish goes to the stop it's nearest to, the sure
 * ones first and then the maybes, at the traveller's pace. What has an hour of its own stays.
 */
import { addDays, weekdayOf } from '../dates.ts';
import type { Plan, Stop, TripQuery } from '../trip.ts';
import { arrivalIdeas, fillDays, outingOf, seatDays, trimmed, whyNot } from './days.ts';
import { placeOf, usedIn, type World } from './world.ts';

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
      if (wish.size)
        next = fillDays(world, query, next, first, { used: taken, loved: wish, only: wish });
    next.trips.flat().forEach((id) => taken.add(id));
    // Only what isn't tied to its day can move to one when it opens.
    return stop.trips.some((day) => day.length) ? next : seatDays(world, next, first);
  });
  return { ...cleared, stops };
}

/**
 * One day filled in: with what one said yes or maybe to, if any of it is near, or the best there
 * is. What the day has with an hour of its own stays; the rest is changed for something else.
 * @param day Which full day of the stop, or -1 for the one one arrives.
 * @param seen What was suggested before, not to suggest it again.
 * @returns `null` when there's nothing else to suggest.
 */
export function suggestDay(
  world: World,
  query: TripQuery,
  plan: Plan,
  index: number,
  day: number,
  date: string,
  wishes: Wishes,
  seen: readonly string[] = [],
): Plan | null {
  const stop = plan.stops[index]!;
  const fixed = (id: string) => plan.hours?.[id] !== undefined;
  const now = (day < 0 ? stop.arrival : stop.trips[day]) ?? [];
  const kept = now.filter(fixed);
  const put = (ids: readonly string[]): Plan => ({
    ...plan,
    stops: plan.stops.with(
      index,
      day < 0
        ? { ...stop, arrival: ids }
        : {
            ...stop,
            trips: Array.from(
              { length: Math.max(day + 1, stop.trips.length) },
              (_, i) => (i === day ? ids : stop.trips[i]) ?? [],
            ),
          },
    ),
  });
  const bare = put(kept);
  const used = new Set([...usedIn(bare), ...now, ...seen]);
  const near = (list: readonly string[]) =>
    new Set(list.filter((id) => !used.has(id) && nearestStop(world, query, bare, id) === index));
  if (day < 0) {
    if (kept.length) return null;
    const ideas = arrivalIdeas(world, query, stop.id, used).filter(
      ({ id }) => placeOf(world, id).openDays?.includes(weekdayOf(date)) ?? true,
    );
    const best =
      ideas.find((i) => near(wishes.yes).has(i.id)) ??
      ideas.find((i) => near(wishes.maybe).has(i.id)) ??
      ideas[0];
    return best ? put([best.id]) : null;
  }
  const first = addDays(date, -day);
  let next = bare.stops[index]!;
  for (const wish of [near(wishes.yes), near(wishes.maybe)])
    if (wish.size && (next.trips[day]?.length ?? 0) === kept.length)
      next = fillDays(world, query, next, first, { used, loved: wish, only: wish, day });
  // Whatever goes well with it, or something of ours when there was no wish.
  next = fillDays(world, query, next, first, { used, day });
  const found = next.trips[day] ?? [];
  return found.length > kept.length ? { ...plan, stops: plan.stops.with(index, next) } : null;
}
