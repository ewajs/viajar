/** What a forecast means for someone on the road. */
import { addDays, weekdayOf } from './dates.ts';
import { tripIdeas } from './planner/days.ts';
import { isTour } from './places.ts';
import { daysOf } from './planner/read.ts';
import { placeOf, usedIn, type World } from './planner/world.ts';
import type { DayForecast } from './providers.ts';
import type { DayTrip, Plan, TripQuery } from './trip.ts';

export type Warning = 'storm' | 'wind' | 'snow' | 'fog' | 'heat';

/** Gusts that move a car on an open road, in km/h: every summer day in some of Patagonia. */
export const STRONG_GUSTS = 70;
const HOT = 38;

export function warningsOf(day: DayForecast): Warning[] {
  const out: Warning[] = [];
  if (day.sky === 'storm') out.push('storm');
  if (day.gusts >= STRONG_GUSTS) out.push('wind');
  if (day.sky === 'snow') out.push('snow');
  if (day.sky === 'fog') out.push('fog');
  if (day.high >= HOT) out.push('heat');
  return out;
}

/** Whether a day out would likely be spoiled. */
export const isWet = (day: DayForecast | undefined): boolean =>
  day !== undefined && (day.rainChance >= 60 || day.sky === 'storm' || day.sky === 'snow');
const isDry = (day: DayForecast | undefined): boolean =>
  day !== undefined && day.rainChance <= 40 && !isWet(day);

export interface RainPlan {
  /** A day at the same stop with better weather, to trade with. */
  readonly swap: {
    readonly stop: number;
    readonly a: number;
    readonly b: number;
    readonly date: string;
  } | null;
  /** Places nearby that are fine under rain, best first. */
  readonly indoors: readonly string[];
}

/** Museums, towns, hot springs: rain doesn't take the day away. */
export const mindsRain = (world: World, id: string): boolean => {
  const { appeal, good, plans, tags } = placeOf(world, id);
  if (plans) return !good?.includes('rain');
  return !((appeal.culture ?? 0) >= 3 || tags.includes('spa') || tags.includes('city'));
};

/**
 * What to do about a wet day out; `null` when it isn't one.
 * @param forecast What's expected at a place on a date, if it's known.
 */
export function rainPlan(
  world: World,
  query: TripQuery,
  plan: Plan,
  date: string,
  today: string,
  forecast: (place: string, date: string) => DayForecast | undefined,
): RainPlan | null {
  const days = daysOf(query, plan);
  const day = days.find((d) => d.date === date);
  if (!day?.trip || day.stop === null || !day.sleep) return null;
  const { trip, stop, sleep } = day;
  if (!trip.some((id) => mindsRain(world, id) && isWet(forecast(id, date)))) return null;

  const mine = days.filter((d) => d.stop === stop && d.kind !== 'drive');
  const opens = (ids: DayTrip, on: string) =>
    ids.every((id) => placeOf(world, id).openDays?.includes(weekdayOf(on)) ?? true);
  const a = mine.indexOf(day);
  const b = mine.findIndex(
    (other) =>
      other.date !== date &&
      other.date >= today &&
      trip.every((id) => isDry(forecast(id, other.date))) &&
      opens(trip, other.date) &&
      // Trading two outdoor days would only move the rain from one to the other.
      !(other.trip ?? []).some((id) => mindsRain(world, id)) &&
      opens(other.trip ?? [], date),
  );
  const indoors = tripIdeas(world, query, sleep, usedIn(plan))
    .filter(({ id }) => opens([id], date) && !isTour(placeOf(world, id)) && !mindsRain(world, id))
    .slice(0, 3)
    .map((i) => i.id);
  return {
    swap: b >= 0 ? { stop, a, b, date: mine[b]!.date } : null,
    indoors,
  };
}

/** Trades what two days at a stop are for. */
export function swapDays(plan: Plan, stop: number, a: number, b: number): Plan {
  const old = plan.stops[stop];
  if (!old) return plan;
  const trips = Array.from(
    { length: Math.max(a, b, old.trips.length - 1) + 1 },
    (_, i): DayTrip => old.trips[i === a ? b : i === b ? a : i] ?? [],
  );
  return { ...plan, stops: plan.stops.with(stop, { ...old, trips }) };
}

/** How far ahead there's a forecast, today included. */
export const FORECAST_DAYS = 16;

/** The places of a trip whose weather can be known already, each once. */
export function placesToWatch(query: TripQuery, plan: Plan, today: string): string[] {
  const last = addDays(today, FORECAST_DAYS - 1);
  const ids = new Set<string>();
  const legs = plan.stops.map((s) => s.via).concat([plan.homeVia]);
  for (const day of daysOf(query, plan)) {
    if (day.date < today || day.date > last) continue;
    if (day.leg !== undefined) for (const id of legs[day.leg] ?? []) ids.add(id);
    for (const id of day.trip ?? []) ids.add(id);
    ids.add(day.sleep ?? query.origin);
  }
  return [...ids];
}
