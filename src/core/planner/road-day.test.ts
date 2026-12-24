import { describe, expect, it } from 'vitest';
import { createRoadTable, encodeLine } from '../roads.ts';
import { legsOf } from './read.ts';
import { roadDay } from './road-day.ts';
import { place, QUERY, road } from './testing.ts';

const west = (from: number, to: number) =>
  encodeLine([
    [-33, from],
    [-33, to],
  ]);
const world = {
  places: new Map(
    [
      place('home', { pos: [-33, -60] }),
      place('inn', { pos: [-33, -64] }),
      place('far', { pos: [-33, -68] }),
    ].map((p) => [p.id, p]),
  ),
  table: createRoadTable([
    { ...road('home', 'inn', 4), line: west(-60, -64), fuel: [2, 100, 355] },
    // Written from the other end.
    { ...road('far', 'inn', 4), line: west(-68, -64), fuel: [0, 20] },
  ]),
};
const plan = { stops: [{ id: 'far', nights: 2, trips: [], via: [] }], homeVia: [] };

describe('roadDay', () => {
  const [out, back] = legsOf(world, QUERY, plan);
  it('finds the stretches without fuel, across legs and both ways', () => {
    expect(roadDay(world, QUERY, out!, '2026-01-05').gaps).toMatchObject([
      { fromKm: 100, km: 255 },
      { fromKm: 355, km: 345, near: 'inn' },
    ]);
    expect(roadDay(world, QUERY, back!, '2026-01-07').gaps).toMatchObject([
      { fromKm: 20, km: 345 },
      { fromKm: 365, km: 255 },
    ]);
  });
  it('leaves time to rest before sunset', () => {
    const { leaveBy, sunset } = roadDay(world, QUERY, out!, '2026-01-05');
    expect(sunset! - leaveBy!).toBeCloseTo(9);
  });
});
