import { expect, it } from 'vitest';
import { createRoadTable } from '../roads.ts';
import type { Plan } from '../trip.ts';
import { arrangeDays, nearestStop, pending, suggestDay } from './arrange.ts';
import { place, QUERY, road } from './testing.ts';

const visit = { role: 'visit' as const, hours: 3 };
const world = {
  places: new Map(
    [
      place('home'),
      place('north'),
      place('south'),
      place('falls', visit),
      place('lake', visit),
      place('museum', { ...visit, openDays: [3] }),
      place('cave', visit),
      place('hill', { ...visit, appeal: {} }),
    ].map((p) => [p.id, p]),
  ),
  table: createRoadTable([
    road('home', 'north', 4),
    road('north', 'south', 3),
    road('north', 'falls', 0.5),
    road('north', 'lake', 1),
    road('north', 'museum', 0.2),
    road('south', 'cave', 0.5),
    road('south', 'hill', 0.5),
    road('lake', 'south', 2.2),
  ]),
};
// Arriving on Monday 5: full days on the 6th, 7th (Wednesday) and 8th; and one in the south.
const plan: Plan = {
  stops: [
    { id: 'north', nights: 4, trips: [['falls']], via: [] },
    { id: 'south', nights: 2, trips: [], via: [] },
  ],
  homeVia: [],
};

it('gives each wish a day where it’s nearest, the sure ones first', () => {
  const calm = { ...QUERY, pace: 'calm' } as const;
  const wishes = { yes: ['lake', 'museum', 'hill'], maybe: ['cave', 'falls'] };
  const { stops } = arrangeDays(world, calm, plan, wishes);
  expect([...stops[0]!.trips.flat()].sort()).toEqual(['falls', 'lake', 'museum']);
  // The museum only opens on Wednesdays.
  expect(stops[0]!.trips[1]).toEqual(['museum']);
  // Its appeal is none, but it was asked for; the cave finds no other day.
  expect(stops[1]!.trips).toEqual([['hill']]);
  expect(pending({ ...plan, stops }, wishes)).toEqual(['cave']);
});

it('leaves what has an hour of its own where it is', () => {
  const booked = { ...plan, hours: { falls: 10 } };
  const { stops } = arrangeDays(world, QUERY, booked, { yes: ['lake'], maybe: [] });
  expect(stops[0]!.trips[0]).toEqual(['falls']);
  expect(stops[0]!.trips.flat()).toContain('lake');
});

it('knows when there’s nowhere to go from', () => {
  expect(nearestStop(world, QUERY, plan, 'cave')).toBe(1);
  expect(nearestStop(world, { ...QUERY, tripHours: 0.3 }, plan, 'cave')).toBe(-1);
});

it('suggests one day at a time, wishes first, and something else each time', () => {
  const wishes = { yes: ['lake'], maybe: [] };
  const ask = (seen: string[]) =>
    suggestDay(world, { ...QUERY, pace: 'calm' }, plan, 0, 1, '2026-01-07', wishes, seen)?.stops[0]!
      .trips;
  expect(ask([])).toEqual([['falls'], ['lake']]);
  expect(ask(['lake'])).toEqual([['falls'], ['museum']]);
  // The rest is taken, or too far.
  expect(ask(['lake', 'museum', 'cave', 'hill'])).toBeUndefined();
});

it('suggests something light for the day one arrives', () => {
  const free = { ...plan, stops: plan.stops.map((s) => ({ ...s, trips: [] })) };
  const next = suggestDay(world, QUERY, free, 0, -1, '2026-01-05', { yes: ['lake'], maybe: [] });
  // The lake is too far for an afternoon, and the museum is closed on Mondays.
  expect(next?.stops[0]!.arrival).toEqual(['falls']);
});
