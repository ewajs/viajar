/**
 * The days at a stop: what can be seen in one from there, what goes well together, and filling
 * them. A day is the list of places it visits, in order, there and back; an empty one is free.
 */
import { addDays, weekdayOf } from '../dates.ts';
import type { Place } from '../places.ts';
import type { Route } from '../providers.ts';
import type { DayTrip, Stop, TripQuery } from '../trip.ts';
import {
  drivable,
  drive,
  fitOf,
  openInMonth,
  placeOf,
  tooRough,
  tripMonth,
  visitOf,
  visitsOf,
  type Fit,
  type World,
} from './world.ts';

/** The longest day out, visits included, in hours. */
export const DAY_OUT_HOURS = 12.5;
/** A guided tour has to leave from this close to the base, in hours. */
const TOUR_HOURS = 0.75;
/** A visit this long is the day's plan: nothing else goes with it, in hours. */
const WHOLE_DAY = 6;
/** Places in one day, at most. */
const MOST_PLACES = 4;
/** When we fill the days: how long they may get, and how much driving one more place may add. */
const FILL_HOURS = { calm: 7, balanced: 9, full: 11 };
/** Places in one day that we'd fill in: a full day isn't a holiday. */
const FILL_PLACES = { calm: 1, balanced: 2, full: 3 };
/** After a day this long, the next is an easy one, in hours. */
const BIG_DAY = 8;
const EASY_DAY = 6;
const FILL_EXTRA = 0.75;
/** Below this fit, a free day is better. */
const WORTH_GOING = 0.4;

/** What a day out takes. */
export interface Outing {
  /** At the wheel. */
  readonly driveHours: number;
  readonly km: number;
  readonly unpavedKm: number;
  /** All of it, the visits or the tour included. */
  readonly totalHours: number;
}

/** Hours of the visits themselves, one after another from a base. */
export function visitsHours(
  world: World,
  query: TripQuery,
  base: string,
  ids: readonly string[],
): number {
  let sum = 0;
  let at = base;
  for (const id of ids) {
    const visit = visitOf(world, query, id, at);
    sum += visit.hours;
    at = visit.node;
  }
  return sum;
}

/** What a day through these places takes, from a base and back; `null` when there's no road. */
export function outingOf(
  world: World,
  query: TripQuery,
  base: string,
  ids: readonly string[],
): Outing | null {
  const way: Route | null = drive(world, query, [base, ...ids, base]);
  if (!way) return null;
  const visits = visitsHours(world, query, base, ids);
  return {
    driveHours: way.hours,
    km: way.km,
    unpavedKm: way.unpavedKm,
    totalHours: way.hours + visits,
  };
}

/** Whether a day keeps to the traveller's limits and fits in the light. */
const holds = (outing: Outing, query: TripQuery): boolean =>
  outing.driveHours <= query.maxHours + 0.01 &&
  (query.maxKm === null || outing.km <= query.maxKm) &&
  outing.totalHours <= DAY_OUT_HOURS;

/** Why a place isn't offered as a day trip. */
export type NotOffered =
  'days' | 'no-road' | 'far' | 'tour-far' | 'long' | 'gravel' | 'rough' | 'closed';

/** Whether a place makes a day trip from a base, by what the traveller asked for; if not, why. */
export function whyNot(
  world: World,
  query: TripQuery,
  base: string,
  id: string,
): NotOffered | null {
  const place = placeOf(world, id);
  if (!openInMonth(place, tripMonth(query))) return 'closed';
  if (!visitsOf(place).length) return 'days';
  if (!drivable(place, query)) return 'rough';
  const there = drive(world, query, [base, id]);
  if (!there) return 'no-road';
  if (place.tour && there.hours > TOUR_HOURS) return 'tour-far';
  if (!place.tour && there.hours > query.tripHours + 0.01) return 'far';
  if (tooRough(there, query)) return 'gravel';
  const outing = outingOf(world, query, base, [id]);
  return outing && holds(outing, query) ? null : 'long';
}

export interface TripIdea extends Outing {
  readonly id: string;
  readonly fit: Fit;
  readonly bonus: number;
  /** 3: only for who's used to it. */
  readonly effort: 1 | 2 | 3;
}

