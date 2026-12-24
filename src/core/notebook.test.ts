import { describe, expect, it } from 'vitest';
import { cleanNote, costsOf, NEW_BUDGET, placesOf, readBudget, readNotes } from './notebook.ts';
import { QUERY, WORLD } from './planner/testing.ts';
import type { Plan } from './trip.ts';

const plan: Plan = {
  stops: [
    { id: 't2', nights: 1, trips: [], via: [], overnight: true },
    { id: 'hills', nights: 3, trips: [['pond']], via: [] },
    { id: 't2', nights: 1, trips: [], via: [], overnight: true },
  ],
  homeVia: [],
};

describe('notes', () => {
  it('keep only what’s filled in', () => {
    expect(cleanNote({ stay: 'Posada', ref: '', booked: false, cost: 0 })).toEqual({
      stay: 'Posada',
    });
    expect(cleanNote({ text: '' })).toBeNull();
  });
  it('read what was saved and nothing else', () => {
    const raw = { hills: { booked: true, cost: 5, evil: 1 }, '<b>': { text: 'x' }, pond: 'x' };
    expect(readNotes(raw)).toEqual({ hills: { booked: true, cost: 5 } });
    expect(
      readBudget({ people: -3, consumption: 'x', extras: [{ label: 'Kayak', amount: 9 }] }),
    ).toEqual({ ...NEW_BUDGET, extras: [{ label: 'Kayak', amount: 9 }] });
  });
});

describe('costsOf', () => {
  it('counts a town slept in twice once', () => {
    expect(placesOf(plan)).toEqual({ stays: ['t2', 'hills'], visits: ['pond'] });
  });
  it('adds everything up and says what’s missing', () => {
    const notes = { hills: { cost: 300 }, pond: { cost: 20 } };
    const budget = { ...NEW_BUDGET, consumption: 10, perDay: 10, tolls: 5, extras: [] };
    const before = costsOf(WORLD, QUERY, plan, notes, budget);
    expect(before).toMatchObject({ stays: 300, visits: 20, daily: 60, staysMissing: 1 });
    expect(before.fuelMissing).toBe(true);
    // 24 hours between stops and 2 to the pond, at 90 km each: 234 litres.
    const after = costsOf(WORLD, QUERY, plan, notes, { ...budget, fuelPrice: 2 });
    expect(after.fuel).toBeCloseTo(468);
    expect(after.total).toBeCloseTo(300 + 20 + 60 + 5 + 468);
    expect(after.perPerson).toBeCloseTo(after.total / 2);
  });
});
