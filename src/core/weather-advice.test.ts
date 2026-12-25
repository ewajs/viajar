import { describe, expect, it } from 'vitest';
import { place, QUERY, road, visiting } from './planner/testing.ts';
import type { DayForecast } from './providers.ts';
import { createRoadTable } from './roads.ts';
import { placesToWatch, rainPlan, swapDays, warningsOf } from './weather-advice.ts';

const visit = visiting(2);
const world = {
  places: new Map(
    [
      place('home'),
      place('inn'),
      place('lake', visit),
      place('museum', { ...visit, good: ['rain'], appeal: { culture: 4 } }),
      place('falls', visit),
    ].map((p) => [p.id, p]),
  ),
  table: createRoadTable([
    road('home', 'inn', 3),
    road('inn', 'lake', 1),
    road('inn', 'museum', 0.5),
    road('inn', 'falls', 1),
  ]),
};
// Arriving on Monday 5; full days on the 6th, 7th and 8th.
const plan = {
  stops: [{ id: 'inn', nights: 4, trips: [['lake'], [], ['falls']], via: [] }],
  homeVia: [],
};
const day = (date: string, more: Partial<DayForecast> = {}): DayForecast => ({
  date,
  high: 25,
  low: 12,
  rainChance: 10,
  gusts: 30,
  sky: 'clear',
  ...more,
});

describe('warningsOf', () => {
  it('tells what matters at the wheel', () => {
    expect(warningsOf(day('2026-01-06'))).toEqual([]);
    expect(warningsOf(day('2026-01-06', { gusts: 85, sky: 'storm' }))).toEqual(['storm', 'wind']);
  });
});

describe('rainPlan', () => {
  const wetOn = (wet: string) => (_: string, date: string) =>
    day(date, date === wet ? { rainChance: 90, sky: 'rain' } : {});
  it('has nothing to say on a dry day, or when nobody knows', () => {
    expect(rainPlan(world, QUERY, plan, '2026-01-06', '2026-01-05', wetOn('x'))).toBeNull();
    expect(rainPlan(world, QUERY, plan, '2026-01-06', '2026-01-05', () => undefined)).toBeNull();
  });
  it('trades with a drier day, and knows what’s good under rain', () => {
    const found = rainPlan(world, QUERY, plan, '2026-01-06', '2026-01-05', wetOn('2026-01-06'));
    expect(found).toEqual({
      swap: { stop: 0, a: 0, b: 1, date: '2026-01-07' },
      indoors: ['museum'],
    });
    expect(swapDays(plan, 0, 0, 1).stops[0]!.trips).toEqual([[], ['lake'], ['falls']]);
  });
  it('doesn’t trade one outdoor day for another, nor mind a museum getting wet', () => {
    const [stop] = plan.stops;
    const with_ = (...trips: string[][]) => ({ ...plan, stops: [{ ...stop!, trips }] });
    const ask = (p: ReturnType<typeof with_>) =>
      rainPlan(world, QUERY, p, '2026-01-06', '2026-01-05', wetOn('2026-01-06'));
    expect(ask(with_(['lake'], ['falls']))?.swap).toMatchObject({ b: 2 });
    expect(ask(with_(['lake'], ['museum']))?.swap).toMatchObject({ b: 1 });
    expect(ask(with_(['museum'], ['falls']))).toBeNull();
  });
  it('never trades with a day that’s gone', () => {
    const found = rainPlan(world, QUERY, plan, '2026-01-08', '2026-01-08', wetOn('2026-01-08'));
    expect(found?.swap).toBeNull();
  });
});

describe('placesToWatch', () => {
  it('asks only for the days in sight, and each place once', () => {
    expect(placesToWatch(QUERY, plan, '2026-01-08')).toEqual(['falls', 'inn', 'home']);
    expect(placesToWatch(QUERY, plan, '2025-10-01')).toEqual([]);
  });
});
