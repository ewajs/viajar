/** Reading a plan: its drives, its days, its totals and what's wrong with it. */
import { addDays, monthOf, nightsBetween, weekdayOf } from '../dates.ts';
import type { Route } from '../providers.ts';
import type { Plan, Stop, TripQuery } from '../trip.ts';
import { drive, openInMonth, placeOf, tooLong, tooRough, tripMonth, type World } from './world.ts';

export interface Leg extends Route {
  readonly from: string;
  readonly to: string;
  /** Places visited on the way. */
  readonly via: readonly string[];
  /** The stop it arrives at; `null` for the way home. */
  readonly stop: number | null;
  readonly over: boolean;
  /** No way by road: the numbers are zeros. */
  readonly noRoad: boolean;
}

/** The trip's drives, the way home included. */
export function legsOf(world: World, query: TripQuery, plan: Plan): Leg[] {
  if (!plan.stops.length) return [];
  const ends = [
    ...plan.stops.map((s, i) => ({ to: s.id, via: s.via, stop: i as number | null })),
    { to: query.origin, via: plan.homeVia, stop: null },
  ];
  let from = query.origin;
  return ends.map(({ to, via, stop }) => {
    const route = drive(world, query, [from, ...via, to]);
    const leg: Leg = {
      ...(route ?? { hours: 0, km: 0, unpavedKm: 0 }),
      from,
      to,
      via,
      stop,
      over: route ? tooLong(route, query) : false,
      noRoad: !route,
    };
    from = to;
    return leg;
  });
}

/** A day trip there and back, or a tour from its base. */
export interface Outing {
  /** At the wheel. */
  readonly driveHours: number;
  readonly km: number;
  readonly unpavedKm: number;
  /** All of it, the visit or the tour included. */
  readonly totalHours: number;
}

/** What a day trip takes; `null` when there's no road. */
export function outingOf(world: World, query: TripQuery, base: string, id: string): Outing | null {
  const place = placeOf(world, id);
  const there = drive(world, query, [base, id]);
  if (!there) return null;
  const driveHours = there.hours * 2;
  return {
    driveHours,
    km: there.km * 2,
    unpavedKm: there.unpavedKm * 2,
    totalHours: driveHours + (place.tour?.hours ?? place.hours ?? 4),
  };
}

export interface Day {
  readonly date: string;
  readonly kind: 'drive' | 'trip' | 'free';
  /** For `drive`: which of {@link legsOf}. */
  readonly leg?: number;
  /** For `trip`: where to. */
  readonly trip?: string;
  /** Where the night is spent; `null` on the way home. */
  readonly sleep: string | null;
  /** The stop the day belongs to; `null` on the way home. */
  readonly stop: number | null;
}

/** Days at a stop without a drive to it. */
export const fullDays = (stop: Stop): number => Math.max(0, stop.nights - 1);

/** The places a stop's day trips fall on, one per full day; `null` for a free day. */
function tripsByDay(world: World, stop: Stop, firstFullDay: string): (string | null)[] {
  const slots: (string | null)[] = Array.from({ length: fullDays(stop) }, () => null);
  const flexible: string[] = [];
  // Places that don't open every day choose first.
  for (const id of stop.trips) {
    const open = placeOf(world, id).openDays;
    const slot = open
      ? slots.findIndex((s, i) => s === null && open.includes(weekdayOf(addDays(firstFullDay, i))))
      : -1;
    if (slot >= 0) slots[slot] = id;
    else flexible.push(id);
  }
  for (const id of flexible) {
    const slot = slots.indexOf(null);
    if (slot >= 0) slots[slot] = id;
  }
  return slots;
}

/** The trip day by day. */
export function daysOf(world: World, query: TripQuery, plan: Plan): Day[] {
  if (!plan.stops.length) return [];
  const days: Day[] = [];
  let date = query.start;
  plan.stops.forEach((stop, i) => {
    days.push({ date, kind: 'drive', leg: i, sleep: stop.id, stop: i });
    date = addDays(date, 1);
    for (const trip of tripsByDay(world, stop, date)) {
      days.push(
        trip
          ? { date, kind: 'trip', trip, sleep: stop.id, stop: i }
          : { date, kind: 'free', sleep: stop.id, stop: i },
      );
      date = addDays(date, 1);
    }
  });
  days.push({ date, kind: 'drive', leg: plan.stops.length, sleep: null, stop: null });
  return days;
}

export interface Totals {
  /** Drives between stops. */
  readonly hours: number;
  readonly km: number;
  /** Day trips, on top. */
  readonly tripHours: number;
  readonly tripKm: number;
  readonly unpavedKm: number;
  readonly longestHours: number;
  /** Nights planned, and nights the dates give. */
  readonly nights: number;
  readonly available: number;
  /** Stops that aren't only a bed on the way. */
  readonly bases: number;
  /** Average crowds at the bases, 1 to 5. */
  readonly crowd: number;
}

