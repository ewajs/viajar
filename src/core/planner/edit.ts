/** Changing a plan. Every function returns a new one. */
import { addDays, nightsBetween } from '../dates.ts';
import type { OwnPlan, Plan, Stop, TripQuery } from '../trip.ts';
import { fullDays, seatDays, shortestDay, squeezeDays, trimmed } from './days.ts';
import { issuesOf } from './read.ts';
import { splitDrive } from './split.ts';
import { bestPosition } from './suggest.ts';
import { drive, fitOf, placeOf, type World } from './world.ts';

const omit = (from: Plan['hours'], key: string): Record<string, number> =>
  Object.fromEntries(Object.entries(from ?? {}).filter(([k]) => k !== key));

export const EMPTY_PLAN: Plan = { stops: [], homeVia: [] };

const newStop = (id: string, nights: number): Stop => ({ id, nights, trips: [], via: [] });

const withStop = (plan: Plan, index: number, change: (stop: Stop) => Stop): Plan => ({
  ...plan,
  stops: plan.stops.map((s, i) => (i === index ? change(s) : s)),
});

/** Works out again the nights that are only a bed on the way. */
export function resplit(world: World, query: TripQuery, plan: Plan): Plan {
  const bases = plan.stops.filter((s) => !s.overnight);
  if (!bases.length) return { ...plan, stops: [], homeVia: [] };
  const used = new Set([query.origin, ...bases.map((s) => s.id)]);
  const stops: Stop[] = [];
  const beds = (from: string, to: string, via: readonly string[]): readonly string[] => {
    // What's seen on the way stays with the last stretch if that's all within a day.
    // Somewhere new to sleep, if possible; the same town as on the way out, if not.
    const chain =
      splitDrive(world, query, from, to, used) ?? splitDrive(world, query, from, to) ?? [];
    for (const id of chain) {
      used.add(id);
      stops.push({ ...newStop(id, 1), overnight: true });
    }
    const kept = via.filter((id) => !bases.some((s) => s.id === id));
    if (!chain.length) return kept;
    const last = drive(world, query, [chain.at(-1)!, ...kept, to]);
    return last && last.hours <= query.maxHours ? kept : [];
  };
  let from = query.origin;
  for (const base of bases) {
    const via = beds(from, base.id, base.via);
    stops.push({ ...base, via });
    from = base.id;
  }
  return { ...plan, homeVia: beds(from, query.origin, plan.homeVia), stops };
}

/**
 * Shares out the nights the dates give: more where there's more to do and a better fit,
 * never less than one. Beds on the way keep theirs.
 */
export function shareNights(world: World, query: TripQuery, plan: Plan): Plan {
  const stops = plan.stops.map((s) => ({ ...s }));
  const bases = stops.filter((s) => !s.overnight);
  if (!bases.length) return plan;
  const outs = (s: Stop) => s.trips.filter((day) => day.length).length;
  const wanted = (s: Stop) => {
    const place = placeOf(world, s.id);
    return (place.nights ?? 1) + outs(s) * 0.6 + fitOf(place, query).score * 1.5;
  };
  let left = nightsBetween(query.start, query.end) - stops.reduce((sum, s) => sum + s.nights, 0);
  const pick = (list: typeof bases, value: (s: Stop) => number) =>
    list.reduce((best, s) => (value(s) > value(best) ? s : best));
  for (; left > 0; left--) pick(bases, (s) => wanted(s) / (s.nights + 0.5)).nights++;
  for (; left < 0; left++) {
    const spare = bases.filter((s) => s.nights > 1);
    if (!spare.length) break;
    pick(spare, (s) => (fullDays(s) > outs(s) ? 10 : 0) + s.nights / wanted(s)).nights--;
  }
  return { ...plan, stops: stops.map(squeezeDays) };
}

/** Takes nights from the other stops when there are too many; leaves any that are left over. */
export const makeRoom = (world: World, query: TripQuery, plan: Plan): Plan =>
  plan.stops.reduce((sum, s) => sum + s.nights, 0) > nightsBetween(query.start, query.end)
    ? shareNights(world, query, plan)
    : plan;

/** Drops the day trips that no longer have a day, the weakest first. */
export function trimTrips(world: World, query: TripQuery, plan: Plan): Plan {
  const score = (day: readonly string[]) =>
    Math.max(...day.map((id) => fitOf(placeOf(world, id), query).score));
  return {
    ...plan,
    stops: plan.stops.map((stop) => {
      const count = fullDays(stop);
      const squeezed = squeezeDays(stop);
      if (squeezed.trips.length <= count) return squeezed;
      const keep = new Set([...squeezed.trips].sort((x, y) => score(y) - score(x)).slice(0, count));
      return { ...stop, trips: squeezed.trips.filter((day) => keep.has(day)) };
    }),
  };
}

/** Moves days out to when what they visit is open, at the stops where something isn't. */
function reseat(world: World, query: TripQuery, plan: Plan): Plan {
  const shut = new Set(
    issuesOf(world, query, plan).flatMap((i) => (i.kind === 'closed-day' ? [i.place] : [])),
  );
  if (!shut.size) return plan;
  let date = query.start;
  const stops = plan.stops.map((stop) => {
    const first = addDays(date, 1);
    date = addDays(date, stop.nights);
    return stop.trips.flat().some((id) => shut.has(id)) ? seatDays(world, stop, first) : stop;
  });
  return { ...plan, stops };
}

