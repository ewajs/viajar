/**
 * Where to fill up. The whole trip is one road, day trips included: starting with a full tank, one
 * goes on to the last station that's still within reach before the reserve, fills up, and repeats.
 * That's the fewest stops there can be.
 */
import type { Car } from '../car.ts';
import { kmBetween, measureLine } from '../nearby.ts';
import type { LatLng } from '../providers.ts';
import type { Station } from '../stations.ts';
import type { Plan, TripQuery } from '../trip.ts';
import { daysOf, legsOf } from './read.ts';
import { drive, nodesOf, type World } from './world.ts';

/** A station this close to the road counts, in km: a town the road goes round is worth it. */
const ASIDE = 5;
/** Stations closer together than this are one stop. */
const TOGETHER = 6;
/** A stretch without fuel worth knowing about whatever the car, in km. */
export const LONG_GAP_KM = 120;

export interface FuelStop {
  /** From the start of the drive. */
  readonly km: number;
  readonly station: Station;
  /** A town we know close to it. */
  readonly near: string | null;
  /** Not one of the traveller's brands: none of theirs is within reach. */
  readonly other?: boolean;
}
export interface FuelGap {
  readonly fromKm: number;
  readonly km: number;
  readonly near: string | null;
}
export interface DriveFuel {
  /** Where to fill up on this drive. */
  readonly stops: readonly FuelStop[];
  /** Stretches the car can't make even with a full tank. */
  readonly short: readonly FuelGap[];
  /** Long stretches without fuel that it can. */
  readonly gaps: readonly FuelGap[];
}

/** A day's drive: the road to a stop, or a day trip there and back. */
interface Stretch {
  readonly date: string;
  readonly ids: readonly string[];
}

function stretchesOf(world: World, query: TripQuery, plan: Plan): Stretch[] {
  const legs = legsOf(world, query, plan);
  return daysOf(query, plan).flatMap(({ date, leg, trip, sleep }) => {
    if (leg !== undefined) {
      const { from, via, to } = legs[leg]!;
      return [{ date, ids: [from, ...via, to] }];
    }
    return trip && sleep ? [{ date, ids: [sleep, ...trip, sleep] }] : [];
  });
}

/** Stations along a road, one per place, in km from its start. */
function stationsOn(line: readonly LatLng[], km: number, stations: readonly Station[]) {
  const road = measureLine(line);
  // The line is simplified and a bit short: stretched to the road's real length.
  const stretch = road.length ? km / road.length : 1;
  const all = stations
    .flatMap((station) => {
      const on = road.find(station.pos, ASIDE);
      return on ? [{ km: on.along * stretch, station }] : [];
    })
    .sort((x, y) => x.km - y.km);
  // The first and the last of each group: gaps are told from the edge of a town.
  return all.filter((_, i) => {
    const [before, after] = [all[i - 1], all[i + 1]];
    return !(before && after && after.km - before.km < TOGETHER);
  });
}

/**
 * What to do about fuel on each day with a drive.
 * @param stations Every station; the car's fuel decides which count.
 * @returns By date, `YYYY-MM-DD`.
 */
export function fuelPlan(
  world: World,
  query: TripQuery,
  plan: Plan,
  stations: readonly Station[],
  car: Car,
): ReadonlyMap<string, DriveFuel> {
  const towns = [...world.places.values()].filter((p) => p.role !== 'visit');
  const nearTo = (pos: LatLng) => {
    let [best, least]: [string | null, number] = [null, 15];
    for (const town of towns) {
      const km = kmBetween(pos, town.pos);
      if (km < least) [best, least] = [town.id, km];
    }
    return best;
  };
  const usable = stations.filter((s) => car.fuel === 'liquid' || s.cng);
  const mine = car.brands.length ? usable.filter((s) => car.brands.includes(s.brand)) : usable;

  // One long road, each drive starting where the one before ended.
  let start = 0;
  const drives = stretchesOf(world, query, plan).map(({ date, ids }) => {
    const nodes = nodesOf(world, query, ids);
    const km = drive(world, query, nodes)?.km ?? 0;
    const line = nodes
      .slice(1)
      .flatMap((id, i) => (id === nodes[i] ? [] : world.table.line(nodes[i]!, id, query.gravel)));
    const from = start;
    start += km;
    const on = (list: readonly Station[]) => (km ? stationsOn(line, km, list) : []);
    const marks = on(usable);
    return { date, from, km, marks, chosen: mine === usable ? marks : on(mine) };
  });
  const all = (which: 'marks' | 'chosen') =>
    drives.flatMap((d) => d[which].map((m) => ({ ...m, at: d.from + m.km })));
  const marks = all('marks');
  const chosen = all('chosen');
  const end = start;

  const full = Math.max(20, car.range - car.reserve);
  const fills: { at: number; station: Station; other: boolean }[] = [];
  const short: { at: number; km: number }[] = [];
  let at = 0;
  while (at + full < end) {
    const reach = at + full;
    const last = (list: typeof marks) => list.findLast((m) => m.at <= reach && m.at > at + 1);
    // One's own brands first; any other rather than running dry.
    const own = last(chosen);
    const next = own ?? last(marks);
    if (next) {
      fills.push({ at: next.at, station: next.station, other: !own });
      at = next.at;
      continue;
    }
    // Nothing within reach: say so, and carry on from the next one there is.
    const beyond = marks.find((m) => m.at > reach);
    const until = beyond?.at ?? end;
    short.push({ at, km: until - at });
    at = until;
  }

  return new Map(
    drives.map((d): [string, DriveFuel] => {
      const inside = <T extends { at: number }>(list: readonly T[]) =>
        list.filter((x) => x.at >= d.from && x.at < d.from + d.km);
      const near = (at: number) => {
        const mark = marks.findLast((m) => m.at <= at + 0.5);
        return mark ? nearTo(mark.station.pos) : null;
      };
      const gapAt = (x: { at: number; km: number }): FuelGap => ({
        fromKm: x.at - d.from,
        km: x.km,
        near: near(x.at),
      });
      // From one station to the next, the ends of the drive counting as one.
      const edges = [d.from, ...d.marks.map((m) => d.from + m.km), d.from + d.km];
      const long = edges.slice(1).flatMap((to, i) => {
        const from = edges[i]!;
        return to - from >= LONG_GAP_KM ? [{ at: from, km: to - from }] : [];
      });
      const cant = inside(short);
      return [
        d.date,
        {
          stops: inside(fills).map(({ at, station, other }) => ({
            km: at - d.from,
            station,
            near: nearTo(station.pos),
            ...(other && { other }),
          })),
          short: cant.map(gapAt),
          gaps: long.filter((x) => !cant.some((s) => Math.abs(s.at - x.at) < 1)).map(gapAt),
        },
      ];
    }),
  );
}
