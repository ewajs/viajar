/**
 * Brings the model's climate closer to what weather stations measure (ADR 0045).
 *
 * Open-Meteo's history comes from a 9 km model that rains too often: a third more days than measured on the
 * plains, twice as many in the north-west, three times in Ushuaia. Near a station the stations around say
 * by how much, month by month. Far from any, or much higher, that isn't known: there we don't give a
 * number of days, only whether the month is one of the wettest or driest of the place.
 */
import type { RainHint } from '../../src/core/providers.ts';
import type { ClimateEntry } from '../../src/core/weather.ts';

/** What a station measured on average from 1991 to 2020; twelve values each, January first. */
export interface Station {
  readonly name: string;
  readonly pos: readonly [number, number];
  /** Metres above the sea. */
  readonly height: number;
  readonly high?: readonly number[];
  readonly low?: readonly number[];
  readonly wetDays?: readonly number[];
}

/** An entry as the climate script keeps it: with its height, once it has been asked. */
export type RawClimate = ClimateEntry & { readonly height?: number };
export type Corrected = Omit<ClimateEntry, 'wetDays'> & {
  readonly wetDays: readonly (number | RainHint | null)[];
};

type Column = 'high' | 'low' | 'wetDays';

/** A place this close to a station, in km and metres, tells what the model says at the station. */
const SAME_SPOT = { km: 20, metres: 150 };
/**
 * The farthest a station can be to trust the correction, in km, ten metres of height counting as one.
 * Leaving each station out in turn, the rest predict its wet days within half a day a month up to here.
 */
const REACH = 100;
/** How much more, or less, than the average month to say so. */
const WETTER = 1.4;
const DRIER = 0.6;

function kmBetween(a: readonly [number, number], b: readonly [number, number]): number {
  const x = (b[1] - a[1]) * Math.cos((a[0] * Math.PI) / 180);
  return Math.hypot(b[0] - a[0], x) * 111.2;
}
const round1 = (x: number) => Math.round(x * 10) / 10;

interface Pair {
  readonly pos: readonly [number, number];
  readonly height: number;
  readonly measured: readonly number[];
  readonly model: readonly number[];
}

/** Each station that measured `column`, with what the model says at a place next to it. */
function pairsOf(
  stations: readonly Station[],
  climates: readonly RawClimate[],
  column: Column,
): Pair[] {
  return stations.flatMap(({ pos, height, [column]: measured }) => {
    if (!measured) return [];
    const [near] = climates
      .filter((c) => c.height !== undefined && Math.abs(c.height - height) <= SAME_SPOT.metres)
      .map((c) => ({ c, km: kmBetween(pos, c.pos) }))
      .filter(({ km }) => km <= SAME_SPOT.km)
      .sort((a, b) => a.km - b.km);
    return near ? [{ pos, height, measured, model: near.c[column] }] : [];
  });
}

/** What the stations around measured and what the model gives there, that month and half its neighbours. */
function around(place: RawClimate, pairs: readonly Pair[], month: number) {
  let measured = 0;
  let model = 0;
  let weights = 0;
  let nearest = Infinity;
  for (const pair of pairs) {
    const far = kmBetween(place.pos, pair.pos) + Math.abs(place.height! - pair.height) / 10;
    nearest = Math.min(nearest, far);
    for (const [m, share] of [
      [month + 11, 0.5],
      [month, 1],
      [month + 1, 0.5],
    ] as const) {
      const weight = share / (far + 30) ** 2;
      measured += weight * pair.measured[m % 12]!;
      model += weight * pair.model[m % 12]!;
      weights += weight;
    }
  }
  return { measured, model, weights, nearest };
}

export function correctClimate(
  climates: Readonly<Record<string, RawClimate>>,
  stations: readonly Station[],
): Record<string, Corrected> {
  const all = Object.values(climates);
  const pairs = {
    high: pairsOf(stations, all, 'high'),
    low: pairsOf(stations, all, 'low'),
    wetDays: pairsOf(stations, all, 'wetDays'),
  };
  const fix = (place: RawClimate): Corrected => {
    const { pos } = place;
    const known = (column: Column, month: number) => {
      const near = place.height === undefined ? null : around(place, pairs[column], month);
      return near && near.nearest <= REACH ? near : null;
    };
    const degrees = (column: 'high' | 'low') =>
      place[column].map((value, month) => {
        const near = known(column, month);
        return near ? round1(value + (near.measured - near.model) / near.weights) : value;
      });
    const average = place.wetDays.reduce((sum, d) => sum + d, 0) / 12;
    const wetDays = place.wetDays.map((days, month) => {
      const near = known('wetDays', month);
      if (near) return round1(near.model ? (days * near.measured) / near.model : days);
      return days >= average * WETTER ? 'more' : days <= average * DRIER ? 'less' : null;
    });
    return { pos, high: degrees('high'), low: degrees('low'), wetDays };
  };
  return Object.fromEntries(Object.entries(climates).map(([id, place]) => [id, fix(place)]));
}
