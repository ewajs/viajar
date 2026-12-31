/**
 * Putting together what two people changed in the same trip: a three-way merge, from the last
 * version both had. Changes to different things all stay; to the same thing, `mine` wins, being
 * the one that arrives last. Works by place and by day, not by position, so one can add a day
 * out while the other moves the stops around.
 */
import { nightsBetween } from './dates.ts';
import { squeezeDays } from './planner/days.ts';
import { makeRoom, resplit, trimTrips } from './planner/edit.ts';
import type { World } from './planner/world.ts';
import type { SharedTrip } from './share.ts';
import type { DayTrip, Plan, Stop, TripQuery } from './trip.ts';

/** Equal by content; a field that's `undefined` is the same as one that isn't there. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => same(x[k], y[k]));
}

/** Whoever changed it, and `mine` when both did. */
const pick = <T>(base: T, mine: T, theirs: T): T => (same(mine, base) ? theirs : mine);

type Merge<T> = (base: T | undefined, mine: T | undefined, theirs: T | undefined) => T | undefined;
type Fields = Readonly<Record<string, unknown>>;

/** Each field on its own, by `how` or else `rest`; those left `undefined` go. */
function fields<T extends object>(
  base: T | undefined,
  mine: T,
  theirs: T,
  how: { readonly [K in keyof T]?: Merge<NonNullable<T[K]>> } = {},
  rest: Merge<T[keyof T]> = pick,
): T {
  const [b, m, o] = [(base ?? {}) as Fields, mine as Fields, theirs as Fields];
  const merged = [...new Set([...Object.keys(m), ...Object.keys(o)])].flatMap((key) => {
    const merge = ((how as Fields)[key] ?? rest) as Merge<unknown>;
    const value = merge(b[key], m[key], o[key]);
    return value === undefined ? [] : [[key, value] as const];
  });
  return Object.fromEntries(merged) as T;
}

/** The same for what may not be there; `undefined` when nothing is left. */
function optional<T extends object>(
  base: T | undefined,
  mine: T | undefined,
  theirs: T | undefined,
): T | undefined {
  const merged = fields(base, mine ?? ({} as T), theirs ?? ({} as T));
  return Object.keys(merged).length ? merged : undefined;
}

/**
 * A list without repeats: what either added stays, what either took out goes. The order is that
 * of whoever changed it.
 */
export function mergeList<T>(
  base: readonly T[],
  mine: readonly T[],
  theirs: readonly T[],
  keyOf: (item: T) => string = String,
): T[] {
  const keys = (list: readonly T[]) => new Set(list.map(keyOf));
  const [inBase, inMine, inTheirs] = [keys(base), keys(mine), keys(theirs)];
  const common = (list: readonly T[]) =>
    list.map(keyOf).filter((k) => inBase.has(k) && inMine.has(k) && inTheirs.has(k));
  const moved = !same(common(mine), common(base));
  const [frame, other] = moved ? [mine, theirs] : [theirs, mine];
  const [inFrame, inOther] = [keys(frame), keys(other)];
  const result = frame.filter((x) => inOther.has(keyOf(x)) || !inBase.has(keyOf(x)));
  other.forEach((item, i) => {
    if (inFrame.has(keyOf(item)) || inBase.has(keyOf(item))) return;
    // Right after the closest of those it came after; first, if none is left.
    const now = result.map(keyOf);
    const before = other.slice(0, i).findLast((x) => now.includes(keyOf(x)));
    result.splice(before === undefined ? 0 : now.indexOf(keyOf(before)) + 1, 0, item);
  });
  return result;
}

/** For lists of what has no name of its own: changing one is taking it out and adding another. */
const byText = <T>(base: readonly T[], mine: readonly T[], theirs: readonly T[]): T[] =>
  mergeList(base, mine, theirs, (x) => JSON.stringify(x));

const ids: Merge<readonly string[]> = (base = [], mine = [], theirs = []) =>
  mergeList(base, mine, theirs);

const days: Merge<readonly DayTrip[]> = (base = [], mine = [], theirs = []) =>
  Array.from({ length: Math.max(mine.length, theirs.length) }, (_, i) =>
    ids(base[i], mine[i], theirs[i])!,
  );

/** A town can be slept in twice, on the way out and back: each time is a stop of its own. */
function numbered(stops: readonly Stop[]): Map<string, Stop> {
  const seen = new Map<string, number>();
  return new Map(
    stops.map((stop) => {
      const n = seen.get(stop.id) ?? 0;
      seen.set(stop.id, n + 1);
      return [`${stop.id} ${n}`, stop];
    }),
  );
}

function mergeStops(base: Plan, mine: Plan, theirs: Plan): Stop[] {
  const [b, m, o] = [numbered(base.stops), numbered(mine.stops), numbered(theirs.stops)];
  const order = mergeList([...b.keys()], [...m.keys()], [...o.keys()]);
  return order.map((key) => {
    const [ours, other] = [m.get(key), o.get(key)];
    if (!ours || !other) return (ours ?? other)!;
    return fields(b.get(key), ours, other, { trips: days, arrival: ids, via: ids });
  });
}

/** Every visit of a plan, with where it is. */
const spots = (plan: Plan): [spot: string, place: string][] => [
  ...[...numbered(plan.stops)].flatMap(([key, stop]) => [
    ...stop.trips.flatMap((day, i) => day.map((id): [string, string] => [`${key} ${i}`, id])),
    ...(stop.arrival ?? []).map((id): [string, string] => [`${key} arrival`, id]),
    ...stop.via.map((id): [string, string] => [`${key} via`, id]),
  ]),
  ...plan.homeVia.map((id): [string, string] => ['home', id]),
];

