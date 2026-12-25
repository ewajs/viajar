/** Whole plans from a query: which places to stay in, in what order, for how long. */
import { NEW_HABITS } from '../car.ts';
import { addDays, nightsBetween, weekdayOf } from '../dates.ts';
import { PROVINCES } from '../places.ts';
import type { Plan, Stop, TripQuery } from '../trip.ts';
import { arrivalIdeas, fillDays, fullDays, seatDays, tripIdeas, type TripIdea } from './days.ts';
import { EMPTY_PLAN, fixPlan, resplit, shareNights } from './edit.ts';
import { daysOf, legsOf, totalsOf } from './read.ts';
import { scheduleOf } from './schedule.ts';
import { splitDrive } from './split.ts';
import {
  drivable,
  drive,
  fitOf,
  openInMonth,
  placeOf,
  tooRough,
  tripMonth,
  usedIn,
  type World,
} from './world.ts';

/** Places compared at most: every set of four among them is tried. */
const CANDIDATES = 22;
/** Sets kept when growing past four bases. */
const BEAM = 40;
/** Points a drive costs per hour, and a night that's only a bed, when a perfect place is worth 100. */
const HOUR = 4;
const BED = 8;
/**
 * What a favourite adds, as a base and as a day trip from one. Worth more than any drive: it's
 * what the traveller asked for by name.
 */
const LOVED_BASE = 300;
const LOVED_TRIP = 250;
/**
 * What a day trip counts for the place it's from, of its own worth. Little: a province whose rivers
 * and walks are all in the catalogue would win over one we know less about (`npm run data:balance`).
 */
const AROUND = 0.18;
/** What each night short of two per base costs: enough to give up a favourite that doesn't fit. */
const NIGHT_SHORT = 100;

/** How many places to stay in, when the traveller leaves it to us: about four nights each. */
export function suggestedBases(query: TripQuery): number {
  const nights = nightsBetween(query.start, query.end);
  const perBase = { calm: 4.5, balanced: 3.5, full: 2.7 }[query.pace];
  return Math.max(1, Math.min(7, Math.round(nights / perBase)));
}

/** What a proposal has over the others. */
export type Highlight = 'best-fit' | 'least-driving' | 'quietest' | 'most-to-see';

export interface Proposal {
  readonly plan: Plan;
  readonly highlights: readonly Highlight[];
}

/** Every order of the numbers below `n`, the first and last ends being home. */
function orders(n: number): number[][] {
  const out: number[][] = [];
  const pick = (done: number[], rest: number[]) => {
    if (!rest.length) out.push(done);
    rest.forEach((x, i) => pick([...done, x], rest.toSpliced(i, 1)));
  };
  pick([], [...Array(n).keys()]);
  // A loop and its reverse cost the same.
  return out.filter((o) => o[0]! <= o.at(-1)!);
}

interface Candidate {
  readonly id: string;
  readonly worth: number;
  readonly trips: readonly TripIdea[];
}

interface Choice {
  /** Indexes into the candidates, in driving order. */
  readonly route: readonly number[];
  /** What the places are worth, and what getting to them costs. */
  readonly gain: number;
  readonly cost: number;
}

/**
 * How much the driving counts in each proposal, so that they are answers to different
 * questions: a balance, the places that fit best even if they're far, and the least driving.
 */
const DRIVING_WEIGHTS = [1, 0.45, 1.8];
const scoreOf = (choice: Choice, weight = 1) => choice.gain - choice.cost * weight;

/**
 * Up to three different plans, the balanced one first.
 *
 * Each candidate is worth how well it fits plus the day trips it opens up. Each set of
 * them, in its best order, is worth the sum less what the driving costs. Up to four bases,
 * every set is tried; past that, the best sets grow one place at a time.
 */
