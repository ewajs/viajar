/**
 * How much people look each place up: a year of page views of its article on the Spanish
 * Wikipedia:
 *
 *   npm run data:popularity              places that are new or changed article
 *   npm run data:popularity -- --refresh every place, over the last twelve full months
 *
 * data/places/*.yaml (`wikipedia`)  →  data/generated/popularity.json
 *
 * Without `--refresh` new places are measured over the period the file already has, so every
 * number in it is comparable. See docs/guides/pipelines.md and ADR 0022.
 */
import {
  cache,
  describe,
  generated,
  get,
  placesJson,
  readJson,
  sleep,
  withQuery,
  writeFile,
} from './net.ts';
import { readPlaces } from './places.ts';

const SOURCE = {
  text: 'Wikimedia pageviews: es.wikipedia.org, people (no bots), every device',
  url: 'https://doc.wikimedia.org/generated-data-platform/aqs/analytics-api/reference/page-views.html',
  licence: 'CC0',
};
/** Wikimedia allows few requests a minute to scripts that give no contact. */
const PAUSE_MS = 1500;

interface Entry {
  /** The article measured, after following redirects. */
  article: string;
  /** The catalogue's title, when it was a redirect to `article`. */
  asked?: string;
  /** Views over the period. */
  views: number;
  /** 1 is the most looked up of the catalogue; equal views share a rank. */
  rank: number;
}
interface PopularityFile {
  /** First and last month, `YYYY-MM`. */
  period: readonly [string, string];
  places: Record<string, Entry>;
}

/** The twelve full months before `now`, as `YYYY-MM`. */
function lastYear(now: Date): [string, string] {
  const month = (back: number) =>
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1)).toISOString().slice(0, 7);
  return [month(12), month(1)];
}

type Raw = Record<string, unknown>;
const list = (x: unknown) => (Array.isArray(x) ? (x as Raw[]) : []);

/** Each title as the wiki has it: where a redirect leads, or `null` when there's no article. */
async function resolve(titles: readonly string[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  for (let i = 0; i < titles.length; i += 50) {
    const batch = titles.slice(i, i + 50);
    const response = await get(
      withQuery('https://es.wikipedia.org/w/api.php', {
        action: 'query',
        format: 'json',
        formatversion: 2,
        redirects: 1,
        titles: batch.join('|'),
      }),
    );
    const query = ((await response.json()) as { query?: Raw }).query ?? {};
    const moved = new Map<string, string>();
    for (const step of [...list(query.normalized), ...list(query.redirects)])
      moved.set(String(step.from), String(step.to));
    const missing = new Set(
      list(query.pages)
        .filter((page) => page.missing || page.invalid)
        .map((page) => String(page.title)),
    );
    for (const asked of batch) {
      let title = asked;
      for (let hops = 0; moved.has(title) && hops < 5; hops++) title = moved.get(title) ?? title;
      out.set(asked, missing.has(title) ? null : title);
    }
    await sleep(PAUSE_MS);
  }
  return out;
}

/** The views of one article over the period, from .cache/ when we have the answer. */
async function viewsOf(article: string, [first, last]: readonly [string, string]): Promise<number> {
  const slug = encodeURIComponent(article.replaceAll(' ', '_'));
  const cached = new URL(`popularity/${first}_${last}/${slug}.json`, cache);
  let answer = readJson(cached);
  if (!answer) {
    // A month is only counted up to the range's end: it has to reach the month's last day.
    const [year, month] = last.split('-').map(Number);
    const lastDay = new Date(Date.UTC(year ?? 0, month ?? 0, 0)).getUTCDate();
    const from = `${first.replace('-', '')}0100`;
    const to = `${last.replace('-', '')}${lastDay}00`;
    const response = await get(
      'https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/es.wikipedia/all-access/user/' +
        `${slug}/monthly/${from}/${to}`,
    );
    answer = await response.json();
    writeFile(cached, JSON.stringify(answer));
    await sleep(PAUSE_MS);
  }
  const items = list((answer as Raw).items);
  if (!items.length) throw new Error('no page views in the answer');
  return items.reduce((sum, item) => sum + Number(item.views), 0);
}

const file = new URL('popularity.json', generated);
const refresh = process.argv.includes('--refresh');
const previous = refresh ? null : (readJson(file) as PopularityFile | null);
const period = previous?.period ?? lastYear(new Date());

const places = readPlaces().filter((place) => place.wikipedia);
const entries: PopularityFile['places'] = {};
const todo = places.filter((place) => {
  const known = previous?.places[place.id];
  if (known && (known.asked ?? known.article) === place.wikipedia) entries[place.id] = known;
  return !entries[place.id];
});
console.log(
  `${places.length} places with an article, ${todo.length} to fetch (${period.join(' to ')})`,
);

const problems: string[] = [];
const notes: string[] = [];
if (todo.length) {
  let articles = new Map<string, string | null>();
  try {
    articles = await resolve(todo.map((place) => place.wikipedia ?? ''));
  } catch (error) {
    problems.push(`es.wikipedia.org didn't answer (${describe(error)})`);
  }
  for (const place of articles.size ? todo : []) {
    const asked = place.wikipedia ?? '';
    const article = articles.get(asked);
    if (!article) {
      problems.push(`${place.id}: es.wikipedia.org has no article "${asked}"`);
      continue;
    }
    try {
      const views = await viewsOf(article, period);
      entries[place.id] = { article, views, rank: 0, ...(article === asked ? {} : { asked }) };
      if (article !== asked) notes.push(`${place.id}: "${asked}" redirects to "${article}"`);
      console.log(`  ${place.id}: ${views}`);
    } catch (error) {
      problems.push(`${place.id}: "${article}": ${describe(error)}`);
    }
  }
}

const sorted = Object.values(entries).sort((a, b) => b.views - a.views);
for (const entry of Object.values(entries))
  entry.rank = 1 + sorted.findIndex((other) => other.views === entry.views);
writeFile(file, placesJson({ source: SOURCE, period }, entries));
console.log(`${Object.keys(entries).length} places → data/generated/popularity.json`);
if (notes.length) console.log(`Notes:\n${notes.map((n) => `  - ${n}`).join('\n')}`);
if (problems.length) {
  console.error(`Problems:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  process.exitCode = 1;
}
