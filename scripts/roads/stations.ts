/**
 * Writes data/generated/stations.json, every fuel station, for the map, "near me" and where to
 * fill up:
 *
 *   OSM_DATE=2026-12-25 npm run data:fuel
 *
 * After scripts/roads/network.sh build, or fuel.py alone (see it): both leave the list in
 * .cache/roads. The format is `StationsFile`, in src/core/stations.ts.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import type { StationsFile } from '../../src/core/stations.ts';

const cache = process.env.ROADS_DIR ?? new URL('../../.cache/roads', import.meta.url).pathname;
type Row = [lat: number, lng: number, brand: string, cng: boolean];
const rows = JSON.parse(readFileSync(`${cache}/fuel.json`, 'utf8')) as Row[];
const date = process.env.OSM_DATE;
if (!date) throw new Error('Set OSM_DATE to the day of the OpenStreetMap extract (YYYY-MM-DD).');

/** "Bandera Blanca" is how a station without a brand is noted: no name says the same. */
const brandOf = (brand: string) =>
  /^(bandera blanca|blanca)$/i.test(brand.trim()) ? '' : brand.trim();
const brands = [...new Set(['', ...rows.map((r) => brandOf(r[2])).toSorted()])];
const indexOf = new Map(brands.map((b, i) => [b, i]));
// In order, so close ones share digits and the file compresses better.
const points = rows
  .toSorted((a, b) => a[0] - b[0] || a[1] - b[1])
  .flatMap(([lat, lng, brand, cng]) => [
    Math.round(lat * 1e4),
    Math.round(lng * 1e4),
    indexOf.get(brandOf(brand))! * 2 + Number(cng),
  ]);
const file: StationsFile = { date, brands, points };
writeFileSync(
  new URL('../../data/generated/stations.json', import.meta.url),
  `${JSON.stringify(file)}\n`,
);
console.log(`${rows.length} fuel stations, ${brands.length} brands → data/generated/stations.json`);
