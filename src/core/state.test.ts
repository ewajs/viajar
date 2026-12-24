import { describe, expect, it } from 'vitest';
import { QUERY } from './planner/testing.ts';
import { keepKnown, packTrip, unpackTrip, type SharedTrip } from './share.ts';
import { currentTrip, INITIAL, readState, reduce } from './state.ts';

const trip: SharedTrip = {
  name: 'Sierras',
  query: QUERY,
  plan: { stops: [{ id: 'hills', nights: 3, trips: ['pond'], via: [] }], homeVia: ['dome'] },
  loved: ['pond'],
};
const add = (state = INITIAL, id = 'a') => reduce(state, { type: 'add-trip', id, now: 1, trip });

describe('sharing', () => {
  it('survives the way there', () => {
    expect(unpackTrip(packTrip(trip))).toEqual(trip);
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
    expect(kept.plan.stops[0]?.trips).toEqual([]);
    expect(kept.loved).toEqual([]);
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
  it('closes a trip that’s deleted', () => {
    expect(reduce(add(), { type: 'delete-trip', id: 'a' })).toEqual(INITIAL);
  });
});

describe('readState', () => {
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
