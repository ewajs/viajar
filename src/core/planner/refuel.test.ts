import { describe, expect, it } from 'vitest';
import { NEW_CAR, type Car } from '../car.ts';
import { createRoadTable, encodeLine } from '../roads.ts';
import type { Station } from '../stations.ts';
import { fuelPlan } from './refuel.ts';
import { place, QUERY, road, visiting } from './testing.ts';

// Due west along 33° S, where a degree is 93.3 km: 1120 km from home to the inn.
const DEGREE = 93.3;
const west = (from: number, to: number) =>
  encodeLine([
    [-33, from],
    [-33, to],
  ]);
const world = {
  places: new Map(
    [
      place('home', { pos: [-33, -56] }),
      place('town', { role: 'stopover', pos: [-33, -61] }),
      place('inn', { pos: [-33, -68] }),
      place('lake', { ...visiting(2), pos: [-33, -70] }),
    ].map((p) => [p.id, p]),
  ),
  table: createRoadTable([
    { ...road('home', 'inn', 12), km: 12 * DEGREE, line: west(-56, -68) },
    { ...road('inn', 'lake', 2), km: 2 * DEGREE, line: west(-68, -70) },
  ]),
};
const query = { ...QUERY, maxHours: 20 };
const plan = { stops: [{ id: 'inn', nights: 2, trips: [['lake']], via: [] }], homeVia: [] };
const at = (lng: number, cng = false): Station => ({ pos: [-33, lng], brand: 'X', cng });
const car = (more: Partial<Car> = {}): Car => ({ ...NEW_CAR, range: 500, ...more });
const stations = [at(-58), at(-60.98, true), at(-64), at(-67.99)];
const [out, trip, back] = ['2026-01-05', '2026-01-06', '2026-01-07'];

describe('fuelPlan', () => {
  it('goes on to the last station within reach, and tells the town', () => {
    const fuel = fuelPlan(world, query, plan, stations, car());
    // 420 km to use; the last one is on arriving, for the lake and the way back.
    const stops = fuel.get(out)!.stops;
    expect(stops.map((s) => Math.round(s.km / DEGREE))).toEqual([2, 5, 8, 12]);
    expect(stops[1]!.near).toBe('town');
    expect(fuel.get(out)!.short).toEqual([]);
  });
  it('carries what’s left into the days after', () => {
    // Enough for the way there: the tank is filled before the lake, or on the way back.
    const far = car({ range: 1300, reserve: 100 });
    const fuel = fuelPlan(world, query, plan, stations, far);
    expect(fuel.get(out)!.stops).toHaveLength(1);
    expect(fuel.get(trip)!.stops).toEqual([]);
    expect(fuel.get(back)!.stops.length).toBeLessThanOrEqual(1);
  });
  it('says when the car can’t make it', () => {
    const fuel = fuelPlan(world, query, plan, stations, car({ range: 300, reserve: 50 }));
    expect(fuel.get(out)!.short.length).toBeGreaterThan(0);
    expect(fuel.get(out)!.short[0]!.km).toBeGreaterThan(250);
  });
  it('with GNC, only counts who sells it', () => {
    const fuel = fuelPlan(world, query, plan, stations, car({ fuel: 'cng', range: 600 }));
    expect(fuel.get(out)!.stops.map((s) => s.station.cng)).toEqual([true]);
  });
  it('fills up at one’s own brands, and says when they don’t reach', () => {
    const shell = (lng: number): Station => ({ ...at(lng), brand: 'Shell' });
    const mixed = [shell(-58), at(-60), at(-62.5), at(-64), shell(-65), at(-67.99)];
    const only = fuelPlan(world, query, plan, mixed, car({ brands: ['Shell'] })).get(out)!;
    // From the Shell at 2° the next is at 9°, out of reach: the last of the others before it, then.
    expect(only.stops.slice(0, 3).map((s) => [s.station.brand, s.other ?? false])).toEqual([
      ['Shell', false],
      ['X', true],
      ['Shell', false],
    ]);
    expect(only.short).toEqual([]);
    const any = fuelPlan(world, query, plan, mixed, car()).get(out)!;
    expect(any.stops.every((s) => !s.other)).toBe(true);
  });
  it('tells long stretches without fuel', () => {
    const fuel = fuelPlan(world, query, plan, [at(-58), at(-59)], car({ range: 3000 }));
    expect(fuel.get(out)!.gaps.map((g) => Math.round(g.km / DEGREE))).toEqual([2, 9]);
  });
});