/** Hours at the wheel against fit: an hour is worth a twentieth of a perfect place. */
const worth = (idea: { fit: Fit; bonus: number }, driveHours: number) =>
  idea.fit.score + idea.bonus - driveHours * 0.05;
/** What our own say of how worth it a place is adds to its fit, up or down. */
const BONUS = 0.12;
const bonusOf = (place: Place): number => ((place.worth ?? 2) - 2) * BONUS;

/** Day trips from a base, best first. */
export function tripIdeas(
  world: World,
  query: TripQuery,
  base: string,
  used: ReadonlySet<string> = new Set(),
): TripIdea[] {
  const ideas: TripIdea[] = [];
  for (const place of world.places.values()) {
    if (place.id === base || used.has(place.id) || place.role === 'stopover') continue;
    if (place.id === query.origin || whyNot(world, query, base, place.id)) continue;
    const outing = outingOf(world, query, base, [place.id])!;
    const { effort } = visitOf(world, query, place.id, base);
    ideas.push({
      id: place.id,
      fit: fitOf(place, query),
      bonus: bonusOf(place),
      effort,
      ...outing,
    });
  }
  return ideas.sort((x, y) => worth(y, y.driveHours) - worth(x, x.driveHours));
}

function permutations<T>(list: readonly T[]): T[][] {
  if (list.length < 2) return [[...list]];
  return list.flatMap((x, i) => permutations(list.toSpliced(i, 1)).map((rest) => [x, ...rest]));
}

/** The same places in the order that drives the least. */
export function shortestDay(
  world: World,
  query: TripQuery,
  base: string,
  ids: readonly string[],
): DayTrip {
  if (ids.length < 2 || ids.length > MOST_PLACES + 1) return ids;
  let best = ids;
  let least = Infinity;
  for (const order of permutations(ids)) {
    const hours = outingOf(world, query, base, order)?.driveHours ?? Infinity;
    if (hours < least - 1e-6) [best, least] = [order, hours];
  }
  return best;
}

export interface JoinIdea extends TripIdea {
  /** What adding it does to the driving. */
  readonly extraHours: number;
}

/** Places that go well in a day that already has some, the least trouble first. */
export function joinIdeas(
  world: World,
  query: TripQuery,
  base: string,
  day: DayTrip,
  used: ReadonlySet<string> = new Set(),
): JoinIdea[] {
  const whole = (id: string) =>
    Boolean(placeOf(world, id).tour) || visitOf(world, query, id, base).hours >= WHOLE_DAY;
  if (!day.length || day.length >= MOST_PLACES || day.some(whole)) return [];
  const now = outingOf(world, query, base, day);
  if (!now) return [];
  return tripIdeas(world, query, base, new Set([...used, ...day]))
    .filter((idea) => !whole(idea.id))
    .flatMap((idea) => {
      const ids = shortestDay(world, query, base, [...day, idea.id]);
      const outing = outingOf(world, query, base, ids);
      if (!outing || !holds(outing, query)) return [];
      return [{ ...idea, ...outing, extraHours: Math.max(0, outing.driveHours - now.driveHours) }];
    })
    .sort((x, y) => worth(y, y.extraHours * 3) - worth(x, x.extraHours * 3));
}

/** How much fits in the day one arrives: something light, close by. */
const ARRIVAL = { hours: 4, driveHours: 1.05, effort: 2 };

/** What one can still do on the day one arrives at a base, best first. */
export const arrivalIdeas = (
  world: World,
  query: TripQuery,
  base: string,
  used: ReadonlySet<string> = new Set(),
): TripIdea[] =>
  tripIdeas(world, query, base, used).filter(
    (i) =>
      i.totalHours - i.driveHours <= ARRIVAL.hours &&
      i.driveHours <= ARRIVAL.driveHours &&
      i.effort <= ARRIVAL.effort,
  );

/** Days at a stop without a drive to it. */
export const fullDays = (stop: Stop): number => Math.max(0, stop.nights - 1);

/** Whether everything in a day opens on that date. */
const opens = (world: World, day: DayTrip, date: string): boolean =>
  day.every((id) => placeOf(world, id).openDays?.includes(weekdayOf(date)) ?? true);

