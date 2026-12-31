/**
 * Reading Open-Meteo: its answers checked and turned into what the app shows. Pure, so the
 * provider (src/providers/open-meteo.ts) and the climate script (scripts/data/climate.ts)
 * share it and the tests run it against a recorded answer.
 */
import type { DayForecast, MonthClimate } from './providers.ts';

type Raw = Record<string, unknown>;
const isObject = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNumber = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isDay = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
const round1 = (x: number) => Math.round(x * 10) / 10;

/**
 * The `daily` object of an answer as columns of the same length; a value the model doesn't
 * have is `null`.
 * @throws When the answer isn't shaped as the API documents.
 */
function dailyColumns<K extends string>(
  raw: unknown,
  variables: readonly K[],
): { time: string[] } & Record<K, (number | null)[]> {
  const daily = isObject(raw) ? raw.daily : undefined;
  if (!isObject(daily) || !Array.isArray(daily.time) || !daily.time.every(isDay))
    throw new Error('Open-Meteo: the answer has no daily dates');
  const days = daily.time.length;
  for (const variable of variables) {
    const column = daily[variable];
    const ok =
      Array.isArray(column) &&
      column.length === days &&
      column.every((value) => value === null || isNumber(value));
    if (!ok) throw new Error(`Open-Meteo: the answer has no daily ${variable}`);
  }
  return daily as { time: string[] } & Record<K, (number | null)[]>;
}

// ---- Forecast

/** What we ask the forecast API for, in the order `parseForecast` reads it. */
export const FORECAST_DAILY = [
  'weather_code',
  'temperature_2m_max',
  'temperature_2m_min',
  'precipitation_probability_max',
  'wind_gusts_10m_max',
] as const;

/**
 * A WMO weather code (table 4677, the subset Open-Meteo uses) as one of our skies. The worst
 * of the day wins there too: a day with a thunderstorm is 95, however sunny its morning.
 * A code we don't know reads as cloudy.
 */
export function skyOf(code: number): DayForecast['sky'] {
  if (code <= 1) return 'clear'; // 0 clear, 1 mainly clear
  if (code === 2) return 'partly';
  if (code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 67) return 'rain'; // drizzle, rain, freezing rain
  if (code >= 71 && code <= 77) return 'snow';
  if (code >= 80 && code <= 82) return 'rain'; // showers
  if (code === 85 || code === 86) return 'snow'; // snow showers
  if (code >= 95 && code <= 99) return 'storm'; // thunderstorm, with or without hail
  return 'cloudy';
}

/**
 * The days of a forecast answer, in order. It stops at the first day with something missing:
 * the far end of the range can lack a variable, and half a day isn't a forecast.
 * @param raw The parsed JSON of `/v1/forecast?daily=${FORECAST_DAILY}`, in °C and km/h.
 * @throws When the answer isn't shaped as the API documents.
 */
export function parseForecast(raw: unknown): DayForecast[] {
  const daily = dailyColumns(raw, FORECAST_DAILY);
  const days: DayForecast[] = [];
  for (const [i, date] of daily.time.entries()) {
    const code = daily.weather_code[i];
    const high = daily.temperature_2m_max[i];
    const low = daily.temperature_2m_min[i];
    const rainChance = daily.precipitation_probability_max[i];
    const gusts = daily.wind_gusts_10m_max[i];
    if (code == null || high == null || low == null || rainChance == null || gusts == null) break;
    days.push({
      date,
      high,
      low,
      rainChance: Math.min(100, Math.max(0, Math.round(rainChance))),
      gusts: Math.round(gusts),
      sky: skyOf(code),
    });
  }
  return days;
}

// ---- Climate

/** What we ask the historical API for, to average. */
export const HISTORY_DAILY = [
  'temperature_2m_max',
  'temperature_2m_min',
  'precipitation_sum',
] as const;

/** A day counts as wet from this much rain or melted snow, mm (`MonthClimate.wetDays`). */
const WET_MM = 1;

/**
 * Twelve months, January first, from years of days: the average high and low, and how many
 * days a month has at least 1 mm of precipitation, to one decimal. Days the model lacks are
 * left out; wet days are scaled to the whole month.
 * @param raw The parsed JSON of `/v1/archive?daily=${HISTORY_DAILY}`, whole years, in °C and mm.
 * @throws When the answer is malformed or a month has no data at all.
 */
export function monthlyClimate(raw: unknown): (MonthClimate & { readonly wetDays: number })[] {
  const daily = dailyColumns(raw, HISTORY_DAILY);
  const months = Array.from({ length: 12 }, () => ({
    days: 0,
    known: 0,
    high: 0,
    low: 0,
    wet: 0,
    years: new Set<string>(),
  }));
  for (const [i, date] of daily.time.entries()) {
    const month = months[Number(date.slice(5, 7)) - 1];
    if (!month) throw new Error(`Open-Meteo: ${date} is not a date`);
    month.days++;
    month.years.add(date.slice(0, 4));
    const high = daily.temperature_2m_max[i];
    const low = daily.temperature_2m_min[i];
    const rain = daily.precipitation_sum[i];
    if (high == null || low == null || rain == null) continue;
    month.known++;
    month.high += high;
    month.low += low;
    if (rain >= WET_MM) month.wet++;
  }
  return months.map((month, i) => {
    if (!month.known) throw new Error(`Open-Meteo: no data for month ${i + 1}`);
    const daysInMonth = month.days / month.years.size;
    return {
      high: round1(month.high / month.known),
      low: round1(month.low / month.known),
      wetDays: round1((month.wet / month.known) * daysInMonth),
    };
  });
}

/** One place in data/generated/climate.json: twelve values each, January first. */
export interface ClimateEntry {
  /** Where it was measured for: when the place moves, it's measured again. */
  readonly pos: readonly [number, number];
  readonly high: readonly number[];
  readonly low: readonly number[];
  readonly wetDays: readonly number[];
}

const isTwelve = (x: unknown): x is number[] =>
  Array.isArray(x) && x.length === 12 && x.every(isNumber);
const isRain = (x: unknown): x is MonthClimate['wetDays'] =>
  isNumber(x) || x === 'more' || x === 'less' || x === null;
const areRains = (x: unknown): x is MonthClimate['wetDays'][] =>
  Array.isArray(x) && x.length === 12 && x.every(isRain);

/**
 * The climate file `npm run data` leaves for the app, as it uses it: months by place id. Checked entry by entry, so a
 * broken one is a place without climate rather than an app that doesn't start.
 * @param raw The parsed JSON of public/data/climate.json; anything else gives no places.
 */
export function parseClimate(raw: unknown): Map<string, readonly MonthClimate[]> {
  const out = new Map<string, readonly MonthClimate[]>();
  const places = isObject(raw) ? raw.places : undefined;
  if (!isObject(places)) return out;
  for (const [id, entry] of Object.entries(places)) {
    if (!isObject(entry)) continue;
    const { high, low, wetDays } = entry;
    if (!isTwelve(high) || !isTwelve(low) || !areRains(wetDays)) continue;
    out.set(
      id,
      high.map((value, i) => ({ high: value, low: low[i] ?? 0, wetDays: wetDays[i] ?? null })),
    );
  }
  return out;
}
