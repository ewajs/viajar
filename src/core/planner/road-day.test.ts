import { expect, it } from 'vitest';
import { NEW_HABITS } from '../car.ts';
import { legsOf } from './read.ts';
import { roadDay } from './road-day.ts';
import { QUERY, WORLD } from './testing.ts';

it('leaves time to rest before sunset, and says when one arrives', () => {
  const plan = { stops: [{ id: 't2', nights: 1, trips: [], via: [] }], homeVia: [] };
  const [leg] = legsOf(WORLD, QUERY, plan);
  // Eight hours at the wheel and four rests of a quarter of an hour.
  const day = roadDay(WORLD, QUERY, leg!, '2026-01-05', NEW_HABITS);
  expect(day.sunset! - day.leaveBy!).toBeCloseTo(9);
  expect(day.arrival).toBeCloseTo(18);
  const hurried = roadDay(WORLD, QUERY, leg!, '2026-01-05', { departure: 7, rest: 0 });
  expect(hurried.arrival).toBeCloseTo(15);
});
