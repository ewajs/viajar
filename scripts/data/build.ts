/**
 * Checks the catalogue and compiles what the app loads:
 *
 *   npm run data
 *
 * data/places/*.yaml + data/cars.yaml + data/generated/*.json  →  public/data/*.json
 *
 * It touches no network: photos, climate and popularity have their own scripts, whose
 * results are committed in data/generated/. It says which places they haven't reached yet.
 * See docs/guides/data.md and docs/guides/pipelines.md.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Place } from '../../src/core/places.ts';
import { commonsPage } from './commons.ts';
import { readCars } from './cars.ts';
import { correctClimate, type RawClimate, type Station } from './correct.ts';
import { readPlaces } from './places.ts';

const root = new URL('../../', import.meta.url);
const out = new URL('public/data/', root);
const generated = new URL('data/generated/', root);

const places = readPlaces();
mkdirSync(out, { recursive: true });
writeFileSync(new URL('places.json', out), JSON.stringify(places));

const cars = readCars();
writeFileSync(new URL('cars.json', out), JSON.stringify(cars));

/** A generated file's places, by id; also copied, without its line breaks, for the app. */
function compile<Entry>(name: string): Record<string, Entry | undefined> {
  const file = new URL(name, generated);
  if (!existsSync(file)) return {};
  const content = JSON.parse(readFileSync(file, 'utf8')) as { places?: Record<string, Entry> };
  writeFileSync(new URL(name, out), JSON.stringify(content));
  return content.places ?? {};
}
// Whatever else a script leaves there ships too.
const KNOWN = ['photos.json', 'climate.json', 'normals.json', 'popularity.json'];
if (existsSync(generated))
  for (const name of readdirSync(generated)) if (!KNOWN.includes(name)) compile(name);
const photos = compile<{ file: string; thumb: string; page: string }[]>('photos.json');
const climate = compile<RawClimate>('climate.json');
// The model's climate, corrected by what the stations measure.
const normals = JSON.parse(readFileSync(new URL('normals.json', generated), 'utf8')) as {
  stations: Station[];
};
writeFileSync(
  new URL('climate.json', out),
  JSON.stringify({
    places: correctClimate(climate as Record<string, RawClimate>, normals.stations),
  }),
);
const popularity = compile<{ article: string; asked?: string }>('popularity.json');

// A credit without its picture is a broken image in the app.
const lost = Object.entries(photos).flatMap(([id, list]) =>
  (list ?? [])
    .flatMap((photo) => [photo.file, photo.thumb])
    .filter((name) => !existsSync(new URL(`public/photos/${name}`, root)))
    .map((name) => `${id}: public/photos/${name}`),
);
if (lost.length)
  throw new Error(
    `data/generated/photos.json names files that aren't there (run npm run data:photos):\n` +
      lost.map((l) => `  - ${l}`).join('\n'),
  );

/** A stopover only breaks a drive: nobody chooses it by its picture or its fame. */
const shown = (place: Place) => place.role !== 'stopover';
const warnings: [string, (place: Place) => boolean][] = [
  ['without a photo in the catalogue', (p) => shown(p) && !p.photos?.length],
  [
    'whose photos are not fetched (npm run data:photos)',
    (p) =>
      (p.photos ?? []).map(commonsPage).join() !==
      (photos[p.id] ?? []).map((photo) => photo.page).join(),
  ],
  ['without climate (npm run data:climate)', (p) => climate[p.id]?.pos.join() !== p.pos.join()],
  ['without a Wikipedia article in the catalogue', (p) => shown(p) && !p.wikipedia],
  [
    'whose popularity is not fetched (npm run data:popularity)',
    (p) => {
      const entry = popularity[p.id];
      return p.wikipedia !== undefined && (entry?.asked ?? entry?.article) !== p.wikipedia;
    },
  ],
];

// What the app fetches to have the whole map offline.
const terrain = new URL('public/terrain/', root);
const tiles = existsSync(terrain)
  ? readdirSync(terrain, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => relative(fileURLToPath(terrain), join(f.parentPath, f.name)))
      .sort()
  : [];
writeFileSync(new URL('terrain.json', out), JSON.stringify(tiles));

const drafts = places.filter((p) => p.draft).length;
console.log(`${places.length} places (${drafts} drafts) → public/data/places.json`);
console.log(`${cars.length} cars → public/data/cars.json`);
for (const [what, test] of warnings) {
  const ids = places.filter(test).map((p) => p.id);
  if (!ids.length) continue;
  // A few to start with; `npm run data -- --all` lists them all.
  const listed = process.argv.includes('--all') ? ids : ids.slice(0, 4);
  const more = ids.length - listed.length;
  console.warn(`  ! ${ids.length} ${what}: ${listed.join(', ')}${more ? '…' : ''}`);
}
