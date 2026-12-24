/**
 * Writes data/generated/fuel.json, every fuel station, for "near me" to work without signal:
 *
 *   OSM_DATE=2026-12-24 npm run data:fuel
 *
 * After scripts/roads/network.sh build, or fuel.py alone (see it): both leave the list in
 * .cache/roads. Coordinates go in ten-thousandths of a degree, about ten metres, one after another.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const cache = process.env.ROADS_DIR ?? new URL('../../.cache/roads', import.meta.url).pathname;
const stations = JSON.parse(readFileSync(`${cache}/fuel.json`, 'utf8')) as [number, number][];
const date = process.env.OSM_DATE;
if (!date) throw new Error('Set OSM_DATE to the day of the OpenStreetMap extract (YYYY-MM-DD).');
// In order, so close ones share digits and the file compresses better.
const points = stations
  .toSorted((a, b) => a[0] - b[0] || a[1] - b[1])
  .flatMap(([lat, lng]) => [Math.round(lat * 1e4), Math.round(lng * 1e4)]);
writeFileSync(
  new URL('../../data/generated/fuel.json', import.meta.url),
  `${JSON.stringify({ date, points })}\n`,
);
console.log(`${stations.length} fuel stations → data/generated/fuel.json`);
