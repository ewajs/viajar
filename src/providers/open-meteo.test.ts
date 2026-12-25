import { describe, expect, it } from 'vitest';
import { FORECAST_ANSWER } from '../core/weather.fixture.ts';
import { createOpenMeteo } from './open-meteo.ts';

/** A network that answers what it's told and remembers what it was asked. */
function setup(answer: () => Response = () => Response.json(FORECAST_ANSWER)) {
  const asked: string[] = [];
  const clock = { now: 0 };
  const twelve = (value: number) => Array.from({ length: 12 }, () => value);
  const climate = {
    places: {
      barreal: { pos: [-31.6436, -69.4715], high: twelve(25), low: twelve(8), wetDays: twelve(2) },
    },
  };
  const shelf = { text: null as string | null };
  const deps = {
    fetch: (input: Parameters<typeof fetch>[0]) => {
      asked.push(String(input));
      return Promise.resolve(answer());
    },
    now: () => clock.now,
    kept: { read: () => shelf.text, write: (text: string) => void (shelf.text = text) },
  };
  const weather = createOpenMeteo(climate, deps);
  /** The app opened again, with what was kept. */
  const reopened = () => createOpenMeteo(climate, deps);
  return { weather, asked, clock, reopened };
}

describe('createOpenMeteo', () => {
  it('knows the climate of the places in the file, offline', () => {
    const { weather, asked } = setup();
    expect(weather.climate('barreal')?.[0]).toEqual({ high: 25, low: 8, wetDays: 2 });
    expect(weather.climate('atlantis')).toBeNull();
    expect(asked).toEqual([]);
  });

  it('asks for sixteen days with the coordinates and nothing else', async () => {
    const { weather, asked } = setup();
    const { days } = await weather.forecast([-31.6436, -69.4715]);
    expect(days).toHaveLength(15);
    const url = new URL(asked[0] ?? '');
    expect(url.origin + url.pathname).toBe('https://api.open-meteo.com/v1/forecast');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      latitude: '-31.6436',
      longitude: '-69.4715',
      daily:
        'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_gusts_10m_max',
      forecast_days: '16',
      timezone: 'auto',
    });
  });

  it('remembers an answer for an hour, by place', async () => {
    const { weather, asked, clock } = setup();
    await weather.forecast([-31.6436, -69.4715]);
    clock.now = 59 * 60 * 1000;
    await weather.forecast([-31.6436, -69.4715]);
    expect(asked).toHaveLength(1);
    await weather.forecast([-32.5916, -69.3462]);
    expect(asked).toHaveLength(2);
    clock.now = 61 * 60 * 1000;
    await weather.forecast([-31.6436, -69.4715]);
    expect(asked).toHaveLength(3);
  });

  it('rejects a failure and asks again the next time', async () => {
    let fail = true;
    const { weather, asked } = setup(() =>
      fail ? new Response('{"error":true}', { status: 429 }) : Response.json(FORECAST_ANSWER),
    );
    await expect(weather.forecast([-31.6436, -69.4715])).rejects.toThrow(/429/);
    fail = false;
    expect((await weather.forecast([-31.6436, -69.4715])).days).toHaveLength(15);
    expect(asked).toHaveLength(2);
  });

  it('keeps the last forecast for when there’s no signal, for four days', async () => {
    let signal = true;
    const { weather, clock, reopened } = setup(() => {
      if (!signal) throw new TypeError('offline');
      return Response.json(FORECAST_ANSWER);
    });
    await weather.forecast([-31.6436, -69.4715]);
    signal = false;
    clock.now = 20 * 60 * 60 * 1000;
    const kept = await reopened().forecast([-31.6436, -69.4715]);
    expect(kept.asked).toBe(0);
    expect(kept.days).toHaveLength(15);
    clock.now = 5 * 24 * 60 * 60 * 1000;
    await expect(reopened().forecast([-31.6436, -69.4715])).rejects.toThrow('offline');
  });

  it('rejects an answer that is not a forecast', async () => {
    const { weather } = setup(() => Response.json({ hello: 'world' }));
    await expect(weather.forecast([-31.6436, -69.4715])).rejects.toThrow(/Open-Meteo/);
  });
});
