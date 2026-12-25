import { describe, expect, it } from 'vitest';
import { kmBetween, measureLine, nearby } from './nearby.ts';
import { place, QUERY, road } from './planner/testing.ts';
import { createRoadTable, encodeLine } from './roads.ts';
import type { LatLng } from './providers.ts';
import { readStations } from './stations.ts';

// A road due west along 33° S: a degree is 93 km.
const DEGREE = 93.3;
const line = encodeLine([
  [-33, -60],
  [-33, -62],
  [-33, -64],
]);
const visit = { role: 'visit' as const, hours: 2 };
const world = {
  places: new Map(
    [
      place('home', { pos: [-33, -60] }),
      place('inn', { pos: [-33, -64] }),
      place('village', { role: 'stopover', pos: [-33.05, -62] }),
      place('lake', { ...visit, pos: [-33.15, -63] }),
      place('behind', { ...visit, pos: [-33, -60.5] }),
      place('canyon', { ...visit, pos: [-34.5, -63] }),
    ].map((p) => [p.id, p]),
  ),
  table: createRoadTable([{ ...road('home', 'inn', 4), km: 4 * DEGREE, line }]),
};
const trip = {
  query: QUERY,
  plan: { stops: [{ id: 'inn', nights: 2, trips: [], via: [] }], homeVia: [] },
};
const spots: LatLng[] = [
  [-33, -60.2],
  [-33.01, -61.5],
  [-33.01, -61.52],
  [-33, -63.9],
  [-33.4, -62],
];
const stations = spots.map((pos) => ({ pos, brand: '', cng: false }));
const at: LatLng = [-33.01, -61];

describe('measureLine', () => {
  it('finds where a point falls, and how far aside', () => {
    const on = measureLine([
      [-33, -60],
      [-33, -64],
    ]).find([-33.1, -61])!;
    expect(on.along).toBeCloseTo(DEGREE, 0);
    expect(on.aside).toBeCloseTo(11.1, 0);
    expect(kmBetween([-33, -60], [-33, -61])).toBeCloseTo(DEGREE, 0);
  });
});

describe('nearby', () => {
  it('looks ahead on today’s drive: not behind, not far aside', () => {
    const near = nearby(world, at, stations, trip, QUERY.start);
    expect(near.drive?.leg.to).toBe('inn');
    expect(near.drive?.leftKm).toBeCloseTo(3 * DEGREE, 0);
    expect(near.drive?.leftHours).toBeCloseTo(3, 1);
    // Two stations in one town are one stop; the one 44 km off the road isn't there.
    expect(near.fuel.map(({ km }) => Math.round((km / DEGREE) * 10) / 10)).toEqual([0.5, 2.9]);
    expect(near.towns.map((p) => p.id)).toEqual(['village', 'inn']);
    expect(near.sights.map((p) => p.id)).toEqual(['lake', 'inn']);
  });
  it('turns round on the way back', () => {
    const back = nearby(world, at, stations, trip, '2026-01-07');
    expect(back.drive?.leg.to).toBe('home');
    expect(back.sights[0]?.id).toBe('behind');
    // Or when the traveller says so.
    expect(nearby(world, at, stations, trip, QUERY.start, 1).drive?.leg.to).toBe('home');
  });
  it('looks all around when it’s on no drive', () => {
    const lost = nearby(world, [-34.4, -63], stations, trip, QUERY.start);
    expect(lost.drive).toBeNull();
    expect(lost.sights[0]?.id).toBe('canyon');
    expect(lost.fuel).toHaveLength(3);
  });
  it('unpacks the stations', () => {
    expect(readStations({ date: '', brands: ['', 'YPF'], points: [-330000, -602000, 3] })).toEqual([
      { pos: [-33, -60.2], brand: 'YPF', cng: true },
    ]);
  });
});
