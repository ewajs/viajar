/**
 * Is the app fair to the whole country? Plans trips for very different travellers and
 * compares what's proposed with what's in the catalogue:
 *
 *   npm run data && npm run data:balance
 *
 * The planner must never be tuned on one kind of trip. When a region or a place takes over
 * here, the usual reason is that its `appeal` was scored more generously than the others'.
 */
import { readFileSync } from 'node:fs';
import { addDays } from '../../src/core/dates.ts';
import { proposePlans } from '../../src/core/planner/propose.ts';
import { issuesOf } from '../../src/core/planner/read.ts';
import type { World } from '../../src/core/planner/world.ts';
import { PROVINCES, REGIONS, type Place, type Region } from '../../src/core/places.ts';
import { createRoadTable, type RoadsFile } from '../../src/core/roads.ts';
import type { TripQuery } from '../../src/core/trip.ts';

const TRAVELLERS: Record<string, TripQuery['interests']> = {
  'no preference': {},
  beach: { beach: 3, relax: 3 },
  family: { relax: 2, beach: 2, wildlife: 2, water: 1 },
  'cities and history': { culture: 3, wine: 2 },
  hiking: { trek: 3, nature: 3, quiet: 1 },
  wine: { wine: 3, relax: 2, culture: 1 },
  wildlife: { wildlife: 3, nature: 2 },
  'rivers and lakes': { water: 3, relax: 2 },
  stars: { sky: 3, nature: 2, quiet: 2 },
  'a bit of everything': { nature: 1, culture: 1, water: 1, relax: 1, trek: 1, wildlife: 1 },
};
const ORIGINS = ['buenos-aires', 'cordoba', 'rosario', 'mendoza', 'resistencia', 'bahia-blanca'];
const STARTS = ['2026-01-10', '2026-04-04', '2026-07-11', '2026-10-10'];
const NIGHTS = [4, 9, 16];

const read = <T>(file: string) =>
  JSON.parse(readFileSync(new URL(`../../public/data/${file}`, import.meta.url), 'utf8')) as T;
const places = read<Place[]>('places.json');
const world: World = {
  places: new Map(places.map((p) => [p.id, p])),
  table: createRoadTable(read<RoadsFile>('roads.json').legs),
};
const regionOf = (id: string): Region => PROVINCES[world.places.get(id)!.province].region;
const percent = (part: number, whole: number) => `${Math.round((100 * part) / (whole || 1))} %`;
const tally = (ids: readonly string[]) =>
  Map.groupBy(ids, (id) => id)
    .entries()
    .map(([id, list]) => [id, list.length] as const)
    .toArray()
    .sort((x, y) => y[1] - x[1]);

const proposed: string[] = [];
let plans = 0;
let broken = 0;
let empty = 0;
let slowest = 0;
for (const [traveller, interests] of Object.entries(TRAVELLERS)) {
  const mine: string[] = [];
  for (const origin of ORIGINS.filter((id) => world.places.has(id)))
    for (const start of STARTS)
      for (const nights of NIGHTS) {
        const query: TripQuery = {
          origin,
          start,
          end: addDays(start, nights),
          regions: [],
          maxHours: 8,
          maxKm: null,
          tripHours: 2.5,
          bases: null,
          gravel: 'avoid',
          pace: 'balanced',
          interests,
        };
        const began = performance.now();
        const found = proposePlans(world, query);
        slowest = Math.max(slowest, performance.now() - began);
        if (!found.length) empty++;
        for (const { plan } of found) {
          plans++;
          if (issuesOf(world, query, plan).some((i) => i.level === 'bad')) broken++;
          mine.push(...plan.stops.filter((s) => !s.overnight).map((s) => s.id));
        }
      }
  proposed.push(...mine);
  console.log(
    `${traveller}: ${tally(mine)
      .slice(0, 6)
      .map(([id]) => id)
      .join(', ')}`,
  );
}

const stays = places.filter((p) => p.role === 'stay').map((p) => p.id);
console.log(`\n${plans} plans, ${broken} that break a limit, ${empty} requests without any`);
console.log(`Slowest: ${Math.round(slowest)} ms\n`);
for (const region of Object.keys(REGIONS) as Region[]) {
  const here = stays.filter((id) => regionOf(id) === region);
  const sums = here.map((id) =>
    Object.values(world.places.get(id)!.appeal).reduce((sum, value) => sum + value, 0),
  );
  const average = sums.reduce((sum, value) => sum + value, 0) / (sums.length || 1);
  console.log(
    region.padEnd(10),
    `catalogue ${percent(here.length, stays.length)}`.padEnd(16),
    `proposed ${percent(proposed.filter((id) => regionOf(id) === region).length, proposed.length)}`.padEnd(
      15,
    ),
    `average appeal ${average.toFixed(1)}`,
  );
}
const counts = tally(proposed);
console.log(
  `\nMost proposed: ${counts
    .slice(0, 12)
    .map(([id, n]) => `${id} ${percent(n, plans)}`)
    .join(', ')}`,
);
console.log(`Never proposed: ${stays.filter((id) => !proposed.includes(id)).join(', ') || 'none'}`);
