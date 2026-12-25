import { expect, it } from 'vitest';
import type { Activity, Place } from '../places.ts';
import { createRoadTable } from '../roads.ts';
import { tripIdeas } from './days.ts';
import { ANY, filterIdeas, isFiltering, type IdeaFilter } from './filter.ts';
import { place, QUERY, road } from './testing.ts';

const visit = (
  id: string,
  hours: number,
  more: Partial<Place> = {},
  plan: Partial<Activity> = {},
) =>
  place(id, {
    role: 'visit',
    kind: 'river',
    worth: 2,
    plans: [{ id: 'do', what: { es: id, en: id }, hours, effort: 1, ...plan }],
    appeal: { nature: 4 },
    ...more,
  });
const world = {
  places: new Map(
    [
      place('home'),
      place('inn'),
      visit('pool', 3, { good: ['swim', 'kids'] }),
      visit('museum', 2, { kind: 'museum', good: ['rain'], appeal: { culture: 4 } }),
      visit('summit', 7, { kind: 'peak', worth: 3 }, { effort: 3 }),
    ].map((p) => [p.id, p]),
  ),
  table: createRoadTable([
    road('home', 'inn', 4),
    road('inn', 'pool', 0.2),
    road('inn', 'museum', 0.9),
    road('inn', 'summit', 1.5),
  ]),
};
const query = { ...QUERY, interests: {} };
const ids = (filter: Partial<IdeaFilter>) =>
  filterIdeas(world, query, 'inn', tripIdeas(world, query, 'inn'), { ...ANY, ...filter }).map(
    (i) => i.id,
  );

it('narrows by distance, kind, length and who it suits', () => {
  expect(ids({}).sort()).toEqual(['museum', 'pool', 'summit']);
  expect(ids({ within: 0.5 })).toEqual(['pool']);
  expect(ids({ within: 1, sort: 'near' })).toEqual(['pool', 'museum']);
  expect(ids({ kind: 'peak' })).toEqual(['summit']);
  expect(ids({ length: 'short' })).toEqual(['museum']);
  expect(ids({ length: 'day' })).toEqual(['summit']);
  expect(ids({ suits: 'best' })).toEqual(['summit']);
  expect(ids({ suits: 'swim' })).toEqual(['pool']);
  expect(ids({ suits: 'rain' })).toEqual(['museum']);
  expect(ids({ suits: 'easy' }).sort()).toEqual(['museum', 'pool']);
  expect(ids({ within: 0.5, kind: 'peak' })).toEqual([]);
});

it('knows when something is being left out', () => {
  expect(isFiltering(ANY)).toBe(false);
  expect(isFiltering({ ...ANY, sort: 'near' })).toBe(false);
  expect(isFiltering({ ...ANY, within: 1 })).toBe(true);
});
