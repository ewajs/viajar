/**
 * Checks the catalogue and compiles what the app loads:
 *
 *   npm run data
 *
 * data/places/*.yaml + data/generated/*.json  →  public/data/*.json
 *
 * It touches no network: photos, climate and roads have their own scripts, whose results
 * are committed in data/generated/. See docs/guides/data.md.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { readPlaces } from './places.ts';

const root = new URL('../../', import.meta.url);
const out = new URL('public/data/', root);
const generated = new URL('data/generated/', root);

const places = readPlaces();
mkdirSync(out, { recursive: true });
writeFileSync(new URL('places.json', out), JSON.stringify(places));
if (existsSync(generated))
  for (const file of readdirSync(generated))
    copyFileSync(new URL(file, generated), new URL(file, out));

const drafts = places.filter((p) => p.draft).length;
console.log(`${places.length} places (${drafts} drafts) → public/data/places.json`);
