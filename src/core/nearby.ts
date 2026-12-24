/**
 * What's near the car: how far along the drive it is, and the next fuel, towns and sights. All
 * from what the app carries, so it works without signal and nobody is told where the phone is.
 */
import { legsOf, daysOf, type Leg } from './planner/read.ts';
import { placeOf, type World } from './planner/world.ts';
import type { LatLng } from './providers.ts';
import type { Plan, TripQuery } from './trip.ts';

/** Within this of a drive's road, one is on it; in km. */
const ON_ROAD = 12;
/** Fuel, towns and sights this far from the road count as on the way, in km. */
const FUEL_ASIDE = 5;
const TOWN_ASIDE = 8;
const SIGHT_ASIDE = 25;
/** Winding, against a straight line: enough for "about 30 km away". */
const WINDING = 1.3;
const KM_PER_DEGREE = 111.2;

export interface FuelFile {
  readonly date: string;
  /** Latitude and longitude by turns, in ten-thousandths of a degree. */
  readonly points: readonly number[];
}
export const readStations = ({ points }: FuelFile): LatLng[] =>
  Array.from({ length: points.length >> 1 }, (_, i) => [
    points[i * 2]! / 1e4,
    points[i * 2 + 1]! / 1e4,
  ]);

/** Kilometres between two points, near enough at this scale. */
export const kmBetween = (a: LatLng, b: LatLng): number =>
  Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos((((a[0] + b[0]) / 2) * Math.PI) / 180)) *
  KM_PER_DEGREE;

export interface OnLine {
  /** From the line's start to the closest point of it, and from there to where one is. */
  readonly along: number;
  readonly aside: number;
}

/** A line made ready to look points up in: in kilometres on a flat map around its middle. */
export function measureLine(line: readonly LatLng[]) {
  const middle = line[Math.floor(line.length / 2)] ?? [0, 0];
  const shrink = Math.cos((middle[0] * Math.PI) / 180);
  const flat = ([lat, lng]: LatLng) => [lng * shrink * KM_PER_DEGREE, lat * KM_PER_DEGREE] as const;
  const points = line.map(flat);
  const starts = [0];
  for (let i = 1; i < points.length; i++)
    starts.push(
      starts[i - 1]! +
        Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]),
    );
  return {
    length: starts.at(-1) ?? 0,
    /** Where a point falls on the line, looking no farther than `within` km from it. */
    find(point: LatLng, within = Infinity): OnLine | null {
      const [x, y] = flat(point);
      let best: OnLine | null = null;
      let least = within;
      for (let i = 1; i < points.length; i++) {
        const [ax, ay] = points[i - 1]!;
        const [bx, by] = points[i]!;
        // Too far for this stretch to matter.
        if (x < Math.min(ax, bx) - least || x > Math.max(ax, bx) + least) continue;
        if (y < Math.min(ay, by) - least || y > Math.max(ay, by) + least) continue;
        const [dx, dy] = [bx - ax, by - ay];
        const span = dx * dx + dy * dy;
        const share = span ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / span)) : 0;
        const aside = Math.hypot(x - ax - share * dx, y - ay - share * dy);
        if (aside > least) continue;
        least = aside;
        best = { along: starts[i - 1]! + share * Math.sqrt(span), aside };
      }
      return best;
    },
  };
}

export interface NearPlace {
  readonly id: string;
  /** On a drive, how far ahead; otherwise, about how far away. */
  readonly km: number;
  /** How far from the road, when it's worth saying. */
  readonly aside: number;
}

export interface Nearby {
  /** The drive one is on, if any, and what's left of it. */
  readonly drive: {
    readonly index: number;
    readonly leg: Leg;
    readonly leftKm: number;
    readonly leftHours: number;
  } | null;
  /** Kilometres to the next stations, nearest first. */
  readonly fuel: readonly number[];
  readonly towns: readonly NearPlace[];
  readonly sights: readonly NearPlace[];
}

