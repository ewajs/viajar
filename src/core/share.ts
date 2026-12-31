/**
 * A trip as text for a link's hash (`#viaje=…`): it never reaches a server. The edge
 * compresses it (src/data/link.ts); here is what travels and how it's checked on arrival,
 * since a link can come from anyone.
 */
import { isDate, nightsBetween } from './dates.ts';
import { readBudget, readNotes } from './notebook.ts';
import { REGIONS, type Region } from './places.ts';
import { usedIn } from './planner/world.ts';
import {
  INTERESTS,
  type DayTrip,
  type OwnPlan,
  type Plan,
  type Stop,
  type TripContent,
  type TripQuery,
  type Weight,
} from './trip.ts';

const VERSION = 1;

/** Notes and money only travel when whoever shares says so. */
export type SharedTrip = TripContent;

export const packTrip = ({ name, query, plan, loved, maybe, notes, budget }: SharedTrip): string =>
  JSON.stringify({
    v: VERSION,
    name,
    query,
    plan,
    loved,
    maybe: maybe?.length ? maybe : undefined,
    notes,
    budget,
  });

type Raw = Record<string, unknown>;
const isObject = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const isInt = (x: unknown, min: number, max: number): x is number =>
  Number.isInteger(x) && (x as number) >= min && (x as number) <= max;
const isId = (x: unknown): x is string => typeof x === 'string' && /^[a-z0-9-]{1,60}$/.test(x);
const isIds = (x: unknown, most = 60): x is string[] =>
  Array.isArray(x) && x.length <= most && x.every(isId);
/** The most places one can mark. */
const WISHES = 1000;
const oneOf = <T extends string>(x: unknown, options: readonly T[]): x is T =>
  options.includes(x as T);

/** A query made of known fields only; `null` when anything is off. */
export function readQuery(raw: unknown): TripQuery | null {
  if (!isObject(raw)) return null;
  const {
    origin,
    start,
    end,
    regions,
    maxHours,
    maxKm,
    tripHours,
    bases,
    gravel,
    pace,
    interests,
  } = raw;
  if (!isId(origin) || !isDate(start) || !isDate(end)) return null;
  if (nightsBetween(start, end) < 1 || nightsBetween(start, end) > 120) return null;
  if (!Array.isArray(regions) || !regions.every((r) => typeof r === 'string' && r in REGIONS))
    return null;
  if (typeof maxHours !== 'number' || !(maxHours >= 1 && maxHours <= 24)) return null;
  if (maxKm !== null && !isInt(maxKm, 50, 3000)) return null;
  if (bases !== null && !isInt(bases, 1, 12)) return null;
  if (!oneOf(gravel, ['avoid', 'some', 'any'])) return null;
  if (!oneOf(pace, ['calm', 'balanced', 'full'])) return null;
  if (!isObject(interests)) return null;
  const weights = INTERESTS.flatMap((i) =>
    isInt(interests[i], 1, 3) ? [[i, interests[i] as Weight] as const] : [],
  );
  return {
    origin,
    start,
    end,
    regions: regions as Region[],
    maxHours,
    maxKm: maxKm as number | null,
    // Trips saved before it could be chosen went about this far.
    tripHours:
      typeof tripHours === 'number' && tripHours >= 0.5 && tripHours <= 6 ? tripHours : 2.5,
    bases: bases as number | null,
    gravel,
    pace,
    interests: Object.fromEntries(weights),
  };
}

/** The days at a stop. Until version 0.8 each day was one place, not a list. */
function readDays(raw: unknown): DayTrip[] | null {
  if (!Array.isArray(raw) || raw.length > 60) return null;
  const days = raw.map((day: unknown) => (isId(day) ? [day] : day));
  return days.every((day) => isIds(day)) ? days : null;
}

const isHour = (x: unknown): x is number => typeof x === 'number' && x >= 0 && x < 30;
const isDayKey = (x: unknown): x is string =>
  typeof x === 'string' && /^[a-z0-9-]{1,60}:\d{1,2}$/.test(x);

