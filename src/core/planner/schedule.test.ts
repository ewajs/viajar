import { describe, expect, it } from 'vitest';
import { NEW_HABITS, type Habits } from '../car.ts';
import type { Plan, Stop } from '../trip.ts';
import { addOwn, setHour, setStart } from './edit.ts';
import { daysOf } from './read.ts';
import { betterStart, scheduleOf } from './schedule.ts';
import { QUERY, WORLD } from './testing.ts';

const habits: Habits = { departure: 9, rest: 0 };
const query = { ...QUERY, maxHours: 14 };
const stop = (more: Partial<Stop> = {}): Stop => ({
  id: 'hills',
  nights: 3,
  trips: [['pond']],
  via: [],
  ...more,
});
const planOf = (more: Partial<Stop> = {}): Plan => ({ stops: [stop(more)], homeVia: [] });
const told = (plan: Plan, index: number, how = habits) => {
  const schedule = scheduleOf(WORLD, query, plan, daysOf(query, plan)[index]!, how);
  return schedule.slots.map((s) => {
    const what = s.own?.text ?? s.meal ?? (s.kind === 'drive' ? `→ ${s.to}` : s.place);
    return `${s.start} ${what} ${s.end}`;
  });
};

describe('a day out', () => {
  it('goes there, eats, visits and comes back', () => {
    expect(told(planOf(), 1)).toEqual(['9 → pond 10', '10 pond 13', '13 → hills 14']);
  });
  it('goes round what has an hour of its own', () => {
    const plan = addOwn(planOf(), { day: 'hills:1', at: 21, hours: 2, text: 'Asado' });
    expect(told(plan, 1).at(-1)).toBe('21 Asado 23');
    // The visit's own hour moves everything before it.
    expect(told(setHour(plan, 'pond', 16), 1)).toEqual([
      '15 → pond 16',
      '16 pond 19',
      '19 → hills 20',
      '21 Asado 23',
    ]);
  });
  it('does what’s booked before what wouldn’t be over by then', () => {
    const plan = addOwn(planOf(), { day: 'hills:1', at: 10, hours: 1, text: 'Masaje' });
    expect(told(plan, 1)).toEqual(['10 Masaje 11', '11 → pond 12', '12 pond 15', '15 → hills 16']);
  });
  it('begins when one says', () => {
    expect(told(setStart(planOf(), 'hills:1', 11), 1)[0]).toBe('11 → pond 12');
  });
});

describe('a day of driving', () => {
  it('says when one gets to each place, with lunch where the hour finds a town', () => {
    // Twelve hours: t1 is four away, so one is there at one o'clock; tea finds t2 at six.
    expect(told(planOf(), 0)).toEqual([
      '9 → t1 13',
      '13 lunch 14',
      '14 → t2 18',
      '18 tea 18.5',
      '18.5 → hills 22.5',
    ]);
  });
  it('goes on with the afternoon after arriving', () => {
    const near: Plan = {
      stops: [stop({ id: 't1', nights: 1, trips: [] }), stop({ arrival: ['pond'] })],
      homeVia: [],
    };
    const day = daysOf(query, near)[1]!;
    const schedule = scheduleOf(WORLD, query, near, day, { ...habits, departure: 6 });
    // Lunch waits for the table at two.
    expect(schedule.arrival).toBe(14);
    expect(schedule.slots.at(-2)).toMatchObject({ kind: 'visit', place: 'pond', start: 16 });
    expect(schedule.end).toBe(20);
  });
  it('counts the rests', () => {
    const { arrival } = scheduleOf(WORLD, query, planOf(), daysOf(query, planOf())[0]!, NEW_HABITS);
    expect(arrival).toBeCloseTo(22.5 + 1.5);
  });
  it('proposes leaving earlier when one would arrive too late', () => {
    const day = daysOf(query, planOf())[0]!;
    const better = betterStart(WORLD, query, planOf(), day, { departure: 11, rest: 0 })!;
    expect(better.start).toBeLessThan(10);
    expect(better.lunch).toBe('t2');
    expect(better.daylight).toBe(true);
    expect(better.arrival).toBeLessThan(23);
    expect(betterStart(WORLD, query, planOf(), day, { departure: 8, rest: 0 })).toBeNull();
  });
});
