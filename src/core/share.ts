/**
 * A trip as text for a link's hash (`#viaje=…`): it never reaches a server. The edge
 * compresses it (src/data/link.ts); here is what travels and how it's checked on arrival,
 * since a link can come from anyone.
 */
import { isDate, nightsBetween } from './dates.ts';
import { readBudget, readNotes } from './notebook.ts';
import { REGIONS, type Region } from './places.ts';
import {
  INTERESTS,
  type DayTrip,
  type Plan,
  type Stop,
  type Trip,
  type TripQuery,
  type Weight,
} from './trip.ts';

const VERSION = 1;

/** Notes and money only travel when whoever shares says so. */
export type SharedTrip = Pick<Trip, 'name' | 'query' | 'plan' | 'loved'> &
  Partial<Pick<Trip, 'notes' | 'budget'>>;

export const packTrip = ({ name, query, plan, loved, notes, budget }: SharedTrip): string =>
  JSON.stringify({ v: VERSION, name, query, plan, loved, notes, budget });

type Raw = Record<string, unknown>;
const isObject = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const isInt = (x: unknown, min: number, max: number): x is number =>
  Number.isInteger(x) && (x as number) >= min && (x as number) <= max;
const isId = (x: unknown): x is string => typeof x === 'string' && /^[a-z0-9-]{1,60}$/.test(x);
const isIds = (x: unknown): x is string[] => Array.isArray(x) && x.length <= 60 && x.every(isId);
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
  return days.every(isIds) ? days : null;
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
    stops.push({ id, nights, trips, via, ...(stop.overnight === true && { overnight: true }) });
  }
  return { stops, homeVia: raw.homeVia };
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
  if (!isObject(raw) || raw.v !== VERSION) return null;
  const query = readQuery(raw.query);
  const plan = readPlan(raw.plan);
  if (!query || !plan || !isIds(raw.loved)) return null;
  return {
    name: readName(raw.name),
    query,
    plan,
    loved: raw.loved,
    ...(raw.notes !== undefined && { notes: readNotes(raw.notes) }),
    ...(raw.budget !== undefined && { budget: readBudget(raw.budget) }),
  };
}

/** Leaves out the places this version of the catalogue doesn't have. */
export function keepKnown<T extends SharedTrip>(trip: T, known: (id: string) => boolean): T {
  return {
    ...trip,
    loved: trip.loved.filter(known),
    plan: {
      homeVia: trip.plan.homeVia.filter(known),
      stops: trip.plan.stops
        .filter((s) => known(s.id))
        .map((s) => ({
          ...s,
          trips: s.trips.map((day) => day.filter(known)),
          via: s.via.filter(known),
        })),
    },
  };
}
