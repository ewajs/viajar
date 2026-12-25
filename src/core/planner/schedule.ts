/**
 * A day in hours. The order comes from the plan; the times are worked out from when one leaves,
 * what each thing takes, the road and the meals, so that nobody has to keep an agenda. What has an
 * hour of its own (a booking, a dinner) stays there, and the rest goes around it. Morning,
 * afternoon and evening are only stretches of these hours.
 */
import { withRests, type Habits } from '../car.ts';
import type { PartOfDay } from '../places.ts';
import { measureLine } from '../nearby.ts';
import type { Route } from '../providers.ts';
import { sunOn } from '../sky.ts';
import type { OwnPlan, Plan, TripQuery } from '../trip.ts';
import { legsOf, type Day } from './read.ts';
import { drive, placeOf, visitOf, type World } from './world.ts';

export interface Slot {
  readonly kind: 'drive' | 'visit' | 'meal' | 'own';
  /** Hours of the day; past 24 when it ends after midnight. */
  readonly start: number;
  readonly end: number;
  /** Where a visit is, or a meal: `null` when we know of no town there. */
  readonly place?: string | null;
  /** For a drive. */
  readonly from?: string;
  readonly to?: string;
  readonly meal?: 'lunch' | 'tea';
  /** For a visit: one eats there, or takes a picnic. */
  readonly lunch?: boolean;
  /** For what the traveller wrote. */
  readonly own?: OwnPlan;
  /** It has an hour of its own. */
  readonly fixed?: boolean;
  /** How long after its hour one gets there. */
  readonly late?: number;
}

export interface Schedule {
  readonly slots: readonly Slot[];
  /** When one sets off, and whether the traveller said so. */
  readonly start: number;
  readonly chosen: boolean;
  /** For a day with a drive to somewhere else: when one gets there. */
  readonly arrival: number | null;
  readonly end: number;
}

/** When each part of the day begins. */
export const PARTS: Record<PartOfDay, number> = { morning: 0, afternoon: 12.5, evening: 19 };
export const partOf = (hour: number): PartOfDay =>
  hour < PARTS.afternoon ? 'morning' : hour < PARTS.evening ? 'afternoon' : 'evening';

/** One can have lunch between these, and at best around the hour in the middle. */
const LUNCH = { from: 12, to: 14.5, best: 13, hours: 1 };
const TEA = { from: 16, to: 18.5, best: 17, hours: 0.5 };
/** What's best in the afternoon, or at the end of it, isn't started before. */
const EARLIEST: Partial<Record<PartOfDay, number>> = { afternoon: 14, evening: 18 };
/** A visit this long has time for a sandwich in it. */
const EATS_THERE = 3;
/** A drive this short isn't worth breaking for a meal. */
const SHORT_DRIVE = 1;

/** How a day is told apart in a plan: its stop, and which day there, 0 being the one one arrives. */
export const dayKey = (plan: Plan, day: Day): string =>
  `${day.stop === null ? 'home' : plan.stops[day.stop]!.id}:${day.index}`;

/** What the traveller wrote for a day, in order. */
export const ownOf = (plan: Plan, day: Day): readonly OwnPlan[] =>
  (plan.own ?? []).filter((o) => o.day === dayKey(plan, day)).toSorted((x, y) => x.at - y.at);

/** This close to the road, in km: a city one goes round is still where one eats. */
const BY_THE_ROAD = 12;
const along = new WeakMap<World, Map<string, { town: string; along: number }[]>>();

/** The towns on the way, with how many hours in. Asked for again and again, so it's kept. */
function townsAlong(world: World, query: TripQuery, from: string, to: string, route: Route) {
  const known = along.get(world) ?? new Map<string, { town: string; along: number }[]>();
  along.set(world, known);
  const key = `${from} ${to} ${query.gravel}`;
  let towns = known.get(key);
  if (!towns) {
    const road = measureLine(world.table.line(from, to, query.gravel));
    towns = [...world.places.values()].flatMap((place) => {
      if (place.role === 'visit' || place.id === from || place.id === to) return [];
      const on = road.length ? road.find(place.pos, BY_THE_ROAD) : null;
      return on ? [{ town: place.id, along: (on.along / road.length) * route.hours }] : [];
    });
    // Without a line to measure, the ones the road table goes through.
    if (!road.length)
      towns = world.table
        .path(from, to, query.gravel)
        .slice(1, -1)
        .filter((id) => placeOf(world, id).role !== 'visit')
        .map((id) => ({ town: id, along: world.table.route(from, id, query.gravel)!.hours }));
    known.set(key, towns);
  }
  return towns;
}