/**
 * Seats the days out on the calendar: spread among the free ones, and on days when what they
 * visit is open, if there are any. What doesn't fit stays at the end.
 */
export function seatDays(world: World, stop: Stop, firstFullDay: string): Stop {
  const out = stop.trips.filter((day) => day.length);
  const count = fullDays(stop);
  if (!out.length || out.length > count) return { ...stop, trips: out };
  const seats: DayTrip[] = Array.from({ length: count }, () => []);
  out.forEach((day, i) => (seats[Math.floor((i * count) / out.length)] = day));
  const date = (i: number) => addDays(firstFullDay, i);
  seats.forEach((day, i) => {
    if (!day.length || opens(world, day, date(i))) return;
    const j = seats.findIndex(
      (other, k) => opens(world, day, date(k)) && opens(world, other, date(i)),
    );
    if (j >= 0) [seats[i], seats[j]] = [seats[j]!, day];
  });
  return { ...stop, trips: trimmed(seats) };
}

/** Without the free days at the end, which go without saying. */
export const trimmed = (days: readonly DayTrip[]): readonly DayTrip[] =>
  days.slice(0, days.findLastIndex((day) => day.length) + 1);

/** Days out that have no day go to free ones before being too many. */
export function squeezeDays(stop: Stop): Stop {
  const count = fullDays(stop);
  const days = stop.trips.slice(0, count);
  for (const day of stop.trips.slice(count)) {
    if (!day.length) continue;
    const free = days.findIndex((d) => !d.length);
    if (free >= 0) days[free] = day;
    else days.push(day);
  }
  return { ...stop, trips: trimmed(days) };
}

/**
 * Fills free days with the best there is around, joining places that are near each other.
 * Days that have something are left alone.
 * @param most How many days out there may be in all.
 * @param only The places to choose from; any, when it's not said.
 */
export function fillDays(
  world: World,
  query: TripQuery,
  stop: Stop,
  firstFullDay: string,
  used: ReadonlySet<string>,
  loved: ReadonlySet<string> = new Set(),
  most = fullDays(stop),
  only?: ReadonlySet<string>,
): Stop {
  const taken = new Set(used);
  const count = fullDays(stop);
  const days = Array.from({ length: count }, (_, i): DayTrip => stop.trips[i] ?? []);
  const best = <T extends TripIdea>(ideas: readonly T[]) =>
    ideas.find((i) => loved.has(i.id)) ??
    // Nobody is sent up a hard climb without having said they like to walk.
    ideas.find(
      (i) =>
        i.fit.score + i.bonus >= WORTH_GOING && (i.effort < 3 || (query.interests.trek ?? 0) >= 2),
    );
  let out = days.filter((day) => day.length).length;
  days.forEach((now, i) => {
    if (now.length || out >= most) return;
    const date = addDays(firstFullDay, i);
    const open = <T extends TripIdea>(ideas: readonly T[]) =>
      ideas.filter((x) => (!only || only.has(x.id)) && opens(world, [x.id], date));
    // After a big day, an easy one; both before and after what's planned already.
    const big = [days[i - 1], days[i + 1]].some(
      (other) =>
        other?.length && (outingOf(world, query, stop.id, other)?.totalHours ?? 0) > BIG_DAY,
    );
    const cap = big && query.pace !== 'full' ? EASY_DAY : Infinity;
    const ideas = open(tripIdeas(world, query, stop.id, taken));
    const first = best(ideas.filter((x) => x.totalHours <= cap)) ?? best(ideas);
    if (!first) return;
    let day: DayTrip = [first.id];
    while (day.length < FILL_PLACES[query.pace]) {
      const next = best(
        open(joinIdeas(world, query, stop.id, day, taken)).filter(
          (x) =>
            x.extraHours <= FILL_EXTRA && x.totalHours <= Math.min(cap, FILL_HOURS[query.pace]),
        ),
      );
      if (!next) break;
      day = shortestDay(world, query, stop.id, [...day, next.id]);
    }
    day.forEach((id) => taken.add(id));
    days[i] = day;
    out++;
  });
  return { ...stop, trips: trimmed(days) };
}
