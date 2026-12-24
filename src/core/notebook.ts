/**
 * What the traveller writes down about a trip: bookings, notes and money. Kept by place, not by
 * stop, so changing the plan's order or nights never loses any of it.
 */
import { legsOf, totalsOf } from './planner/read.ts';
import type { World } from './planner/world.ts';
import type { Plan, TripQuery } from './trip.ts';

/** About one place of the trip. Everything is optional, and only what's filled in is kept. */
export interface PlaceNote {
  /** Where one sleeps: "Posada Los Álamos". */
  readonly stay?: string;
  readonly booked?: boolean;
  /** The booking's code or name. */
  readonly ref?: string;
  /** A phone, an address or a link. */
  readonly contact?: string;
  readonly text?: string;
  /** The whole stay, or the visit's tickets, for everyone; in pesos. */
  readonly cost?: number;
}
export type Notes = Readonly<Record<string, PlaceNote>>;

export interface Extra {
  readonly label: string;
  readonly amount: number;
}

/** What the trip costs besides places. Prices are the traveller's: we don't know today's. */
export interface Budget {
  readonly people: number;
  /** Litres every 100 km. */
  readonly consumption: number;
  /** Pesos a litre. */
  readonly fuelPrice?: number;
  readonly tolls?: number;
  /** Food and the rest, a day, for everyone. */
  readonly perDay?: number;
  readonly extras: readonly Extra[];
  /** The day a price was last changed, `YYYY-MM-DD`: they go stale fast. */
  readonly updated?: string;
}

export const NEW_BUDGET: Budget = { people: 2, consumption: 8, extras: [] };

type Raw = Record<string, unknown>;
const isObject = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const text = (x: unknown, most: number) => (typeof x === 'string' ? x.slice(0, most) : '');
const amount = (x: unknown): number | undefined =>
  typeof x === 'number' && x > 0 && x < 1e12 ? x : undefined;

/** A note with only what's worth keeping; `null` when nothing is. */
export function cleanNote(raw: unknown): PlaceNote | null {
  if (!isObject(raw)) return null;
  const [stay, ref, contact] = [text(raw.stay, 200), text(raw.ref, 200), text(raw.contact, 500)];
  const words = text(raw.text, 4000);
  const cost = amount(raw.cost);
  const note: PlaceNote = {
    ...(stay && { stay }),
    ...(raw.booked === true && { booked: true }),
    ...(ref && { ref }),
    ...(contact && { contact }),
    ...(words && { text: words }),
    ...(cost !== undefined && { cost }),
  };
  return Object.keys(note).length ? note : null;
}

export function readNotes(raw: unknown): Notes {
  if (!isObject(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw)
      .slice(0, 200)
      .flatMap(([id, value]) => {
        const note = /^[a-z0-9-]{1,60}$/.test(id) ? cleanNote(value) : null;
        return note ? [[id, note] as const] : [];
      }),
  );
}

export function readBudget(raw: unknown): Budget {
  if (!isObject(raw)) return NEW_BUDGET;
  const within = (x: unknown, min: number, max: number, otherwise: number) =>
    typeof x === 'number' && x >= min && x <= max ? x : otherwise;
  const [fuelPrice, tolls, perDay] = [raw.fuelPrice, raw.tolls, raw.perDay].map(amount);
  const extras = (Array.isArray(raw.extras) ? raw.extras : []).slice(0, 100).flatMap((x) => {
    if (!isObject(x)) return [];
    return [{ label: text(x.label, 100), amount: amount(x.amount) ?? 0 }];
  });
  const updated = text(raw.updated, 10);
  return {
    people: Math.round(within(raw.people, 1, 20, NEW_BUDGET.people)),
    consumption: within(raw.consumption, 1, 50, NEW_BUDGET.consumption),
    ...(fuelPrice !== undefined && { fuelPrice }),
    ...(tolls !== undefined && { tolls }),
    ...(perDay !== undefined && { perDay }),
    extras,
    ...(/^\d{4}-\d{2}-\d{2}$/.test(updated) && { updated }),
  };
}

/** Whether there's anything written that one may not want to share. */
export const hasNotebook = (notes: Notes, budget: Budget): boolean =>
  Object.keys(notes).length > 0 ||
  budget.extras.length > 0 ||
  [budget.fuelPrice, budget.tolls, budget.perDay].some((x) => x !== undefined);

/** The places one sleeps in, once each, and the ones visited, in the trip's order. */
export function placesOf(plan: Plan): { stays: readonly string[]; visits: readonly string[] } {
  const stays = new Set(plan.stops.map((s) => s.id));
  const visits = new Set([
    ...plan.stops.flatMap((s) => [...s.via, ...s.trips.flat()]),
    ...plan.homeVia,
  ]);
  return { stays: [...stays], visits: [...visits].filter((id) => !stays.has(id)) };
}

export interface Costs {
  readonly km: number;
  readonly litres: number;
  readonly fuel: number;
  readonly stays: number;
  readonly visits: number;
  readonly tolls: number;
  readonly daily: number;
  readonly days: number;
  readonly extras: number;
  readonly total: number;
  readonly perPerson: number;
  /** Stays without a price yet. */
  readonly staysMissing: number;
  /** The total is short of the fuel: nobody has said what a litre costs. */
  readonly fuelMissing: boolean;
}

export function costsOf(
  world: World,
  query: TripQuery,
  plan: Plan,
  notes: Notes,
  budget: Budget,
): Costs {
  const totals = totalsOf(world, query, plan);
  const km = totals.km + totals.tripKm;
  const litres = (km * budget.consumption) / 100;
  const places = placesOf(plan);
  const sum = (ids: readonly string[]) => ids.reduce((all, id) => all + (notes[id]?.cost ?? 0), 0);
  // One day more than nights; none without drives.
  const days = legsOf(world, query, plan).length ? totals.nights + 1 : 0;
  const parts = {
    fuel: litres * (budget.fuelPrice ?? 0),
    stays: sum(places.stays),
    visits: sum(places.visits),
    tolls: budget.tolls ?? 0,
    daily: days * (budget.perDay ?? 0),
    extras: budget.extras.reduce((all, x) => all + x.amount, 0),
  };
  const total = Object.values(parts).reduce((all, x) => all + x, 0);
  return {
    ...parts,
    km,
    litres,
    days,
    total,
    perPerson: total / budget.people,
    staysMissing: places.stays.filter((id) => notes[id]?.cost === undefined).length,
    fuelMissing: budget.fuelPrice === undefined && km > 0,
  };
}
