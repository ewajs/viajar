/**
 * What each month is usually like in every place, from Open-Meteo's historical API:
 *
 *   npm run data:climate
 *
 * data/places/*.yaml  →  data/generated/climate.json
 *
 * Only places that are new or have moved are asked for. The free API counts a request by the
 * days and variables in it (one place here costs about 70 "calls"), so the script keeps count
 * and stops at half of each free limit; run it again the next day to go on. See
 * docs/guides/pipelines.md and ADR 0021.
 */
import { existsSync } from 'node:fs';
import { monthlyClimate, HISTORY_DAILY } from '../../src/core/weather.ts';
import type { Place } from '../../src/core/places.ts';
import {
  cache,
  describe,
  generated,
  get,
  HttpError,
  placesJson,
  readJson,
  sleep,
  withQuery,
  writeFile,
} from './net.ts';
import type { RawClimate } from './correct.ts';
import { readPlaces } from './places.ts';

/** First and last year averaged: all of them from the 9 km model (ADR 0021). */
const YEARS = [2017, 2025] as const;
const SOURCE = {
  text: 'Open-Meteo.com historical weather (ECMWF IFS, ERA5)',
  url: 'https://open-meteo.com/en/docs/historical-weather-api',
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
};
/** Days are local ones; the whole country keeps one time. */
const TIMEZONE = 'America/Argentina/Buenos_Aires';

/** Half of what the free API allows (600 a minute, 5 000 an hour, 10 000 a day). */
const BUDGET = { minute: 300, hour: 2500, day: 5000 };

const file = new URL('climate.json', generated);
const usageFile = new URL('climate/usage.json', cache);

interface ClimateFile {
  years: readonly [number, number];
  places: Record<string, RawClimate>;
}

/** Calls spent, by UTC hour (`2026-12-24T05`): the server's windows are the clock's. */
type Usage = Record<string, number>;
const hourKey = (now: Date) => now.toISOString().slice(0, 13);
const spent = (usage: Usage, prefix: string) =>
  Object.entries(usage).reduce(
    (sum, [key, calls]) => (key.startsWith(prefix) ? sum + calls : sum),
    0,
  );

/** What the API will charge: 14 days of 10 variables are one call, and it scales with both. */
const days = (Date.UTC(YEARS[1] + 1, 0, 1) - Date.UTC(YEARS[0], 0, 1)) / 86_400_000;
const cost = Math.max(1, (days / 14) * (HISTORY_DAILY.length / 10));

const samePos = (a: readonly number[], b: readonly number[]) => a[0] === b[0] && a[1] === b[1];

const rawFile = ([lat, lng]: Place['pos']) =>
  new URL(`climate/${lat}_${lng}_${YEARS[0]}-${YEARS[1]}.json`, cache);

/** A place's months, from the answer in .cache/ or from the API, which is then paid for. */
async function fetchPlace(place: Place, usage: Usage): Promise<RawClimate> {
  const [lat, lng] = place.pos;
  let answer = readJson(rawFile(place.pos));
  if (!answer) {
    const response = await get(
      withQuery('https://archive-api.open-meteo.com/v1/archive', {
        latitude: lat,
        longitude: lng,
        start_date: `${YEARS[0]}-01-01`,
        end_date: `${YEARS[1]}-12-31`,
        daily: HISTORY_DAILY.join(','),
        timezone: TIMEZONE,
      }),
    );
    const charged = Number(response.headers.get('x-ratelimit-cost')) || cost;
    const key = hourKey(new Date());
    usage[key] = (usage[key] ?? 0) + charged;
    writeFile(usageFile, JSON.stringify(usage));
    answer = await response.json();
    writeFile(rawFile(place.pos), JSON.stringify(answer));
    // Spread over the minute instead of in bursts.
    await sleep((charged / BUDGET.minute) * 60_000);
  }
  const months = monthlyClimate(answer);
  return {
    pos: [lat, lng],
    high: months.map((m) => m.high),
    low: months.map((m) => m.low),
    wetDays: months.map((m) => m.wetDays),
  };
}

const places = readPlaces();
const previous = readJson(file) as ClimateFile | null;
const sameYears = previous?.years[0] === YEARS[0] && previous.years[1] === YEARS[1];
const entries: Record<string, RawClimate> = {};
const missing: Place[] = [];
for (const place of places) {
  const known = sameYears ? previous.places[place.id] : undefined;
  if (known && samePos(known.pos, place.pos)) entries[place.id] = known;
  else missing.push(place);
}

// A few dozen a day: where one sleeps first, then what one would regret missing.
const urgency = (place: Place) => (place.role === 'stay' ? 9 : (place.worth ?? 0));
missing.sort((a, b) => urgency(b) - urgency(a));

const save = () => writeFile(file, placesJson({ source: SOURCE, years: YEARS }, entries));
const usage = (readJson(usageFile) ?? {}) as Usage;
const failed: string[] = [];
let stopped = '';
console.log(
  `${places.length} places, ${missing.length} to fetch (${YEARS[0]}–${YEARS[1]}, ` +
    `about ${Math.round(cost)} calls each)`,
);

for (const [i, place] of missing.entries()) {
  if (!existsSync(rawFile(place.pos))) {
    const now = new Date();
    if (spent(usage, now.toISOString().slice(0, 10)) + cost > BUDGET.day) {
      stopped = `today's budget of ${BUDGET.day} calls is spent`;
      break;
    }
    if (spent(usage, hourKey(now)) + cost > BUDGET.hour) {
      const wait = 3_600_000 - (now.getTime() % 3_600_000) + 90_000;
      console.log(
        `  this hour's ${BUDGET.hour} calls are spent: waiting ${Math.ceil(wait / 60_000)} min`,
      );
      await sleep(wait);
    }
  }
  try {
    entries[place.id] = await fetchPlace(place, usage);
    console.log(`  ${i + 1}/${missing.length} ${place.id}`);
    save();
  } catch (error) {
    // A quota the server says is spent (it counts everyone behind this address): stop.
    if (error instanceof HttpError && error.status === 429) {
      stopped = `Open-Meteo says to wait (${error.message})`;
      break;
    }
    failed.push(`${place.id}: ${describe(error)}`);
  }
}

/** How high each place is, to tell which stations resemble it: a hundred at a time, almost free. */
const flat = Object.keys(entries).filter((id) => entries[id]!.height === undefined);
for (let i = 0; i < flat.length; i += 100) {
  const batch = flat.slice(i, i + 100);
  const answer = (await (
    await get(
      withQuery('https://api.open-meteo.com/v1/elevation', {
        latitude: batch.map((id) => entries[id]!.pos[0]).join(','),
        longitude: batch.map((id) => entries[id]!.pos[1]).join(','),
      }),
    )
  ).json()) as { elevation: number[] };
  for (const [k, id] of batch.entries())
    entries[id] = { ...entries[id]!, height: Math.round(answer.elevation[k]!) };
  await sleep(1000);
}

save();
const left = places.filter((place) => !entries[place.id]).length;
console.log(`${Object.keys(entries).length} places → data/generated/climate.json`);
if (stopped) console.log(`Stopped: ${stopped}. ${left} places left: run it again tomorrow (UTC).`);
if (failed.length) {
  console.error(`Failed:\n${failed.map((f) => `  - ${f}`).join('\n')}`);
  process.exitCode = 1;
}
