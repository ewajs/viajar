/** Reads data/places/*.yaml: one file per province, each a list of places. */
import { readdirSync, readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { parsePlaces, PROVINCES, type Place } from '../../src/core/places.ts';

const root = new URL('../../', import.meta.url);

/** Every place, checked. Throws with the whole list of problems when there are any. */
export function readPlaces(): Place[] {
  const dir = new URL('data/places/', root);
  const problems: string[] = [];
  const raw = readdirSync(dir)
    .filter((file) => file.endsWith('.yaml'))
    .sort()
    .flatMap((file) => {
      const province = file.replace('.yaml', '');
      if (!(province in PROVINCES)) problems.push(`${file}: not a province's name`);
      const entries: unknown = parse(readFileSync(new URL(file, dir), 'utf8'));
      if (!Array.isArray(entries)) {
        problems.push(`${file}: must be a list of places`);
        return [];
      }
      // The file says the province, so entries don't repeat it.
      return entries.map((entry: object) => ({ ...entry, province }));
    });
  const result = parsePlaces(raw);
  if (!result.ok) problems.push(...result.problems);
  if (problems.length || !result.ok)
    throw new Error(`data/places has problems:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  return result.places;
}
