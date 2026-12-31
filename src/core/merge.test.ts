import { describe, expect, it } from 'vitest';
import { nightsBetween } from './dates.ts';
import { mergeList, mergeTrips, same } from './merge.ts';
import { NEW_BUDGET } from './notebook.ts';
import {
  addStop,
  addTrip,
  fixPlan,
  moveStop,
  removeStop,
  removeVisit,
  setNights,
} from './planner/edit.ts';
import { QUERY, WORLD } from './planner/testing.ts';
import { packTrip, unpackTrip, type SharedTrip } from './share.ts';
import type { Plan } from './trip.ts';

const clean = (trip: SharedTrip) => unpackTrip(packTrip(trip))!;
const plan = fixPlan(WORLD, QUERY, {
  stops: ['hills', 'peaks'].map((id) => ({ id, nights: 3, trips: [], via: [] })),
  homeVia: [],
});
const base = clean({
  name: 'Sierras',
  query: QUERY,
  plan,
  loved: ['pond'],
  notes: { hills: { stay: 'Posada', booked: true } },
  budget: NEW_BUDGET,
});
const having = (change: Partial<SharedTrip>) => clean({ ...base, ...change });
const planned = (edit: (plan: Plan) => Plan) => having({ plan: edit(base.plan) });
const merge = (mine: SharedTrip, theirs: SharedTrip) => mergeTrips(WORLD, base, mine, theirs);
const at = (id: string, trip: SharedTrip) => trip.plan.stops.findIndex((s) => s.id === id);
const visits = (trip: SharedTrip) =>
  trip.plan.stops.flatMap((s) => [...s.trips.flat(), ...(s.arrival ?? []), ...s.via]);

describe('lists', () => {
  const list = (...all: [string, string, string]) =>
    mergeList(...(all.map((x) => [...x]) as [string[], string[], string[]])).join('');
  it('keeps what either added and drops what either took out', () => {
    expect(list('abc', 'abxc', 'bcy')).toBe('bxcy');
    expect(list('', 'a', 'b')).toHaveLength(2);
    expect(list('abc', '', 'abcd')).toBe('d');
  });
  it('follows whoever changed the order', () => {
    expect(list('abc', 'cab', 'abcd')).toBe('cdab');
    expect(list('abc', 'abcd', 'cab')).toBe('cdab');
    expect(list('abc', 'cba', 'bac')).toBe('cba');
  });
});

describe('merging a trip', () => {
  it('leaves alone what only one changed', () => {
    const mine = having({ name: 'Mío' });
    expect(merge(mine, base)).toBe(mine);
    expect(merge(base, mine)).toBe(mine);
  });
  it('keeps both sets of changes when they’re about different things', () => {
    const mine = planned((p) => addTrip(WORLD, QUERY, p, at('hills', base), 'pond'));
    const theirs = having({
      name: 'Nuestro',
      loved: ['pond', 'dome'],
      notes: { ...base.notes, peaks: { stay: 'Refugio' } },
      budget: { ...NEW_BUDGET, people: 4 },
      query: { ...QUERY, interests: { ...QUERY.interests, sky: 2 } },
    });
    const both = merge(mine, theirs);
    expect(both).toEqual({ ...theirs, plan: mine.plan });
    expect(merge(theirs, mine)).toEqual(both);
  });
  it('keeps days out added at different stops', () => {
    const both = merge(
      planned((p) => addTrip(WORLD, QUERY, p, at('hills', base), 'pond')),
      planned((p) => addTrip(WORLD, QUERY, p, at('peaks', base), 'dome')),
    );
    expect(visits(both).toSorted()).toEqual(['dome', 'pond']);
  });
  it('leaves a night too many to whoever added it', () => {
    const mine = planned((p) => setNights(p, at('hills', base), 9));
    const theirs = having({ name: 'Nuestro', loved: ['pond', 'dome'] });
    expect(merge(mine, theirs).plan).toEqual(mine.plan);
    expect(merge(theirs, mine).plan).toEqual(mine.plan);
  });
  it('takes the last one on the same thing', () => {
    const [mine, theirs] = [having({ name: 'A' }), having({ name: 'B' })];
    expect(merge(mine, theirs).name).toBe('A');
    expect(merge(theirs, mine).name).toBe('B');
  });
  it('keeps the two dates of whoever changed them, never one of each', () => {
    const mine = having({ query: { ...QUERY, start: '2026-02-01', end: '2026-02-11' } });
    const theirs = having({ query: { ...QUERY, end: '2026-01-20' } });
    expect(merge(mine, theirs).query).toEqual(mine.query);
  });
  it('merges a booking field by field, and one can still be deleted', () => {
    const mine = having({ notes: { hills: { stay: 'Posada', booked: true, ref: 'X1' } } });
    const theirs = having({ notes: { hills: { stay: 'Hotel', booked: true } } });
    expect(merge(mine, theirs).notes).toEqual({
      hills: { stay: 'Hotel', booked: true, ref: 'X1' },
    });
    expect(merge(having({ notes: {} }), having({ name: 'B' })).notes).toEqual({});
  });
  it('one’s “maybe” and the other’s “yes” are one answer', () => {
    const both = merge(having({ loved: [], maybe: ['pond'] }), having({ loved: ['pond', 'dome'] }));
    expect(both).toMatchObject({ loved: ['dome'], maybe: ['pond'] });
  });
  it('visits a place once when each put it on a different day', () => {
    const on = (day: number) =>
      planned((p) => addTrip(WORLD, QUERY, p, at('peaks', base), 'glacier', day));
    const both = merge(on(0), on(1));
    expect(visits(both)).toEqual(['glacier']);
    expect(both.plan).toEqual(on(0).plan);
  });
});

