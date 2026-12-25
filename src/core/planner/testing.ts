/** A small made-up country for the planner's tests. Not part of the app. */
import type { Activity, Place } from '../places.ts';
import { createRoadTable, type RoadLeg } from '../roads.ts';
import type { TripQuery } from '../trip.ts';
import type { World } from './world.ts';

export function place(id: string, more: Partial<Place> = {}): Place {
  return {
    id,
    province: 'mendoza',
    name: { es: id, en: id },
    role: 'stay',
    pos: [-33, -68],
    tags: ['mountain'],
    nights: 3,
    appeal: { nature: 3 },
    crowd: [2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2],
    access: 'paved',
    car: 'no',
    ...more,
  };
}

/** A place one visits, and how long what one does there takes. */
export const visiting = (hours: number, more: Partial<Activity> = {}) => ({
  role: 'visit' as const,
  plans: [{ id: 'visit', what: { es: 'Verlo', en: 'See it' }, hours, effort: 1 as const, ...more }],
});

export const road = (a: string, b: string, hours: number, unpavedKm = 0): RoadLeg => ({
  a,
  b,
  hours,
  km: hours * 90,
  unpavedKm,
  line: '',
});

/**
 * Home, then a road west with a town every four hours, the hills (two bases an hour apart
 * from their sights) and the mountains:
 *
 *     home ─4─ t1 ─4─ t2 ─4─ hills ─5─ peaks
 *                             └1─ pond  ├1─ glacier (30 km of gravel)
 *                                       └1─ dome (opens at weekends)
 */
export const WORLD: World = (() => {
  const visit = visiting(3);
  const places = [
    place('home', { appeal: {} }),
    place('t1', { role: 'stopover', appeal: {} }),
    place('t2', { role: 'stopover', appeal: {} }),
    place('hills', { appeal: { nature: 4, water: 3 } }),
    place('pond', { ...visit, appeal: { water: 5, nature: 4 } }),
    place('peaks', { appeal: { nature: 5, trek: 5 } }),
    place('glacier', { ...visit, appeal: { nature: 5 } }),
    place('dome', { ...visit, appeal: { sky: 5, nature: 3 }, openDays: [0, 6] }),
    place('island', { appeal: { nature: 5 } }),
  ].map(({ nights, ...p }) => (p.role === 'stay' && nights ? { ...p, nights } : (p as Place)));
  return {
    places: new Map(places.map((p) => [p.id, p])),
    table: createRoadTable([
      road('home', 't1', 4),
      road('t1', 't2', 4),
      road('t2', 'hills', 4),
      road('hills', 'pond', 1),
      road('hills', 'peaks', 5),
      road('peaks', 'glacier', 1, 30),
      road('peaks', 'dome', 1),
    ]),
  };
})();

/** Ten nights from Monday 5 January 2026, up to eight hours a day. */
export const QUERY: TripQuery = {
  origin: 'home',
  start: '2026-01-05',
  end: '2026-01-15',
  regions: [],
  maxHours: 8,
  maxKm: null,
  tripHours: 2.5,
  bases: 2,
  gravel: 'avoid',
  pace: 'balanced',
  interests: { nature: 3, trek: 1 },
};
