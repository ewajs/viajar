/**
 * Weather from Open-Meteo (ADR 0003): what each month is usually like from the file our
 * script built, which works offline, and the coming days asked live. No key; free for
 * non-commercial use with credit (CC BY 4.0).
 */
import type { DayForecast, Forecast, LatLng, WeatherProvider } from '../core/providers.ts';
import { FORECAST_DAILY, parseClimate, parseForecast } from '../core/weather.ts';

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
/** As far as the API sees. */
const DAYS = 16;
/** The models run every few hours: asking again sooner only spends the traveller's data. */
const FRESH_MS = 60 * 60 * 1000;
/** Without signal, a forecast older than this is no longer one. */
const KEEP_MS = 4 * 24 * 60 * 60 * 1000;
/** A long trip's places, and a few more. */
const KEEP_MOST = 60;
const KEPT_KEY = 'viajar-forecasts';

/** What the provider takes from outside, so a test can stand in for the network and the clock. */
export interface OpenMeteoDeps {
  readonly fetch: typeof fetch;
  /** Milliseconds, as `Date.now`. */
  readonly now: () => number;
  /** Where answers are kept for when there's no signal: text, read once and written after each. */
  readonly kept: { read(): string | null; write(text: string): void };
}

/**
 * @param climate The parsed JSON of `data/climate.json`, as loaded: it's checked here, and a
 *   file that isn't right only means no place has a climate.
 */
export function createOpenMeteo(
  climate: unknown,
  deps: OpenMeteoDeps = {
    fetch: (...args) => fetch(...args),
    now: Date.now,
    kept: {
      read: () => localStorage.getItem(KEPT_KEY),
      write: (text) => localStorage.setItem(KEPT_KEY, text),
    },
  },
): WeatherProvider {
  const months = parseClimate(climate);
  const answers = new Map<string, { at: number; answer: Promise<Forecast> }>();
  const kept = readKept(deps);

  function keep(key: string, forecast: Forecast) {
    kept.set(key, forecast);
    const recent = [...kept]
      .filter(([, f]) => deps.now() - f.asked < KEEP_MS)
      .sort(([, x], [, y]) => y.asked - x.asked)
      .slice(0, KEEP_MOST);
    try {
      deps.kept.write(JSON.stringify(Object.fromEntries(recent)));
    } catch {
      // Storage full or blocked: there's still the one in memory.
    }
  }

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
    credit: {
      text: 'Open-Meteo.com (CC BY 4.0), Servicio Meteorológico Nacional (WMO 1991–2020)',
      url: 'https://open-meteo.com/',
    },
    climate: (placeId) => months.get(placeId) ?? null,
    forecast([lat, lng]: LatLng) {
      // About ten metres: the same place always asks the same thing.
      const latitude = lat.toFixed(4);
      const longitude = lng.toFixed(4);
      const key = `${latitude},${longitude}`;
      const known = answers.get(key);
      if (known && deps.now() - known.at < FRESH_MS) return known.answer;
      const saved = kept.get(key);
      if (saved && deps.now() - saved.asked < FRESH_MS) return Promise.resolve(saved);
      const asked = deps.now();
      const answer = ask(latitude, longitude).then(
        (days) => {
          const forecast = { days, asked };
          keep(key, forecast);
          return forecast;
        },
        (error: unknown) => {
          // Not remembered as an answer: the next look tries again.
          answers.delete(key);
          const old = kept.get(key);
          if (old && deps.now() - old.asked < KEEP_MS) return old;
          throw error;
        },
      );
      answers.set(key, { at: asked, answer });
      return answer;
    },
  };
}

/** What was kept, leaving out anything that isn't a forecast. */
function readKept({ kept }: OpenMeteoDeps): Map<string, Forecast> {
  try {
    const raw = JSON.parse(kept.read() ?? '{}') as Record<string, Forecast>;
    return new Map(
      Object.entries(raw).filter(([, f]) => typeof f.asked === 'number' && Array.isArray(f.days)),
    );
  } catch {
    return new Map();
  }
}
