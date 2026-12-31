/**
 * What Argentina's weather stations measured on average from 1991 to 2020, as the national weather service
 * reported it to the World Meteorological Organization and NOAA publishes it:
 *
 *   npm run data:normals
 *
 * →  data/generated/normals.json, which `npm run data` uses to correct the climate (ADR 0045).
 * Once is enough: the next edition is due after 2030.
 */
import { existsSync, readFileSync } from 'node:fs';
import type { Station } from './correct.ts';
import { cache, generated, get, sleep, writeFile } from './net.ts';

const FOLDER =
  'https://www.ncei.noaa.gov/data/oceans/archive/arc0216/0253808/6.6/data/0-data/Region-3-WMO-Normals-9120/Argentina/CSV/';
const SOURCE = {
  text: 'WMO Climatological Normals 1991–2020, Servicio Meteorológico Nacional (NOAA NCEI)',
  url: 'https://www.ncei.noaa.gov/products/wmo-climate-normals',
};
/** The parameters we use, by their code: wet days (at least 1 mm), and the daily high and low. */
const COLUMNS = { '2': ['wetDays', 'Count'], '3': ['high', 'Mean'], '4': ['low', 'Mean'] } as const;

/** `24|50|39|S` in degrees. */
function degrees(text: string): number {
  const [d, m, s, side] = text.split('|');
  const value = Number(d) + Number(m) / 60 + Number(s || 0) / 3600;
  return Math.round((side === 'S' || side === 'W' ? -value : value) * 1e4) / 1e4;
}

/** A station's sheet; `null` when it has nothing we use. */
export function readStation(csv: string): Station | null {
  const rows = csv.split(/\r?\n/).map((line) => line.split(','));
  const name = rows.find((r) => r[0] === 'Station_Name')?.[1];
  const at = rows.findIndex((r) => r[0] === 'WMO_Number' && r[1] === 'Latitude');
  const [, lat, lng, height] = rows[at + 1] ?? [];
  if (!name || !lat || !lng || at < 0) return null;
  const found: Partial<Record<'high' | 'low' | 'wetDays', number[]>> = {};
  for (const [code, [column, calculation]] of Object.entries(COLUMNS)) {
    const row = rows.find((r) => r[1] === code && r[2] === calculation);
    const months = row?.slice(4, 16).map((x) => (x.trim() === '' ? NaN : Number(x)));
    if (months?.length === 12 && months.every(Number.isFinite)) found[column] = months;
  }
  if (!Object.keys(found).length) return null;
  return { name, pos: [degrees(lat), degrees(lng)], height: Number(height), ...found };
}

if (import.meta.main) {
  const listing = await (await get(FOLDER)).text();
  const files = [...listing.matchAll(/href="([^"?/]+\.csv)"/g)].map((m) => m[1]!);
  const stations: Station[] = [];
  for (const file of files) {
    const kept = new URL(`normals/${file}`, cache);
    if (!existsSync(kept)) {
      writeFile(kept, await (await get(FOLDER + file)).text());
      await sleep(500);
    }
    const station = readStation(readFileSync(kept, 'utf8'));
    if (station) stations.push(station);
  }
  stations.sort((a, b) => a.name.localeCompare(b.name));
  writeFile(
    new URL('normals.json', generated),
    `{"source":${JSON.stringify(SOURCE)},"stations":[\n${stations.map((s) => JSON.stringify(s)).join(',\n')}\n]}\n`,
  );
  console.log(`${stations.length} stations of ${files.length} → data/generated/normals.json`);
}