/** Makes a plan hold: beds where drives are too long, as many nights as the dates give. */
export const fixPlan = (world: World, query: TripQuery, plan: Plan): Plan =>
  reseat(
    world,
    query,
    trimTrips(world, query, shareNights(world, query, resplit(world, query, plan))),
  );

export function addStop(world: World, query: TripQuery, plan: Plan, id: string): Plan {
  if (plan.stops.some((s) => s.id === id && !s.overnight)) return plan;
  const clean = forget({ ...plan, stops: plan.stops.filter((s) => !s.overnight) }, id);
  const { index } = bestPosition(world, query, clean, id);
  const nights = Math.min(placeOf(world, id).nights ?? 1, 3);
  const stops = clean.stops.toSpliced(index, 0, newStop(id, nights));
  return resplit(world, query, { ...clean, stops });
}

/** Takes a place out of day trips and visits on the way. */
function forget(plan: Plan, id: string): Plan {
  const without = (list: readonly string[]) => list.filter((x) => x !== id);
  const hours = omit(plan.hours, id);
  return {
    ...plan,
    hours,
    homeVia: without(plan.homeVia),
    stops: plan.stops.map((s) => ({
      ...s,
      ...(s.arrival && { arrival: without(s.arrival) }),
      trips: trimmed(s.trips.map(without)),
      via: without(s.via),
    })),
  };
}

export function removeStop(world: World, query: TripQuery, plan: Plan, index: number): Plan {
  return resplit(world, query, { ...plan, stops: plan.stops.toSpliced(index, 1) });
}

/** Moves a base to another place in the order, counted among bases only. */
export function moveStop(world: World, query: TripQuery, plan: Plan, id: string, to: number): Plan {
  const bases = plan.stops.filter((s) => !s.overnight);
  const from = bases.findIndex((s) => s.id === id);
  if (from < 0) return plan;
  const [stop] = bases.splice(from, 1);
  bases.splice(Math.max(0, Math.min(to, bases.length)), 0, stop!);
  return resplit(world, query, { ...plan, stops: bases });
}

export function swapStop(
  world: World,
  query: TripQuery,
  plan: Plan,
  index: number,
  id: string,
): Plan {
  const old = plan.stops[index];
  if (!old) return plan;
  const clean = forget(plan, id);
  return resplit(
    world,
    query,
    withStop(clean, index, () => newStop(id, old.nights)),
  );
}

/** A bed on the way that turned out to be worth staying in (or the other way round). */
export const setOvernight = (plan: Plan, index: number, overnight: boolean): Plan =>
  withStop(plan, index, ({ id, nights, trips, via, arrival }) => ({
    id,
    nights,
    trips,
    via,
    ...(arrival && { arrival }),
    ...(overnight && { overnight }),
  }));

/** More than one night makes it a base. */
export function setNights(plan: Plan, index: number, nights: number): Plan {
  const next = Math.max(1, Math.min(60, Math.round(nights)));
  const changed = withStop(plan, index, (s) => squeezeDays({ ...s, nights: next }));
  return next > 1 ? setOvernight(changed, index, false) : changed;
}

/**
 * Visits a place on a day at a stop, along with what that day already has, in the shortest
 * order; or, when no day is said, on the first free one.
 */
export function addTrip(
  world: World,
  query: TripQuery,
  plan: Plan,
  index: number,
  id: string,
  day?: number,
): Plan {
  return withStop(forget(plan, id), index, (stop) => {
    const count = fullDays(stop);
    const free = Array.from({ length: count }, (_, d) => d).find((d) => !stop.trips[d]?.length);
    const at = day ?? free ?? Math.max(count, stop.trips.length);
    const trips = Array.from(
      { length: Math.max(at + 1, stop.trips.length) },
      (_, d) => stop.trips[d] ?? [],
    );
    trips[at] = shortestDay(world, query, stop.id, [...trips[at]!, id]);
    return { ...stop, trips };
  });
}

/** Visits a place on the day one arrives at a stop. */
export function addArrival(
  world: World,
  query: TripQuery,
  plan: Plan,
  index: number,
  id: string,
): Plan {
  return withStop(forget(plan, id), index, (stop) => ({
    ...stop,
    arrival: shortestDay(world, query, stop.id, [...(stop.arrival ?? []), id]),
  }));
}

/** Gives a visit an hour of its own, or takes it back (`null`). */
export function setHour(plan: Plan, id: string, at: number | null): Plan {
  const others = omit(plan.hours, id);
  return { ...plan, hours: at === null ? others : { ...others, [id]: at } };
}

/** When one leaves on a day, by its `dayKey`; `null` is the usual hour. */
export function setStart(plan: Plan, key: string, at: number | null): Plan {
  const others = omit(plan.starts, key);
  return { ...plan, starts: at === null ? others : { ...others, [key]: at } };
}

export const addOwn = (plan: Plan, own: OwnPlan): Plan => ({
  ...plan,
  own: [...(plan.own ?? []), own],
});
export const removeOwn = (plan: Plan, own: OwnPlan): Plan => ({
  ...plan,
  own: (plan.own ?? []).filter((o) => o !== own),
});

/** Takes a place out of wherever it's visited, on a day trip or on the way. */
export const removeVisit = (plan: Plan, id: string): Plan => forget(plan, id);

/** Visits a place on the way to a stop; `null` is the way home. */
export function addVia(plan: Plan, stop: number | null, id: string): Plan {
  const clean = forget(plan, id);
  return stop === null
    ? { ...clean, homeVia: [...clean.homeVia, id] }
    : withStop(clean, stop, (s) => ({ ...s, via: [...s.via, id] }));
}