export function proposePlans(
  world: World,
  query: TripQuery,
  loved: readonly string[] = [],
): Proposal[] {
  const nights = nightsBetween(query.start, query.end);
  const wanted = new Set(loved);
  const candidates = pickCandidates(world, query, wanted);
  const bases = Math.min(query.bases ?? suggestedBases(query), candidates.length, 7);
  if (!bases || !nights) return [];

  // Costs between candidates, home last, worked out once.
  const home = candidates.length;
  const ids = [...candidates.map((c) => c.id), query.origin];
  const size = ids.length;
  const cost = new Float64Array(size * size);
  const beds = new Float64Array(size * size);
  const gap = new Float64Array(size * size);
  for (let a = 0; a < size; a++)
    for (let b = a + 1; b < size; b++) {
      const route = drive(world, query, [ids[a]!, ids[b]!]);
      const chain = route && splitDrive(world, query, ids[a]!, ids[b]!);
      const hours = !route || !chain ? 1000 : tooRough(route, query) ? 100 : route.hours;
      const extra = chain?.length ?? 0;
      for (const at of [a * size + b, b * size + a]) {
        cost[at] = hours * HOUR + extra * BED;
        beds[at] = extra;
        gap[at] = hours;
      }
    }

  const gainOf = (route: readonly number[]): number => {
    let score = 0;
    let sleeps = 0;
    let before = home;
    const seen = new Set(route.map((c) => ids[c]!));
    for (const c of route) {
      const { worth, trips } = candidates[c]!;
      score += worth;
      sleeps += beds[before * size + c]!;
      before = c;
      let taken = 0;
      for (const trip of trips) {
        if (taken === 3) break;
        if (seen.has(trip.id)) continue;
        seen.add(trip.id);
        taken++;
        score += Math.max(0, trip.fit.score * 100 - trip.driveHours * 6) * AROUND;
        if (wanted.has(trip.id)) score += LOVED_TRIP;
      }
    }
    sleeps += beds[before * size + home]!;
    // Two bases next to each other are really one.
    for (let i = 0; i < route.length; i++)
      for (let j = i + 1; j < route.length; j++)
        score -= Math.max(0, 2 - gap[route[i]! * size + route[j]!]!) * 28;
    // Fewer than two nights each isn't staying.
    return score + Math.min(0, nights - sleeps - route.length * 2) * NIGHT_SHORT;
  };
  const drivingCost = (route: readonly number[]) => {
    let total = 0;
    let before = home;
    for (const c of route) {
      total += cost[before * size + c]!;
      before = c;
    }
    return total + cost[before * size + home]!;
  };

  const exact = Math.min(bases, 4);
  const byOrder = orders(exact);
  let choices: Choice[] = [];
  const choose = (from: number, set: number[]) => {
    if (set.length === exact) {
      let best = set;
      let least = Infinity;
      for (const order of byOrder) {
        const route = order.map((i) => set[i]!);
        const c = drivingCost(route);
        if (c < least) [best, least] = [route, c];
      }
      choices.push({ route: best, gain: gainOf(best), cost: least });
      return;
    }
    for (let i = from; i < candidates.length; i++) choose(i + 1, [...set, i]);
  };
  choose(0, []);
  const best = (list: Choice[], weight = 1) =>
    list.sort((x, y) => scoreOf(y, weight) - scoreOf(x, weight));
  best(choices);
  for (let n = exact; n < bases; n++) {
    const next = new Map<string, Choice>();
    for (const { route } of choices.slice(0, BEAM))
      candidates.forEach((_, c) => {
        if (route.includes(c)) return;
        const key = [...route, c].sort((x, y) => x - y).join();
        if (next.has(key)) return;
        let grown = route;
        let least = Infinity;
        for (let i = 0; i <= route.length; i++) {
          const longer = route.toSpliced(i, 0, c);
          const total = drivingCost(longer);
          if (total < least) [grown, least] = [longer, total];
        }
        next.set(key, { route: grown, gain: gainOf(grown), cost: least });
      });
    choices = best([...next.values()]);
  }

  // Each plan has to differ from the ones before in at least two places (or its only one).
  const chosen: Choice[] = [];
  for (const weight of DRIVING_WEIGHTS) {
    const next = best(choices, weight).find((choice) =>
      chosen.every(
        (c) => choice.route.filter((x) => !c.route.includes(x)).length >= Math.min(2, bases),
      ),
    );
    if (next) chosen.push(next);
  }
  const plans = chosen.map(({ route }) => {
    const stops = route.map((c) => ({ id: ids[c]!, nights: 1, trips: [], via: [] }));
    const plan = resplit(world, query, { ...EMPTY_PLAN, stops });
    return fillTrips(world, query, shareNights(world, query, plan), wanted);
  });
  return withHighlights(world, query, plans);
}

/** The places worth comparing: by fit and what's around them, less the way there. */
function pickCandidates(world: World, query: TripQuery, loved: ReadonlySet<string>): Candidate[] {
  const month = tripMonth(query);
  const found: (Candidate & { rank: number })[] = [];
  for (const place of world.places.values()) {
    if (place.role !== 'stay' || place.id === query.origin || !openInMonth(place, month)) continue;
    if (!drivable(place, query)) continue;
    const inRegion =
      !query.regions.length || query.regions.includes(PROVINCES[place.province].region);
    if (!inRegion && !loved.has(place.id)) continue;
    const way = drive(world, query, [query.origin, place.id]);
    if (!way || tooRough(way, query)) continue;
    // There and back has to leave time to be there.
    const days = (way.hours / query.maxHours) * 2;
    if (days > nightsBetween(query.start, query.end) * 0.7) continue;
    const trips = lovedFirst(tripIdeas(world, query, place.id), loved).slice(0, 6);
    const around = trips
      .slice(0, 3)
      .reduce((sum, t) => sum + (loved.has(t.id) ? LOVED_TRIP : 0) + t.fit.score * 7, 0);
    const worth = fitOf(place, query).score ** 2 * 160 + (loved.has(place.id) ? LOVED_BASE : 0);
    found.push({ id: place.id, worth, trips, rank: worth + around - way.hours * 2.5 });
  }
  return found.sort((x, y) => y.rank - x.rank).slice(0, CANDIDATES);
}

