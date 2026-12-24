import { expect, it } from 'vitest';
import type { Plan } from '../trip.ts';
import { comparePlans } from './compare.ts';
import { QUERY, WORLD } from './testing.ts';

it('says which plan is best at each thing, unless they’re much the same', () => {
  const at = (id: string, trips: string[][] = []): Plan => ({
    stops: [{ id, nights: 3, trips, via: [] }],
    homeVia: [],
  });
  const rows = comparePlans(WORLD, QUERY, [at('hills', [['pond']]), at('peaks')]);
  const best = Object.fromEntries(rows.map((r) => [r.measure, r.best]));
  expect(best).toMatchObject({ hours: [0], longest: [0], sights: [0] });
  // The same crowds, no gravel in either, and the number of stays is nobody's victory.
  expect(best).toMatchObject({ crowd: [], gravel: [], stays: [] });
  expect(rows.find((r) => r.measure === 'sights')?.values).toEqual([2, 1]);
});