/** When each put the same place on a different day, it stays only where `mine` has it. */
function once(plan: Plan, mine: Plan): Plan {
  const where = new Map(spots(mine).map(([spot, id]) => [id, spot]));
  const bases = new Set(plan.stops.filter((s) => !s.overnight).map((s) => s.id));
  const seen = new Set<string>();
  const all = spots(plan);
  const keep = (spot: string) => (id: string) => {
    if (seen.has(id) || bases.has(id)) return false;
    const chosen = where.get(id);
    if (chosen !== spot && all.some(([s, other]) => other === id && s === chosen)) return false;
    seen.add(id);
    return true;
  };
  const keys = [...numbered(plan.stops).keys()];
  return {
    ...plan,
    stops: plan.stops.map((stop, i) => ({
      ...stop,
      trips: stop.trips.map((day, n) => day.filter(keep(`${keys[i]} ${n}`))),
      ...(stop.arrival && { arrival: stop.arrival.filter(keep(`${keys[i]} arrival`)) }),
      via: stop.via.filter(keep(`${keys[i]} via`)),
    })),
    homeVia: plan.homeVia.filter(keep('home')),
  };
}

/** Which stops, in which order, and for how long a drive: what the beds on the way depend on. */
const shape = (query: TripQuery, plan: Plan) => [
  query.origin,
  query.maxHours,
  query.gravel,
  plan.stops.map((s) => [s.id, s.overnight === true]),
];

/** More nights than the dates give. */
const crowded = ({ query, plan }: SharedTrip): boolean =>
  plan.stops.reduce((sum, s) => sum + s.nights, 0) > nightsBetween(query.start, query.end);

/**
 * A plan nobody has seen yet has to hold like one that was edited. One that somebody had stays as
 * they left it: a night too many is theirs to solve, and the app already tells them.
 */
function settle(world: World, trip: SharedTrip, mine: SharedTrip, theirs: SharedTrip): Plan {
  const { query, plan } = trip;
  const both = [mine, theirs];
  const dates = (q: TripQuery) => [shape(q, plan), q.start, q.end];
  if (both.some((x) => same(x.plan, plan) && same(dates(x.query), dates(query)))) return plan;
  const known = both.some((x) => same(shape(x.query, x.plan), shape(query, plan)));
  const split = known ? plan : resplit(world, query, plan);
  const roomy = both.some(crowded) ? split : makeRoom(world, query, split);
  return trimTrips(world, query, { ...roomy, stops: roomy.stops.map(squeezeDays) });
}

function mergePlan(base: Plan, mine: Plan, theirs: Plan): Plan {
  const merged = fields<Plan>(base, mine, theirs, {
    stops: () => mergeStops(base, mine, theirs),
    homeVia: ids,
    hours: optional,
    starts: optional,
    own: (b = [], m = [], o = []) => {
      const own = byText(b, m, o);
      return own.length ? own : undefined;
    },
  });
  return once(merged, mine);
}

/** What one surely wants and what one would if there's time are one answer about each place. */
function mergeWishes(base: SharedTrip, mine: SharedTrip, theirs: SharedTrip) {
  const wishes = ({ loved, maybe = [] }: SharedTrip): Record<string, 'yes' | 'maybe'> =>
    Object.fromEntries([
      ...maybe.map((id) => [id, 'maybe'] as const),
      ...loved.map((id) => [id, 'yes'] as const),
    ]);
  const merged = Object.entries(fields(wishes(base), wishes(mine), wishes(theirs)));
  const those = (wish: 'yes' | 'maybe') => merged.filter(([, w]) => w === wish).map(([id]) => id);
  return { loved: those('yes'), maybe: those('maybe') };
}

/**
 * The trip with both sets of changes since `base`. All three have to come from `unpackTrip`, so
 * they only differ in what somebody changed, use places this catalogue has, and carry their notes
 * and budget.
 */
export function mergeTrips(
  world: World,
  base: SharedTrip,
  mine: SharedTrip,
  theirs: SharedTrip,
): SharedTrip {
  if (same(mine, theirs) || same(theirs, base)) return mine;
  if (same(mine, base)) return theirs;
  const dates = pick(
    [base.query.start, base.query.end],
    [mine.query.start, mine.query.end],
    [theirs.query.start, theirs.query.end],
  );
  const { loved, maybe } = mergeWishes(base, mine, theirs);
  const merged: SharedTrip = {
    ...fields<SharedTrip>(base, mine, theirs, {
      query: (b, m, o) => ({
        ...fields(b, m!, o!, { interests: (x, y, z) => fields(x, y!, z!) }),
        start: dates[0]!,
        end: dates[1]!,
      }),
      plan: (b, m, o) => mergePlan(b!, m!, o!),
      notes: (b, m, o) => m && o && fields(b, m, o, {}, optional),
      budget: (b, m, o) =>
        m && o && fields(b, m, o, { extras: (x = [], y = [], z = []) => byText(x, y, z) }),
      maybe: () => undefined,
    }),
    loved,
    ...(maybe.length && { maybe }),
  };
  return { ...merged, plan: settle(world, merged, mine, theirs) };
}
