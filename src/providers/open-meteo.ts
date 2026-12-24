/**
 * Weather from Open-Meteo (ADR 0003): what each month is usually like from the file our
 * script built, which works offline, and the coming days asked live. No key; free for
 * non-commercial use with credit (CC BY 4.0).
 */
import type { DayForecast, LatLng, WeatherProvider } from '../core/providers.ts';
import { FORECAST_DAILY, parseClimate, parseForecast } from '../core/weather.ts';

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
/** As far as the API sees. */
const DAYS = 16;
/** The models run every few hours: asking again sooner only spends the traveller's data. */
const FRESH_MS = 60 * 60 * 1000;

/** What the provider takes from outside, so a test can stand in for the network and the clock. */
export interface OpenMeteoDeps {
  readonly fetch: typeof fetch;
  /** Milliseconds, as `Date.now`. */
  readonly now: () => number;
}

/**
 * @param climate The parsed JSON of `data/climate.json`, as loaded: it's checked here, and a
 *   file that isn't right only means no place has a climate.
 */
export function createOpenMeteo(
  climate: unknown,
  deps: OpenMeteoDeps = { fetch: (...args) => fetch(...args), now: Date.now },
): WeatherProvider {
  const months = parseClimate(climate);
  const answers = new Map<string, { at: number; days: Promise<readonly DayForecast[]> }>();

  async function ask(latitude: string, longitude: string): Promise<readonly DayForecast[]> {
    // Coordinates and nothing else: no place name, no trip, no identifier.
    const query = new URLSearchParams({
      latitude,
      longitude,
      daily: FORECAST_DAILY.join(','),
      forecast_days: String(DAYS),
      timezone: 'auto',
    });
    const response = await deps.fetch(`${FORECAST_URL}?${query}`, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    if (!response.ok) throw new Error(`Open-Meteo answered ${response.status}`);
    return parseForecast(await response.json());
  }

  return {
    id: 'open-meteo',
    credit: { text: 'Open-Meteo.com (CC BY 4.0)', url: 'https://open-meteo.com/' },
    climate: (placeId) => months.get(placeId) ?? null,
    forecast([lat, lng]: LatLng) {
      // About ten metres: the same place always asks the same thing.
      const latitude = lat.toFixed(4);
      const longitude = lng.toFixed(4);
      const key = `${latitude},${longitude}`;
      const known = answers.get(key);
      if (known && deps.now() - known.at < FRESH_MS) return known.days;
      const days = ask(latitude, longitude);
      answers.set(key, { at: deps.now(), days });
      // A failure isn't remembered: the next look tries again.
      days.catch(() => {
        if (answers.get(key)?.days === days) answers.delete(key);
      });
      return days;
    },
  };
}