/** Hours by place or by day; `null` when there are none. */
function readHours(raw: unknown): Record<string, number> | null {
  if (!isObject(raw)) return null;
  const good = Object.entries(raw)
    .slice(0, 100)
    .filter((e): e is [string, number] => isHour(e[1]) && (isId(e[0]) || isDayKey(e[0])));
  return good.length ? Object.fromEntries(good) : null;
}
function readOwn(raw: unknown): OwnPlan[] {
  return (Array.isArray(raw) ? (raw as unknown[]) : []).slice(0, 100).flatMap((o): OwnPlan[] => {
    if (!isObject(o) || !isDayKey(o.day) || !isHour(o.at) || typeof o.text !== 'string') return [];
    const hours = isHour(o.hours) && o.hours > 0 ? o.hours : 1;
    return [{ day: o.day, at: o.at, hours, text: o.text.slice(0, 200) }];
  });
}

export function readPlan(raw: unknown): Plan | null {
  if (!isObject(raw) || !Array.isArray(raw.stops) || raw.stops.length > 60) return null;
  if (!isIds(raw.homeVia)) return null;
  const stops: Stop[] = [];
  for (const stop of raw.stops as unknown[]) {
    if (!isObject(stop) || !isId(stop.id) || !isInt(stop.nights, 1, 60)) return null;
    const trips = readDays(stop.trips);
    if (!trips || !isIds(stop.via)) return null;
    const { id, nights, via } = stop;
    stops.push({
      id,
      nights,
      trips,
      via,
      ...(isIds(stop.arrival) && stop.arrival.length && { arrival: stop.arrival }),
      ...(stop.overnight === true && { overnight: true }),
    });
  }
  const [hours, starts, own] = [readHours(raw.hours), readHours(raw.starts), readOwn(raw.own)];
  return {
    stops,
    homeVia: raw.homeVia,
    ...(hours && { hours }),
    ...(starts && { starts }),
    ...(own.length && { own }),
  };
}

export const readName = (raw: unknown): string =>
  typeof raw === 'string' ? raw.trim().slice(0, 80) : '';

/** What a link carried; `null` when it isn't a trip we can read. */
export function unpackTrip(text: string): SharedTrip | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  return isObject(raw) && raw.v === VERSION ? readTrip(raw) : null;
}

/** A trip made of known fields only; `null` when what matters can't be read. */
export function readTrip(raw: unknown): SharedTrip | null {
  if (!isObject(raw)) return null;
  const query = readQuery(raw.query);
  const plan = readPlan(raw.plan);
  if (!query || !plan || !isIds(raw.loved, WISHES)) return null;
  return {
    name: readName(raw.name),
    query,
    plan,
    loved: raw.loved,
    ...(isIds(raw.maybe, WISHES) && { maybe: raw.maybe }),
    ...(raw.notes !== undefined && { notes: readNotes(raw.notes) }),
    ...(raw.budget !== undefined && { budget: readBudget(raw.budget) }),
  };
}

/** Whether this version of the catalogue has every place in it. */
export const allKnown = (trip: SharedTrip, known: (id: string) => boolean): boolean =>
  known(trip.query.origin) &&
  [...trip.loved, ...(trip.maybe ?? []), ...usedIn(trip.plan)].every(known);

/** Leaves out the places this version of the catalogue doesn't have. */
export function keepKnown<T extends SharedTrip>(trip: T, known: (id: string) => boolean): T {
  return {
    ...trip,
    loved: trip.loved.filter(known),
    ...(trip.maybe && { maybe: trip.maybe.filter(known) }),
    plan: {
      ...trip.plan,
      homeVia: trip.plan.homeVia.filter(known),
      stops: trip.plan.stops
        .filter((s) => known(s.id))
        .map((s) => ({
          ...s,
          trips: s.trips.map((day) => day.filter(known)),
          ...(s.arrival && { arrival: s.arrival.filter(known) }),
          via: s.via.filter(known),
        })),
    },
  };
}
