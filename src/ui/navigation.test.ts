import { expect, it } from 'vitest';
import { QUERY, WORLD } from '../core/planner/testing.ts';
import { googleMapsLink, stretchesOf, wazeTo } from './navigation.ts';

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

it('gives Google Maps both the name and the point of each stop', () => {
  const plan = { stops: [{ id: 'peaks', nights: 2, trips: [], via: [] }], homeVia: [] };
  const link = googleMapsLink(WORLD, QUERY, plan, false);
  const [, names, data] = /dir\/(.*)\/data=(.*)$/.exec(link)!;
  expect(names!.split('/')).toHaveLength(3);
  expect(names!.split('/')[1]).toMatch(/^peaks,?/i);
  expect(data).toMatch(/^!4m20!4m19!1m5/);
  expect(data).toContain('!2m2!1d-68!2d-33!');
  // Phones get the form that opens anywhere.
  expect(googleMapsLink(WORLD, QUERY, plan, true)).toContain('waypoints=-33%2C-68');
});
