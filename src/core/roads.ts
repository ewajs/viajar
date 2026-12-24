/**
 * Our own road network: a few hundred legs between neighbouring places, chosen by
 * scripts/roads so that chaining them gives nearly the same times as driving straight
 * there. Any other route is the cheapest chain, found with Dijkstra's algorithm.
 * See docs/guides/roads.md.
 */
import type { GravelTolerance, LatLng, Route, TravelTable } from './providers.ts';

export interface RoadLeg extends Route {
  readonly a: string;
  readonly b: string;
  /** Its shape, from `a` to `b`, as an encoded polyline. */
  readonly line: string;
  /** Where there's fuel, in km from `a`; clusters are thinned out, gaps are exact. */
  readonly fuel?: readonly number[];
}

/** What public/data/roads.json holds. */
export interface RoadsFile {
  /** Day of the OpenStreetMap data, `YYYY-MM-DD`. */
  readonly date: string;
  readonly legs: readonly RoadLeg[];
}

/** Hours that a kilometre of gravel feels like, on top of what it takes. */
const GRAVEL_COST: Record<GravelTolerance, number> = { avoid: 0.2, some: 0.03, any: 0 };

/** Google's encoded polyline, precision 5: two signed deltas per point, in base 64. */
export function decodeLine(text: string): LatLng[] {
  const points: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  const next = () => {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      byte = text.charCodeAt(index++) - 63;
      result |= (byte & 31) << shift;
      shift += 5;
    } while (byte >= 32);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (index < text.length) {
    lat += next();
    lng += next();
    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
}

/** The reverse of {@link decodeLine}. */
export function encodeLine(points: readonly LatLng[]): string {
  let out = '';
  let before: [number, number] = [0, 0];
  const put = (delta: number) => {
    let value = delta < 0 ? ~(delta << 1) : delta << 1;
    while (value >= 32) {
      out += String.fromCharCode((32 | (value & 31)) + 63);
      value >>= 5;
    }
    out += String.fromCharCode(value + 63);
  };
  for (const [lat, lng] of points) {
    const now: [number, number] = [Math.round(lat * 1e5), Math.round(lng * 1e5)];
    put(now[0] - before[0]);
    put(now[1] - before[1]);
    before = now;
  }
  return out;
}

const STAY: Route = { hours: 0, km: 0, unpavedKm: 0 };

interface Step {
  readonly from: string;
  readonly leg: RoadLeg;
}

/** Marks closer than this say nothing new, in km. */
const MARKS_KM = 10;

/**
 * Leaves out the marks that sit between two others close to each other. No stretch without
 * marks ever looks longer than it is by more than {@link MARKS_KM}.
 * @param marks In order.
 */
export function thinMarks(marks: readonly number[]): number[] {
  const kept: number[] = [];
  marks.forEach((mark, i) => {
    const before = kept.at(-1);
    const after = marks[i + 1];
    if (before !== undefined && after !== undefined && after - before <= MARKS_KM) return;
    kept.push(mark);
  });
  return kept;
}

/** Travel times over a set of legs, both ways alike. Answers are kept, so asking again is free. */
export function createRoadTable(legs: readonly RoadLeg[]): TravelTable {
  const near = new Map<string, RoadLeg[]>();
  for (const leg of legs)
    for (const id of [leg.a, leg.b]) near.set(id, [...(near.get(id) ?? []), leg]);

  const trees = new Map<string, { steps: Map<string, Step>; routes: Map<string, Route> }>();

  /** Every best way out of `from`, in order of cost, so each route extends one already known. */
  function treeFrom(from: string, gravel: GravelTolerance) {
    const key = `${gravel} ${from}`;
    const known = trees.get(key);
    if (known) return known;
    const cost = new Map([[from, 0]]);
    const steps = new Map<string, Step>();
    const routes = new Map([[from, STAY]]);
    const open = new Set([from]);
    while (open.size) {
      let id = from;
      let least = Infinity;
      for (const candidate of open) {
        const c = cost.get(candidate)!;
        if (c < least) [id, least] = [candidate, c];
      }
      open.delete(id);
      const step = steps.get(id);
      if (step) {
        const before = routes.get(step.from)!;
        routes.set(id, {
          hours: before.hours + step.leg.hours,
          km: before.km + step.leg.km,
          unpavedKm: before.unpavedKm + step.leg.unpavedKm,
        });
      }
      for (const leg of near.get(id) ?? []) {
        const to = leg.a === id ? leg.b : leg.a;
        const c = least + leg.hours + leg.unpavedKm * GRAVEL_COST[gravel];
        if (c >= (cost.get(to) ?? Infinity)) continue;
        cost.set(to, c);
        steps.set(to, { from: id, leg });
        open.add(to);
      }
    }
    const tree = { steps, routes };
    trees.set(key, tree);
    return tree;
  }

  return {
    route: (from, to, gravel) => treeFrom(from, gravel).routes.get(to) ?? null,
    fuel(from, to, gravel) {
      const { steps, routes } = treeFrom(from, gravel);
      const marks: number[] = [];
      for (let id = to; id !== from;) {
        const step = steps.get(id);
        if (!step) return [];
        const { leg } = step;
        const start = routes.get(step.from)!.km;
        for (const km of leg.fuel ?? []) marks.push(start + (leg.b === id ? km : leg.km - km));
        id = step.from;
      }
      return marks.sort((x, y) => x - y);
    },
    line(from, to, gravel) {
      const { steps } = treeFrom(from, gravel);
      const parts: LatLng[][] = [];
      for (let id = to; id !== from;) {
        const step = steps.get(id);
        if (!step) return [];
        const points = decodeLine(step.leg.line);
        parts.unshift(step.leg.b === id ? points : points.reverse());
        id = step.from;
      }
      return parts.flat();
    },
  };
}