describe('a merged plan holds', () => {
  /** The same numbers every time (mulberry32). */
  const random = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const change = (trip: SharedTrip, next: () => number): SharedTrip => {
    const one = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)]!;
    const places = ['hills', 'peaks', 't1', 't2'];
    const sights = ['pond', 'glacier', 'dome'];
    const { query, plan: p } = trip;
    const index = Math.floor(next() * p.stops.length);
    const edits: (() => Plan)[] = [
      () => addStop(WORLD, query, p, one(places)),
      () => (p.stops.length > 1 ? removeStop(WORLD, query, p, index) : p),
      () => moveStop(WORLD, query, p, one(places), Math.floor(next() * 3)),
      () => setNights(p, index, 1 + Math.floor(next() * 5)),
      () => (p.stops.length ? addTrip(WORLD, query, p, index, one(sights)) : p),
      () => removeVisit(p, one(sights)),
    ];
    if (next() < 0.1) {
      const shorter = { ...query, end: '2026-01-12' };
      return clean({ ...trip, query: shorter, plan: fixPlan(WORLD, shorter, p) });
    }
    return clean({ ...trip, plan: one(edits)() });
  };
  it('whatever the two did', () => {
    for (let seed = 0; seed < 2000; seed++) {
      const next = random(seed);
      const edited = () => {
        let trip = base;
        for (let n = 0; n < 1 + next() * 4; n++) trip = change(trip, next);
        return trip;
      };
      const [mine, theirs] = [edited(), edited()];
      const both = merge(mine, theirs);
      expect(same(clean(both), both), `seed ${seed}: it can be read back`).toBe(true);
      const seen = visits(both);
      expect(new Set(seen).size, `seed ${seed}: nothing twice`).toBe(seen.length);
      const nights = (t: SharedTrip) => t.plan.stops.reduce((sum, s) => sum + s.nights, 0);
      const most = nightsBetween(both.query.start, both.query.end);
      if (nights(mine) <= most && nights(theirs) <= most)
        expect(nights(both), `seed ${seed}: it fits`).toBeLessThanOrEqual(
          Math.max(most, both.plan.stops.length),
        );
      if (![mine, theirs].some((x) => same(x.plan, both.plan)))
        for (const stop of both.plan.stops)
          expect(stop.trips.length, `seed ${seed}: a day for each`).toBeLessThan(stop.nights || 1);
      // Whoever gets it next has nothing left to change.
      expect(mergeTrips(WORLD, theirs, both, theirs)).toBe(both);
    }
  });
});
