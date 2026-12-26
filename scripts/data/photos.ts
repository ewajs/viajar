/**
 * Fetches the photos the catalogue names on Wikimedia Commons, with who made them:
 *
 *   npm run data:photos
 *
 * data/places/*.yaml  →  public/photos/<place>-<n>-<hash>.webp, public/photos/thumb/…,
 *                        data/generated/photos.json
 *
 * Author and licence are asked every time (two or three requests for the whole catalogue);
 * a picture is only downloaded when its file isn't there yet. A file we can't use (licence,
 * missing, network) is reported and left out without touching the rest. See
 * docs/guides/pipelines.md and ADR 0020.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import sharp from 'sharp';
import { commonsPage, creditOf, type ExtMetadata, type PhotoCredit } from './commons.ts';
import {
  cache,
  describe,
  generated,
  get,
  placesJson,
  readJson,
  root,
  sleep,
  withQuery,
  writeFile,
} from './net.ts';
import { readPlaces } from './places.ts';

/** The picture on a place's card and sheet: 3:2, cropped around what draws the eye. */
const SIZE = { width: 960, height: 640 };
/** The picture on the map and in lists. */
const THUMB = { width: 240, height: 160 };
const QUALITY = 72;
/** The width we download: one of the sizes Commons keeps ready, enough for `SIZE`. */
const RENDITION = 1280;
/** For pictures narrower than that: otherwise Commons gives the original, which it hands out sparingly. */
const SMALLER = 960;
/** Part of every file name's hash: change it when the sizes, crop or quality do. */
const RECIPE = `1:${SIZE.width}x${SIZE.height}:${THUMB.width}x${THUMB.height}:q${QUALITY}`;
/** Commons allows few requests a minute to scripts that give no contact. */
const PAUSE_MS = 1500;

const photosDir = new URL('public/photos/', root);
const file = new URL('photos.json', generated);

interface CommonsFile {
  /** Of the original: a new upload under the same name changes it. */
  readonly sha1: string;
  readonly width: number;
  /** The rendition to download. */
  readonly url: string;
  readonly meta: ExtMetadata;
}

type Raw = Record<string, unknown>;
const isObject = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);

/** What Commons knows about each file name; a name it doesn't have gets a problem instead. */
async function describeFiles(
  names: readonly string[],
  width = RENDITION,
): Promise<Map<string, CommonsFile | string>> {
  const out = new Map<string, CommonsFile | string>();
  for (let i = 0; i < names.length; i += 50) {
    const batch = names.slice(i, i + 50);
    let answer: unknown;
    try {
      const response = await get(
        withQuery('https://commons.wikimedia.org/w/api.php', {
          action: 'query',
          format: 'json',
          formatversion: 2,
          prop: 'imageinfo',
          iiprop: 'extmetadata|url|size|sha1',
          iiurlwidth: width,
          iiextmetadatafilter: 'Artist|License|LicenseShortName|LicenseUrl',
          titles: batch.map((name) => `File:${name}`).join('|'),
        }),
      );
      answer = await response.json();
      await sleep(PAUSE_MS);
    } catch (error) {
      for (const name of batch) out.set(name, `Commons didn't answer (${describe(error)})`);
      continue;
    }
    const query = isObject(answer) && isObject(answer.query) ? answer.query : {};
    // Commons answers under its own spelling of a title ("a_b.jpg" is "A b.jpg").
    const spelling = new Map<string, string>();
    for (const n of Array.isArray(query.normalized) ? (query.normalized as Raw[]) : [])
      spelling.set(String(n.from), String(n.to));
    const pages = new Map<string, Raw>();
    for (const page of Array.isArray(query.pages) ? (query.pages as Raw[]) : [])
      pages.set(String(page.title), page);
    for (const name of batch) {
      const page = pages.get(spelling.get(`File:${name}`) ?? `File:${name}`);
      const info = page && Array.isArray(page.imageinfo) ? (page.imageinfo[0] as Raw) : undefined;
      if (!info || typeof info.sha1 !== 'string' || typeof info.url !== 'string')
        out.set(name, 'no such file on Commons');
      else
        out.set(name, {
          sha1: info.sha1,
          width: Number(info.width),
          url: typeof info.thumburl === 'string' ? info.thumburl : info.url,
          meta: isObject(info.extmetadata) ? (info.extmetadata as ExtMetadata) : {},
        });
    }
  }
  return out;
}