const lovedFirst = (ideas: TripIdea[], loved: ReadonlySet<string>): TripIdea[] =>
  ideas.toSorted((x, y) => Number(loved.has(y.id)) - Number(loved.has(x.id)));

/** Fills the days with the best around, leaving some free unless the pace is full. */
export function fillTrips(
  world: World,
  query: TripQuery,
  plan: Plan,
  loved: ReadonlySet<string> = new Set(),
): Plan {
  const used = new Set(plan.stops.map((s) => s.id));
  const free = { calm: 2, balanced: 4, full: Infinity }[query.pace];
  let date = query.start;
  const stops = plan.stops.map((stop) => {
    const first = addDays(date, 1);
    date = addDays(date, stop.nights);
    if (stop.overnight) return stop;
    const days = fullDays(stop);
    const filled = fillDays(world, query, stop, first, used, loved, days - Math.floor(days / free));
    filled.trips.flat().forEach((id) => used.add(id));
    return seatDays(world, filled, first);
  });
  return fillArrivals(world, query, { ...plan, stops });
}

/** The latest one can get somewhere and still make something of the day. */
const EARLY = 16;

/** What's left of the days one arrives early: something light nearby, unless one asked for calm. */
function fillArrivals(world: World, query: TripQuery, plan: Plan): Plan {
  if (query.pace === 'calm') return plan;
  const used = usedIn(plan);
  const legs = legsOf(world, query, plan);
  const stops = plan.stops.map((stop, i): Stop => {
    const leg = legs[i]!;
    const day = daysOf(query, plan).find((d) => d.leg === i)!;
    if (stop.overnight || stop.arrival?.length || leg.noRoad) return stop;
    const { arrival } = scheduleOf(world, query, plan, day, NEW_HABITS);
    if (arrival! > EARLY) return stop;
    const idea = arrivalIdeas(world, query, stop.id, used).find(
      (x) =>
        x.fit.score >= 0.3 &&
        (placeOf(world, x.id).openDays?.includes(weekdayOf(day.date)) ?? true),
    );
    if (!idea) return stop;
    used.add(idea.id);
    return { ...stop, arrival: [idea.id] };
  });
  return { ...plan, stops };
}

function withHighlights(world: World, query: TripQuery, plans: Plan[]): Proposal[] {
  const totals = plans.map((p) => totalsOf(world, query, p));
  const least = (of: (i: number) => number) =>
    plans.reduce((best, _, i) => (of(i) < of(best) - 1e-6 ? i : best), 0);
  const fit = (plan: Plan) => {
    const bases = plan.stops.filter((s) => !s.overnight);
    const nights = bases.reduce((sum, s) => sum + s.nights, 0);
    const fits = bases.map((s) => s.nights * fitOf(placeOf(world, s.id), query).score);
    return fits.reduce((sum, f) => sum + f, 0) / nights;
  };
  const marks: [Highlight, number][] = [
    ['best-fit', least((i) => -fit(plans[i]!))],
    ['least-driving', least((i) => totals[i]!.hours)],
    ['quietest', least((i) => totals[i]!.crowd)],
    ['most-to-see', least((i) => -plans[i]!.stops.flatMap((s) => s.trips.flat()).length)],
  ];
  return plans.map((plan, i) => ({
    plan,
    highlights: plans.length > 1 ? marks.filter(([, at]) => at === i).map(([mark]) => mark) : [],
  }));
}

/** The name a trip gets until the traveller gives it one: where it stays the longest. */
export function planName(world: World, plan: Plan): readonly string[] {
  return plan.stops
    .filter((s) => !s.overnight)
    .toSorted((x, y) => y.nights - x.nights)
    .slice(0, 2)
    .map((s) => placeOf(world, s.id).id);
}

/** The same bases in the order that takes the least driving; the plan itself past seven. */
export function proposeOrder(world: World, query: TripQuery, plan: Plan): Plan {
  const bases = plan.stops.filter((s) => !s.overnight);
  if (bases.length < 2 || bases.length > 7) return plan;
  const between = (a: string, b: string) => {
    const route = drive(world, query, [a, b]);
    const chain = route && splitDrive(world, query, a, b);
    return route && chain ? route.hours * HOUR + chain.length * BED : 1e6;
  };
  const known = new Map<string, number>();
  const cost = (a: string, b: string) => {
    const key = a < b ? `${a} ${b}` : `${b} ${a}`;
    if (!known.has(key)) known.set(key, between(a, b));
    return known.get(key)!;
  };
  let best = bases;
  let least = Infinity;
  for (const order of orders(bases.length)) {
    const route = order.map((i) => bases[i]!);
    const ends = [query.origin, ...route.map((s) => s.id), query.origin];
    const total = ends.slice(1).reduce((sum, id, i) => sum + cost(ends[i]!, id), 0);
    if (total < least - 1e-6) [best, least] = [route, total];
  }
  return fixPlan(world, query, { ...plan, stops: best });
}
