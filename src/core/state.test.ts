import { describe, expect, it } from 'vitest';
import { QUERY } from './planner/testing.ts';
import { keepKnown, packTrip, readPlan, unpackTrip, type SharedTrip } from './share.ts';
import { currentTrip, INITIAL, readState, reduce, type State } from './state.ts';

const trip: SharedTrip = {
  name: 'Sierras',
  query: QUERY,
  plan: { stops: [{ id: 'hills', nights: 3, trips: [['pond']], via: [] }], homeVia: ['dome'] },
  loved: ['pond'],
};
const add = (state = INITIAL, id = 'a') => reduce(state, { type: 'add-trip', id, now: 1, trip });

describe('sharing', () => {
  it('survives the way there', () => {
    expect(unpackTrip(packTrip(trip))).toEqual(trip);
  });
  it('reads links and trips from when a day was one place', () => {
    const old = JSON.stringify({
      v: 1,
      ...trip,
      query: { ...QUERY, tripHours: undefined },
      plan: { stops: [{ id: 'hills', nights: 3, trips: ['pond'], via: [] }], homeVia: [] },
    });
    expect(unpackTrip(old)).toMatchObject({
      query: { tripHours: 2.5 },
      plan: { stops: [{ trips: [['pond']] }] },
    });
  });
  it('refuses what isn’t a trip', () => {
    const bad = (change: object) => unpackTrip(JSON.stringify({ v: 1, ...trip, ...change }));
    expect(unpackTrip('hello')).toBeNull();
    expect(bad({ v: 99 })).toBeNull();
    expect(bad({ query: { ...QUERY, start: '2026-02-31' } })).toBeNull();
    expect(bad({ query: { ...QUERY, origin: '<img>' } })).toBeNull();
    expect(bad({ plan: { stops: [{ id: 'x', nights: 1e9 }], homeVia: [] } })).toBeNull();
  });
  it('drops places that no longer exist', () => {
    const kept = keepKnown(trip, (id) => id !== 'pond');
    expect(kept.plan.stops[0]?.trips).toEqual([[]]);
    expect(kept.loved).toEqual([]);
  });
});

describe('the notebook', () => {
  const note = {
    type: 'set-note',
    place: 'hills',
    note: { stay: 'Posada', booked: true },
  } as const;
  it('stays when the plan changes, and goes when it’s emptied', () => {
    const noted = reduce(add(), note);
    const moved = reduce(noted, { type: 'set-plan', now: 2, plan: { stops: [], homeVia: [] } });
    expect(currentTrip(moved)?.notes).toEqual({ hills: { stay: 'Posada', booked: true } });
    const empty = { ...note, note: { stay: '', booked: false } };
    expect(currentTrip(reduce(noted, empty))?.notes).toEqual({});
  });
  it('dates a change of price', () => {
    const priced = reduce(add(), {
      type: 'set-budget',
      budget: { fuelPrice: 1500 },
      today: '2026-01-05',
    });
    expect(currentTrip(priced)?.budget).toMatchObject({ fuelPrice: 1500, updated: '2026-01-05' });
  });
  it('travels in a link only when it’s put there', () => {
    const { notes, budget, ...plain } = currentTrip(reduce(add(), note))!;
    expect(unpackTrip(packTrip(plain))).not.toHaveProperty('notes');
    expect(unpackTrip(packTrip({ ...plain, notes, budget }))).toMatchObject({ notes, budget });
  });
  it('is empty in trips saved before it existed', () => {
    const old = { id: 'a', updated: 1, ...trip };
    expect(readState({ trips: [old] }).trips[0]).toMatchObject({ notes: {} });
  });
});

describe('reduce', () => {
  it('adds a trip next to the others, never over them', () => {
    const two = add(add(), 'b');
    expect(two.trips.map((t) => t.id)).toEqual(['b', 'a']);
    expect(currentTrip(two)?.id).toBe('b');
  });
  it('changes only the open trip', () => {
    const two = add(add(), 'b');
    const next = reduce(two, { type: 'set-plan', now: 2, plan: { stops: [], homeVia: [] } });
    expect(next.trips[0]?.plan.stops).toEqual([]);
    expect(next.trips[1]).toBe(two.trips[1]);
  });
  it('marks places in the open trip, or for the next one', () => {
    const heart = { type: 'toggle-loved', place: 'peaks' } as const;
    expect(currentTrip(reduce(add(), heart))?.loved).toEqual(['pond', 'peaks']);
    expect(reduce(INITIAL, heart).wishlist).toEqual(['peaks']);
    expect(reduce(reduce(INITIAL, heart), heart).wishlist).toEqual([]);
  });
  it('keeps what one surely wants apart from what one might', () => {
    const wish = (state: State, wish: 'yes' | 'maybe' | null) =>
      reduce(state, { type: 'set-wish', place: 'dome', wish });
    const maybe = wish(add(), 'maybe');
    expect(currentTrip(maybe)).toMatchObject({ loved: ['pond'], maybe: ['dome'] });
    const yes = wish(maybe, 'yes');
    expect(currentTrip(yes)).toMatchObject({ loved: ['pond', 'dome'], maybe: [] });
    expect(currentTrip(wish(yes, null))).toMatchObject({ loved: ['pond'], maybe: [] });
  });
  it('closes a trip that’s deleted', () => {
    expect(reduce(add(), { type: 'delete-trip', id: 'a' })).toEqual(INITIAL);
  });
});

describe('readState', () => {
  it('keeps a day’s hours, and what the traveller wrote in it', () => {
    const plan = {
      stops: [{ id: 'peaks', nights: 2, trips: [['dome']], arrival: ['pond'], via: [] }],
      homeVia: [],
      hours: { dome: 10.5 },
      starts: { 'peaks:0': 8 },
      own: [{ day: 'peaks:1', at: 21, hours: 2, text: 'Asado' }],
    };
    expect(readPlan(JSON.parse(JSON.stringify(plan)))).toEqual(plan);
    // What's not an hour, or not a day, is left out.
    const odd = { ...plan, hours: { dome: 'late' }, starts: { x: 99 }, own: [{ at: 3 }] };
    const { stops, homeVia } = plan;
    expect(readPlan(odd)).toEqual({ stops, homeVia });
  });
  it('reads what was saved', () => {
    const state = reduce({ ...add(), wishlist: ['dome'] }, { type: 'set-draft', query: QUERY });
    expect(readState(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });
  it('loses only the trip that’s broken', () => {
    const state = add(add(), 'b');
    const saved = { ...state, trips: [{ ...state.trips[0], query: null }, state.trips[1]] };
    expect(readState(saved).trips.map((t) => t.id)).toEqual(['a']);
    expect(readState(saved).current).toBeNull();
  });
  it('starts afresh from anything else', () => {
    expect(readState('x')).toEqual(INITIAL);
    expect(readState(null)).toEqual(INITIAL);
  });
});
