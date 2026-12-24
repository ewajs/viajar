import { expect, it } from 'vitest';
import { QUERY, WORLD } from '../core/planner/testing.ts';
import { stretchesOf, wazeTo } from './navigation.ts';

it('splits the days into single drives, for navigators that take one destination', () => {
  const plan = {
    stops: [{ id: 'peaks', nights: 2, trips: [['dome']], via: ['pond'] }],
    homeVia: [],
  };
  const drives = stretchesOf(WORLD, { ...QUERY, start: '2026-01-09' }, plan);
  expect(drives.map((d) => `${d.date} ${d.from} ${d.to}`)).toEqual([
    '2026-01-09 home pond',
    '2026-01-09 pond peaks',
    '2026-01-10 peaks dome',
    '2026-01-11 peaks home',
  ]);
  expect(wazeTo(WORLD, 'peaks')).toBe('https://www.waze.com/ul?ll=-33%2C-68&navigate=yes');
});