export function scheduleOf(
  world: World,
  query: TripQuery,
  plan: Plan,
  day: Day,
  habits: Habits,
  /** To try another hour to leave at. */
  leaving?: number,
): Schedule {
  const said = leaving ?? plan.starts?.[dayKey(plan, day)];
  const leg = day.leg === undefined ? undefined : legsOf(world, query, plan)[day.leg]!;
  const base = day.sleep;
  const slots: Slot[] = [];
  const own = [...ownOf(plan, day)];
  let now = said ?? habits.departure;
  let here = leg ? leg.from : base!;
  let node = leg ? leg.from : base!;
  let eaten = false;
  let tea = false;
  let arrival: number | null = null;
  let moved = false;

  const add = (slot: Slot) => {
    slots.push(slot);
    now = slot.end;
  };
  const eat = (meal: 'lunch' | 'tea', place: string | null) => {
    add({
      kind: 'meal',
      meal,
      place,
      start: now,
      end: now + (meal === 'lunch' ? LUNCH : TEA).hours,
    });
    if (meal === 'lunch') eaten = true;
    else tea = true;
  };
  /** The traveller's own plans that begin before `until`. */
  const keep = (until: number) => {
    while (own.length && own[0]!.at < until) {
      const plan = own.shift()!;
      const start = Math.max(now, plan.at);
      if (plan.at <= LUNCH.to && plan.at + plan.hours > LUNCH.from) eaten = true;
      add({
        kind: 'own',
        own: plan,
        fixed: true,
        start,
        end: start + plan.hours,
        ...(start > plan.at + 0.1 && { late: start - plan.at }),
      });
    }
  };

  /** To another place, stopping to eat where the hour finds one. */
  const go = (to: string, id: string) => {
    const route = to === node ? null : drive(world, query, [node, to]);
    if (!route || !route.hours) {
      [here, node] = [id, to];
      return;
    }
    const from = here;
    let left = route.hours;
    let at = 0;
    let since = from;
    const towns = townsAlong(world, query, node, to, route);
    /** The town one would be passing at the best hour for it, and how far along it is. */
    const stopFor = (window: typeof LUNCH) => {
      const passed = towns.flatMap(({ town, along }) => {
        if (along <= at + 0.4 || route.hours - along < 0.4) return [];
        const hour = now + withRests(along - at, habits);
        return hour >= window.from && hour <= window.to ? [{ town, along, hour }] : [];
      });
      const off = (x: { hour: number }) => Math.abs(x.hour - window.best);
      const best = passed.sort((x, y) => off(x) - off(y))[0];
      if (best) return { town: best.town as string | null, along: best.along };
      // Somewhere on the road, then.
      const pace = withRests(1, habits);
      return { town: null, along: at + Math.max(0, window.best - now) / pace };
    };
    const breakFor = (meal: 'lunch' | 'tea', window: typeof LUNCH) => {
      const { town, along } = stopFor(window);
      const hours = Math.min(left, along - at);
      if (hours > 0.05)
        add({
          kind: 'drive',
          from: since,
          to: town ?? id,
          start: now,
          end: now + withRests(hours, habits),
        });
      left -= hours;
      at += hours;
      if (town) since = town;
      eat(meal, town);
    };
    const end = () => now + withRests(left, habits);
    if (left >= SHORT_DRIVE) {
      if (!eaten && now < LUNCH.to && end() > LUNCH.to) breakFor('lunch', LUNCH);
      if (!tea && now < TEA.to && end() > TEA.to && left >= SHORT_DRIVE) breakFor('tea', TEA);
    }
    if (left > 0.01) add({ kind: 'drive', from: since, to: id, start: now, end: end() });
    [here, node] = [id, to];
  };

  const visit = (id: string) => {
    const place = placeOf(world, id);
    const { hours, node: at, activity } = visitOf(world, query, id, node);
    const fixed = plan.hours?.[id];
    const way = at === node ? 0 : withRests(drive(world, query, [node, at])?.hours ?? 0, habits);
    // Somebody's dinner, or their booking, comes before what wouldn't be over by then.
    if (own.length && own[0]!.at < now + way + hours * 0.5) {
      if (here !== base && base && !leg) go(base, base);
      keep(own[0]!.at + 0.01);
    }
    const earliest = fixed ?? (activity?.best ? (EARLIEST[activity.best] ?? 0) : 0);
    // One waits at home, not there: the day begins later, unless the traveller said when.
    if (!moved && said === undefined && !leg && now + way < earliest) {
      if (earliest - way > LUNCH.best) eaten = true;
      now = earliest - way;
    }
    moved = true;
    go(at, id);
    const start = Math.max(now, earliest);
    const picnic = hours >= EATS_THERE || place.good?.includes('picnic');
    if (
      !eaten &&
      now >= LUNCH.from &&
      now < LUNCH.to &&
      !picnic &&
      (!fixed || fixed >= now + LUNCH.hours)
    )
      eat('lunch', id);
    const begins = Math.max(now, start);
    const ends = begins + hours;
    const lunch = !eaten && begins <= LUNCH.best + 0.25 && ends > LUNCH.best;
    if (lunch) eaten = true;
    add({
      kind: 'visit',
      place: id,
      start: begins,
      end: ends,
      ...(lunch && { lunch }),
      ...(fixed !== undefined && { fixed: true }),
      ...(fixed !== undefined && begins > fixed + 0.1 && { late: begins - fixed }),
    });
  };

  // Setting off after lunch time, one has eaten already.
  if (now > LUNCH.best + 0.25) eaten = true;
  if (leg) {
    keep(now);
    leg.via.forEach(visit);
    go(leg.to, leg.to);
    arrival = now;
    if (!eaten && now >= LUNCH.from && now < LUNCH.to && base) eat('lunch', base);
  }
  // Around where one sleeps: the day's outing, or what's left of the day one arrives.
  if (base && day.trip?.length) {
    day.trip.forEach(visit);
    go(base, base);
  }
  keep(Infinity);
  return { slots, start: slots[0]?.start ?? now, chosen: said !== undefined, arrival, end: now };
}

