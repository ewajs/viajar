/** The traveller's car and habits: the same for every trip, so they're settings, not answers. */
import { BRANDS } from './stations.ts';

export interface CarModel {
  readonly id: string;
  readonly brand: string;
  readonly model: string;
  /** The engine or trim the figures are for. */
  readonly version: string;
  readonly fuel: 'gasoline' | 'diesel' | 'hybrid';
  /** Litres. */
  readonly tank: number;
  /** Litres every 100 km, measured at `speed` km/h. */
  readonly consumption: number;
  readonly speed: number;
  /** The page with the test. */
  readonly source: string;
}

/**
 * How far a model goes on a full tank, in km, to the ten below. On the road and going fast: town
 * driving flatters a hybrid, 100 km/h flatters everyone, and it leaves something for a loaded car.
 */
export const rangeOf = ({ tank, consumption }: CarModel): number =>
  Math.floor((tank / consumption) * 10) * 10;

export interface Car {
  /** Which of the library's; `null` when it's none of them. */
  readonly model: string | null;
  /** What it runs on. With GNC, only the stations that sell it count. */
  readonly fuel: 'liquid' | 'cng';
  /** How far it goes on a full tank, on the road, in km. */
  readonly range: number;
  /** What's left in the tank when one wants to have filled up already, in km. */
  readonly reserve: number;
  /** The brands one fills up at; none is any of them. */
  readonly brands: readonly string[];
}

/**
 * Litres every 100 km, going by the range one says one's car has: whoever gets less out of a tank
 * also pays more. `null` for a car we don't know the tank of.
 */
export function consumptionOf(car: Car, model: CarModel | undefined): number | null {
  if (!model) return null;
  if (car.fuel === 'cng' || car.range === rangeOf(model)) return model.consumption;
  return Math.round((model.tank / car.range) * 1000) / 10;
}

export interface Habits {
  /** When one sets off, as an hour of the day. */
  readonly departure: number;
  /** Minutes of rest every two hours at the wheel. */
  readonly rest: number;
}

/** The one the app starts with, from the library (cars.test.ts keeps the range in step). */
export const NEW_CAR: Car = {
  model: 'toyota-corolla-hybrid',
  fuel: 'liquid',
  range: 750,
  reserve: 80,
  brands: [],
};
/** What a usual set of cylinders gives. */
export const CNG_RANGE = 200;
export const NEW_HABITS: Habits = { departure: 9, rest: 15 };

type Raw = Record<string, unknown>;
const within = (x: unknown, min: number, max: number, otherwise: number): number =>
  typeof x === 'number' && x >= min && x <= max ? x : otherwise;

export function readCar(raw: unknown): Car {
  if (typeof raw !== 'object' || raw === null) return NEW_CAR;
  const { model, fuel, range, reserve, brands } = raw as Raw;
  return {
    model: typeof model === 'string' ? model.slice(0, 80) : null,
    fuel: fuel === 'cng' ? 'cng' : 'liquid',
    range: within(range, 80, 1500, NEW_CAR.range),
    reserve: within(reserve, 0, 300, NEW_CAR.reserve),
    brands: BRANDS.filter((b) => Array.isArray(brands) && brands.includes(b)),
  };
}
export function readHabits(raw: unknown): Habits {
  const { departure, rest } = (raw ?? {}) as Raw;
  return {
    departure: within(departure, 4, 14, NEW_HABITS.departure),
    rest: within(rest, 0, 60, NEW_HABITS.rest),
  };
}

/** Hours a drive takes with its rests. */
export const withRests = (hours: number, { rest }: Habits): number =>
  hours + (hours / 2) * (rest / 60);