/** The rendition's bytes, from .cache/ when we have them. */
async function download(source: CommonsFile): Promise<Uint8Array> {
  const cached = new URL(`photos/${source.sha1}-${RENDITION}`, cache);
  if (existsSync(cached)) return readFileSync(cached);
  const bytes = new Uint8Array(await (await get(source.url)).arrayBuffer());
  writeFile(cached, bytes);
  await sleep(PAUSE_MS);
  return bytes;
}

const places = readPlaces();
const previous = (readJson(file) as { places: Record<string, PhotoCredit[]> } | null)?.places ?? {};
const wanted = places.flatMap((place) => (place.photos ?? []).map((name) => ({ place, name })));
const files = await describeFiles([...new Set(wanted.map((w) => w.name))]);
const narrow = [...files].flatMap(([name, f]) =>
  typeof f !== 'string' && f.width > SMALLER && f.width <= RENDITION ? [name] : [],
);
for (const [name, f] of await describeFiles(narrow, SMALLER))
  if (typeof f !== 'string') files.set(name, f);

const credits: Record<string, PhotoCredit[]> = {};
const problems: string[] = [];
const notes: string[] = [];
let made = 0;

for (const place of places) {
  for (const [i, name] of (place.photos ?? []).entries()) {
    const page = commonsPage(name);
    const fail = (problem: string) => {
      // Keep what we had for this very picture: one bad answer mustn't lose a good photo.
      const kept = previous[place.id]?.find(
        (p) => p.page === page && existsSync(new URL(p.file, photosDir)),
      );
      if (kept) (credits[place.id] ??= []).push(kept);
      problems.push(`${place.id}: "${name}": ${problem}${kept ? ' (kept the one we had)' : ''}`);
    };
    const source = files.get(name);
    if (!source || typeof source === 'string') {
      fail(source ?? 'not asked for');
      continue;
    }
    const credit = creditOf(source.meta);
    if (!credit.ok) {
      problems.push(`${place.id}: "${name}": ${credit.problem}`);
      continue;
    }
    const hash = createHash('sha1').update(`${source.sha1}:${RECIPE}`).digest('hex').slice(0, 8);
    const entry: PhotoCredit = {
      file: `${place.id}-${i + 1}-${hash}.webp`,
      thumb: `thumb/${place.id}-${i + 1}-${hash}.webp`,
      author: credit.author,
      licence: credit.licence,
      ...(credit.licenceUrl ? { licenceUrl: credit.licenceUrl } : {}),
      page,
    };
    const big = new URL(entry.file, photosDir);
    const small = new URL(entry.thumb, photosDir);
    if (!existsSync(big) || !existsSync(small)) {
      try {
        const cropped = await sharp(await download(source))
          .rotate()
          .resize({ ...SIZE, fit: 'cover', position: sharp.strategy.attention })
          .toBuffer();
        writeFile(big, await sharp(cropped).webp({ quality: QUALITY, effort: 6 }).toBuffer());
        writeFile(
          small,
          await sharp(cropped).resize(THUMB).webp({ quality: QUALITY, effort: 6 }).toBuffer(),
        );
        made++;
        console.log(`  ${entry.file}  ${Math.round(statSync(big).size / 1024)} KB`);
      } catch (error) {
        fail(describe(error));
        continue;
      }
    }
    if (source.width < SIZE.width)
      notes.push(`${place.id}: "${name}" is only ${source.width} px wide: it was enlarged`);
    (credits[place.id] ??= []).push(entry);
  }
}

writeFile(file, placesJson({}, credits));

// What no place uses any more.
const used = new Set(
  Object.values(credits).flatMap((list) => list.flatMap((p) => [p.file, p.thumb])),
);
let removed = 0;
for (const dir of ['', 'thumb/'])
  for (const name of existsSync(new URL(dir, photosDir))
    ? readdirSync(new URL(dir, photosDir))
    : [])
    if (name.endsWith('.webp') && !used.has(dir + name)) {
      rmSync(new URL(dir + name, photosDir));
      removed++;
    }

const count = Object.values(credits).reduce((sum, list) => sum + list.length, 0);
const bytes = [...used].reduce((sum, name) => sum + statSync(new URL(name, photosDir)).size, 0);
console.log(
  `${count} photos of ${Object.keys(credits).length} places (${made} new, ${removed} files removed), ` +
    `${Math.round(bytes / 1024 / Math.max(1, Object.keys(credits).length))} KB per place → public/photos/`,
);
if (notes.length) console.log(`Notes:\n${notes.map((n) => `  - ${n}`).join('\n')}`);
if (problems.length) {
  console.error(`Problems:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  process.exitCode = 1;
}