export interface Better {
  readonly start: number;
  /** What one gains: lunch at a decent hour in a town, daylight, or a bed before it's late. */
  readonly lunch: string | null;
  readonly lunchAt: number | null;
  readonly daylight: boolean;
  readonly arrival: number;
}

/** Nobody wants to be looking for their bed later than this. */
const LATE = 22;

/**
 * A better hour to leave on a day of driving, when there is one: so that lunch finds one in a town
 * between twelve and two, one arrives with daylight, and never late to sleep.
 */
export function betterStart(
  world: World,
  query: TripQuery,
  plan: Plan,
  day: Day,
  habits: Habits,
): Better | null {
  if (day.leg === undefined) return null;
  const leg = legsOf(world, query, plan)[day.leg]!;
  if (leg.noRoad || leg.hours < 2.5) return null;
  const sunset = sunOn(day.date, placeOf(world, leg.to).pos)?.set ?? null;
  const cost = (at?: number) => {
    const plans = scheduleOf(world, query, plan, day, habits, at);
    const { slots, start } = plans;
    const arrival = plans.arrival!;
    const meal = slots.find((s) => s.meal === 'lunch');
    let sum = Math.max(0, 8 - start) * 1.2 + Math.max(0, start - habits.departure) * 0.5;
    if (meal) sum += Math.abs(meal.start - LUNCH.best) * 1.5 + (meal.place ? 0 : 3);
    if (sunset !== null) sum += Math.max(0, arrival - sunset) * 3;
    return { sum: sum + Math.max(0, arrival - LATE) * 6, start, arrival, meal };
  };
  const now = cost();
  let best = now;
  for (let at = 6; at <= 12; at += 0.5) {
    const other = cost(at);
    if (other.sum < best.sum - 0.01) best = other;
  }
  if (now.sum - best.sum < 1.5) return null;
  return {
    start: best.start,
    lunch: best.meal?.place ?? null,
    lunchAt: best.meal?.start ?? null,
    daylight: sunset !== null && best.arrival <= sunset && now.arrival > sunset,
    arrival: best.arrival,
  };
}
