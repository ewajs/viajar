import { expect, it } from 'vitest';
import { picturesToKeep } from './offline.ts';
import { place } from './planner/testing.ts';

it('keeps every small picture, and the big ones of the trips’ provinces', () => {
  const places = new Map(
    [
      place('town', { province: 'salta' }),
      place('falls', { province: 'salta' }),
      place('sea', { province: 'chubut' }),
    ].map((p) => [p.id, p]),
  );
  const photos = Object.fromEntries(
    ['town', 'falls', 'sea'].map((id) => [id, [{ file: `${id}.webp`, thumb: `thumb/${id}.webp` }]]),
  );
  const plan = { stops: [{ id: 'town', nights: 2, trips: [], via: [] }], homeVia: [] };
  expect(picturesToKeep(places, photos, [{ plan }])).toEqual([
    'thumb/town.webp',
    'town.webp',
    'thumb/falls.webp',
    'falls.webp',
    'thumb/sea.webp',
  ]);
  expect(picturesToKeep(places, photos, [])).toHaveLength(3);
});