export function totalsOf(world: World, query: TripQuery, plan: Plan): Totals {
  const legs = legsOf(world, query, plan);
  const outings = plan.stops.flatMap((s) =>
    s.trips.map((id) => outingOf(world, query, s.id, id)).filter((o) => o !== null),
  );
  const sum = <T>(list: readonly T[], of: (item: T) => number) =>
    list.reduce((total, item) => total + of(item), 0);
  const month = tripMonth(query);
  const bases = plan.stops.filter((s) => !s.overnight);
  return {
    hours: sum(legs, (l) => l.hours),
    km: sum(legs, (l) => l.km),
    tripHours: sum(outings, (o) => o.driveHours),
    tripKm: sum(outings, (o) => o.km),
    unpavedKm: sum(legs, (l) => l.unpavedKm) + sum(outings, (o) => o.unpavedKm),
    longestHours: Math.max(0, ...legs.map((l) => l.hours)),
    nights: sum(plan.stops, (s) => s.nights),
    available: nightsBetween(query.start, query.end),
    bases: bases.length,
    crowd: bases.length ? sum(bases, (s) => placeOf(world, s.id).crowd[month]!) / bases.length : 0,
  };
}

/** Something to fix (`bad`), to think about (`warn`) or to know (`info`). */
export type Issue = { readonly level: 'bad' | 'warn' | 'info' } & (
  | { readonly kind: 'too-long' | 'gravel' | 'no-road' | 'long-day'; readonly leg: Leg }
  | { readonly kind: 'nights-over' | 'nights-under'; readonly nights: number }
  | { readonly kind: 'too-many-trips'; readonly stop: number; readonly extra: number }
  | { readonly kind: 'closed-day'; readonly place: string; readonly date: string }
  | { readonly kind: 'closed-month'; readonly place: string }
  | { readonly kind: 'trip-gravel'; readonly place: string; readonly km: number }
  | { readonly kind: 'book-ahead'; readonly places: readonly string[] }
);

/** A drive plus its visits longer than this doesn't fit in a day with light, in hours. */
const LONG_DAY = 12;

export function issuesOf(world: World, query: TripQuery, plan: Plan): Issue[] {
  const issues: Issue[] = [];
  const totals = totalsOf(world, query, plan);
  for (const leg of legsOf(world, query, plan)) {
    if (leg.noRoad) issues.push({ level: 'bad', kind: 'no-road', leg });
    else if (leg.over) issues.push({ level: 'bad', kind: 'too-long', leg });
    else {
      const visits = leg.via.reduce((h, id) => h + (placeOf(world, id).hours ?? 2), 0);
      if (visits && leg.hours + visits > LONG_DAY)
        issues.push({ level: 'warn', kind: 'long-day', leg });
    }
    if (tooRough(leg, query)) issues.push({ level: 'bad', kind: 'gravel', leg });
  }
  if (plan.stops.length) {
    const nights = totals.nights - totals.available;
    if (nights > 0) issues.push({ level: 'bad', kind: 'nights-over', nights });
    if (nights < 0) issues.push({ level: 'warn', kind: 'nights-under', nights: -nights });
  }
  plan.stops.forEach((stop, i) => {
    const extra = stop.trips.length - fullDays(stop);
    if (extra > 0) issues.push({ level: 'warn', kind: 'too-many-trips', stop: i, extra });
    for (const id of stop.trips) {
      const outing = outingOf(world, query, stop.id, id);
      if (outing && tooRough({ ...outing, hours: 0, unpavedKm: outing.unpavedKm / 2 }, query))
        issues.push({ level: 'warn', kind: 'trip-gravel', place: id, km: outing.unpavedKm / 2 });
    }
  });
  for (const day of daysOf(world, query, plan)) {
    if (!day.trip) continue;
    const place = placeOf(world, day.trip);
    if (!openInMonth(place, monthOf(day.date)))
      issues.push({ level: 'warn', kind: 'closed-month', place: place.id });
    else if (place.openDays && !place.openDays.includes(weekdayOf(day.date)))
      issues.push({ level: 'warn', kind: 'closed-day', place: place.id, date: day.date });
  }
  const month = tripMonth(query);
  const full = plan.stops.filter((s) => {
    const place = placeOf(world, s.id);
    const published = place.occupancy?.month === month + 1 ? place.occupancy.percent : 0;
    return published >= 80 || place.crowd[month]! >= 5;
  });
  if (full.length)
    issues.push({ level: 'info', kind: 'book-ahead', places: full.map((s) => s.id) });
  return issues;
}