/** The road of a drive, through its visits. */
function lineOf(world: World, query: TripQuery, leg: Leg): LatLng[] {
  const node = (id: string) => placeOf(world, id).tour?.from ?? id;
  const ids = [leg.from, ...leg.via, leg.to].map(node);
  return ids
    .slice(1)
    .flatMap((id, i) => (id === ids[i] ? [] : world.table.line(ids[i]!, id, query.gravel)));
}

/**
 * @param trip The open trip, if any: with it, everything is measured along the drive one is on.
 * @param today `YYYY-MM-DD`: the day's drive is the first guess, as a trip often comes back by
 *   the same road.
 * @param chosen Which drive it is, when the traveller says so.
 */
export function nearby(
  world: World,
  at: LatLng,
  stations: readonly LatLng[],
  trip?: { readonly query: TripQuery; readonly plan: Plan },
  today = '',
  chosen?: number,
): Nearby {
  const found = trip && driveAt(world, at, trip, today, chosen);
  const places = [...world.places.values()].filter((p) => p.id !== trip?.query.origin);
  const isTown = (role: string) => role !== 'visit';
  const isSight = (role: string) => role !== 'stopover';

  if (!found) {
    const about = (pos: LatLng) => kmBetween(at, pos) * WINDING;
    const near = (wanted: (role: string) => boolean, most: number, within: number) =>
      places
        .filter((p) => wanted(p.role))
        .map((p) => ({ id: p.id, km: about(p.pos), aside: 0 }))
        .filter((p) => p.km < within)
        .sort((x, y) => x.km - y.km)
        .slice(0, most);
    return {
      drive: null,
      fuel: stations
        .map(about)
        .sort((x, y) => x - y)
        .slice(0, 3),
      towns: near(isTown, 3, 300),
      sights: near(isSight, 6, 200),
    };
  }

  const { leg, index, line, along } = found;
  // The line is simplified and a bit short: stretched to the road's real length.
  const stretch = line.length ? leg.km / line.length : 1;
  const ahead = (pos: LatLng, within: number) => {
    const on = line.find(pos, within);
    const km = on ? (on.along - along) * stretch : -1;
    return on && km > 0.5 ? { km, aside: on.aside } : null;
  };
  const placesAhead = (wanted: (role: string) => boolean, within: number, most: number) =>
    places
      .filter((p) => wanted(p.role))
      .flatMap((p) => {
        const on = ahead(p.pos, within);
        return on ? [{ id: p.id, ...on }] : [];
      })
      .sort((x, y) => x.km - y.km)
      .slice(0, most);
  const share = line.length ? 1 - along / line.length : 0;
  // One entry per town: stations close together are one stop.
  const fuel: number[] = [];
  for (const km of stations
    .flatMap((pos) => ahead(pos, FUEL_ASIDE)?.km ?? [])
    .sort((x, y) => x - y))
    if (km - (fuel.at(-1) ?? -99) > 5) fuel.push(km);
  return {
    drive: { index, leg, leftKm: leg.km * share, leftHours: leg.hours * share },
    fuel,
    towns: placesAhead(isTown, TOWN_ASIDE, 3),
    sights: placesAhead(isSight, SIGHT_ASIDE, 6),
  };
}

/** The drive one is on: the chosen one, today's, or the closest. */
function driveAt(
  world: World,
  at: LatLng,
  { query, plan }: { readonly query: TripQuery; readonly plan: Plan },
  today: string,
  chosen?: number,
) {
  const day = daysOf(world, query, plan).find((d) => d.date === today)?.leg;
  const on = legsOf(world, query, plan).flatMap((leg, index) => {
    if (leg.noRoad) return [];
    const line = measureLine(lineOf(world, query, leg));
    const spot = line.find(at, ON_ROAD);
    return spot ? [{ leg, index, line, ...spot }] : [];
  });
  return (
    on.find((x) => x.index === chosen) ??
    on.find((x) => x.index === day) ??
    on.sort((x, y) => x.aside - y.aside)[0]
  );
}
