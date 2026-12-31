/**
 * Finds what Google calls each of our places, so its search can open our page:
 *
 *   VITE_GOOGLE_MAPS_KEY=… npm run data:google
 *
 * Writes `data/generated/google.json`: Google's place ids, the only thing of theirs that may be
 * kept. The name and the point are looked at to tell whether it's the same place, and forgotten.
 * The key only works from the site's address, so it runs in a browser that has the site open.
 * It goes on where it left off, and stops when the day's quota is over.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import type { LatLng } from '../../src/core/providers.ts';
import { readPlaces } from './places.ts';
import { samePlace } from './same-place.ts';

const SITE = 'https://ezequielwajs.com/viajar/';
const key = process.env.VITE_GOOGLE_MAPS_KEY;
if (!key) throw new Error('VITE_GOOGLE_MAPS_KEY is missing');

const root = new URL('../../', import.meta.url);
const file = new URL('data/generated/google.json', root);
const cache = new URL('.cache/google.json', root);
const read = <T>(url: URL, otherwise: T): T =>
  existsSync(url) ? (JSON.parse(readFileSync(url, 'utf8')) as T) : otherwise;
const { places: ids } = read<{ places: Record<string, string> }>(file, { places: {} });
/** Looked for and not found: not again, unless this is deleted. */
const lost = new Set(read<string[]>(cache, []));
mkdirSync(new URL('.', cache), { recursive: true });

const all = readPlaces();
const known = new Set(all.map((p) => p.id));
const save = () => {
  const sorted = Object.entries(ids)
    .filter(([id]) => known.has(id))
    .toSorted(([a], [b]) => (a < b ? -1 : 1));
  writeFileSync(file, `${JSON.stringify({ places: Object.fromEntries(sorted) }, null, 1)}\n`);
  writeFileSync(cache, JSON.stringify([...lost]));
};

type Found = { id: string; name: string; pos: LatLng } | 'nothing' | { error: string };

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(SITE);
// The app replaces the whole page when it's ready.
await page.locator('viajar-app').waitFor();
await page
  .addScriptTag({
    url: `https://maps.googleapis.com/maps/api/js?key=${key}&loading=async&language=es-419&region=AR`,
  })
  .catch(() => {
    // Its own message has the address, key included.
    throw new Error('Google Maps didn’t load');
  });
await page.waitForFunction('window.google?.maps?.importLibrary');

const find = (text: string, [lat, lng]: LatLng) =>
  page.evaluate(
    async ({ text, center }): Promise<Found> => {
      interface GooglePlace {
        id: string;
        displayName: string;
        location: { lat(): number; lng(): number };
        fetchFields(options: { fields: string[] }): Promise<unknown>;
      }
      const { google } = globalThis as unknown as {
        google: {
          maps: {
            importLibrary(name: string): Promise<{
              Place: { searchByText(options: object): Promise<{ places: GooglePlace[] }> };
            }>;
          };
        };
      };
      try {
        const { Place } = await google.maps.importLibrary('places');
        const { places } = await Place.searchByText({
          textQuery: text,
          fields: ['id'],
          maxResultCount: 1,
          locationBias: { center, radius: 5000 },
        });
        const [place] = places;
        if (!place) return 'nothing';
        await place.fetchFields({ fields: ['displayName', 'location'] });
        const { id, displayName, location } = place;
        return { id, name: displayName, pos: [location.lat(), location.lng()] };
      } catch (error) {
        return { error: String(error) };
      }
    },
    { text, center: { lat, lng } },
  );

const left = all.filter((p) => p.role !== 'stopover' && !ids[p.id] && !lost.has(p.id));
console.log(`${left.length} places to look for`);
let [found, missed] = [0, 0];
for (const place of left) {
  const answer = await find(place.name.es, place.pos);
  if (answer !== 'nothing' && 'error' in answer) {
    console.log(`Stopped: ${answer.error.replaceAll(key, '…')}`);
    break;
  }
  const ours = { name: place.name.es, pos: place.pos };
  if (answer !== 'nothing' && samePlace(ours, answer, place.role === 'stay')) {
    ids[place.id] = answer.id;
    found++;
  } else {
    lost.add(place.id);
    missed++;
    console.log(`  ${place.id}: not ${answer === 'nothing' ? 'there' : `"${answer.name}"`}`);
  }
  if ((found + missed) % 20 === 0) save();
}
save();
await browser.close();
console.log(`${found} found, ${missed} not; ${Object.keys(ids).length} in all`);
