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

/** Places yet to be reached, the cheapest first: a binary heap. */
class Queue {
  readonly #heap: (readonly [cost: number, id: string])[] = [];

  push(cost: number, id: string) {
    const heap = this.#heap;
    let i = heap.length;
    for (let up = (i - 1) >> 1; i > 0 && heap[up]![0] > cost; up = (i - 1) >> 1) {
      heap[i] = heap[up]!;
      i = up;
    }
    heap[i] = [cost, id];
  }

  pop(): readonly [cost: number, id: string] | undefined {
    const heap = this.#heap;
    const first = heap[0];
    const last = heap.pop();
    if (!first || !last || !heap.length) return first;
    let i = 0;
    for (let down = 1; down < heap.length; down = 2 * i + 1) {
      if (down + 1 < heap.length && heap[down + 1]![0] < heap[down]![0]) down++;
      if (heap[down]![0] >= last[0]) break;
      heap[i] = heap[down]!;
      i = down;
    }
    heap[i] = last;
    return first;
  }
}

/** Travel times over a set of legs, both ways alike. Answers are kept, so asking again is free. */
export function createRoadTable(legs: readonly RoadLeg[]): TravelTable {
  const near = new Map<string, RoadLeg[]>();
  for (const leg of legs)
    for (const id of [leg.a, leg.b]) near.set(id, [...(near.get(id) ?? []), leg]);

  type Trees = Map<string, { steps: Map<string, Step>; routes: Map<string, Route> }>;
  const trees: Record<GravelTolerance, Trees> = {
    avoid: new Map(),
    some: new Map(),
    any: new Map(),
  };

  /** Every best way out of `from`, in order of cost, so each route extends one already known. */
  function treeFrom(from: string, gravel: GravelTolerance) {
    const known = trees[gravel].get(from);
    if (known) return known;
    const cost = new Map([[from, 0]]);
    const steps = new Map<string, Step>();
    const routes = new Map([[from, STAY]]);
    const open = new Queue();
    open.push(0, from);
    for (let next = open.pop(); next; next = open.pop()) {
      const [least, id] = next;
      // Reached for less after being put here.
      if (least > cost.get(id)!) continue;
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
        open.push(c, to);
      }
    }
    const tree = { steps, routes };
    trees[gravel].set(from, tree);
    return tree;
  }

  return {
    route(from, to, gravel) {
      // The way back is the way there: if that's known already, no need to work out another tree.
      const back = trees[gravel].has(from) ? undefined : trees[gravel].get(to);
      return (back ? back.routes.get(from) : treeFrom(from, gravel).routes.get(to)) ?? null;
    },
    path(from, to, gravel) {
      const { steps, routes } = treeFrom(from, gravel);
      if (!routes.has(to)) return [];
      const ids = [to];
      while (ids[0] !== from) ids.unshift(steps.get(ids[0]!)!.from);
      return ids;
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
