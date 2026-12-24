import { describe, expect, it } from 'vitest';
import { FORECAST_ANSWER } from './weather.fixture.ts';
import { monthlyClimate, parseClimate, parseForecast, skyOf } from './weather.ts';

describe('skyOf', () => {
  it('maps every WMO code Open-Meteo documents', () => {
    const skies = {
      clear: [0, 1],
      partly: [2],
      cloudy: [3],
      fog: [45, 48],
      rain: [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82],
      snow: [71, 73, 75, 77, 85, 86],
      storm: [95, 96, 99],
    } as const;
    for (const [sky, codes] of Object.entries(skies))
      for (const code of codes) expect(skyOf(code), `code ${code}`).toBe(sky);
  });

  it('reads a code it does not know as cloudy', () => {
    expect(skyOf(42)).toBe('cloudy');
  });
});

describe('parseForecast', () => {
  const days = parseForecast(FORECAST_ANSWER);

  it('reads the recorded answer, leaving out the last day, which is incomplete', () => {
    expect(days).toHaveLength(15);
    expect(days[0]).toEqual({
      date: '2026-12-24',
      high: 32.1,
      low: 16.9,
      rainChance: 0,
      gusts: 59,
      sky: 'partly',
    });
    expect(days.at(-1)).toMatchObject({ date: '2027-01-07', rainChance: 75, sky: 'clear' });
  });

  it('stops at the first day with something missing', () => {
    const answer = {
      daily: {
        time: ['2026-01-01', '2026-01-02', '2026-01-03'],
        weather_code: [95, null, 0],
        temperature_2m_max: [30, 31, 32],
        temperature_2m_min: [15, 16, 17],
        precipitation_probability_max: [80.4, 10, 0],
        wind_gusts_10m_max: [70.6, 20, 20],
      },
    };
    expect(parseForecast(answer)).toEqual([
      { date: '2026-01-01', high: 30, low: 15, rainChance: 80, gusts: 71, sky: 'storm' },
    ]);
  });

  it('refuses what is not a forecast', () => {
    expect(() => parseForecast(null)).toThrow(/daily dates/);
    expect(() => parseForecast({ error: true, reason: 'Latitude must be in range' })).toThrow();
    expect(() => parseForecast({ daily: { time: ['2026-01-01'] } })).toThrow(/weather_code/);
    expect(() =>
      parseForecast({
        daily: {
          time: ['2026-01-01'],
          weather_code: ['sunny'],
          temperature_2m_max: [1],
          temperature_2m_min: [1],
          precipitation_probability_max: [1],
          wind_gusts_10m_max: [1],
        },
      }),
    ).toThrow(/weather_code/);
  });
});

describe('monthlyClimate', () => {
  /** Two whole years: every day of month m has a high of m, a low of -m and `rain(date)` mm. */
  const history = (rain: (date: string) => number | null) => {
    const time: string[] = [];
    for (let day = Date.UTC(2023, 0, 1); day < Date.UTC(2025, 0, 1); day += 86_400_000)
      time.push(new Date(day).toISOString().slice(0, 10));
    const month = (date: string) => Number(date.slice(5, 7));
    return {
      daily: {
        time,
        temperature_2m_max: time.map((date) => (rain(date) === null ? null : month(date))),
        temperature_2m_min: time.map((date) => (rain(date) === null ? null : -month(date))),
        precipitation_sum: time.map(rain),
      },
    };
  };

  it('averages highs and lows by month and counts days from 1 mm', () => {
    // The first three days of every month: 1 mm, 5 mm and 0.9 mm, which doesn't count.
    const months = monthlyClimate(
      history((date) => ({ '01': 1, '02': 5, '03': 0.9 })[date.slice(8)] ?? 0),
    );
    expect(months).toHaveLength(12);
    expect(months[0]).toEqual({ high: 1, low: -1, wetDays: 2 });
    expect(months[11]).toEqual({ high: 12, low: -12, wetDays: 2 });
  });

  it('scales wet days to the whole month when days are missing', () => {
    // January 2023 is unknown; in January 2024 it rains every day.
    const months = monthlyClimate(
      history((date) => (date.startsWith('2023-01') ? null : date.startsWith('2024-01') ? 3 : 0)),
    );
    expect(months[0]).toEqual({ high: 1, low: -1, wetDays: 31 });
    // 2024 is a leap year: February has 28.5 days on average.
    expect(monthlyClimate(history(() => 2))[1]?.wetDays).toBe(28.5);
  });

  it('refuses an answer without a month', () => {
    const answer = history(() => 0);
    const until = answer.daily.time.indexOf('2023-12-01');
    const cut = {
      daily: Object.fromEntries(
        Object.entries(answer.daily).map(([k, v]) => [k, v.slice(0, until)]),
      ),
    };
    expect(() => monthlyClimate(cut)).toThrow(/month 12/);
    expect(() => monthlyClimate({})).toThrow();
  });
});

describe('parseClimate', () => {
  const twelve = (value: number) => Array.from({ length: 12 }, () => value);

  it('gives twelve months by place and skips broken entries', () => {
    const climate = parseClimate({
      years: [2017, 2025],
      places: {
        barreal: { pos: [-31.6, -69.5], high: twelve(20), low: twelve(5), wetDays: twelve(1.5) },
        short: { pos: [0, 0], high: [20], low: twelve(5), wetDays: twelve(1) },
        text: 'nope',
      },
    });
    expect([...climate.keys()]).toEqual(['barreal']);
    expect(climate.get('barreal')).toHaveLength(12);
    expect(climate.get('barreal')?.[6]).toEqual({ high: 20, low: 5, wetDays: 1.5 });
  });

  it('gives no places for anything else', () => {
    expect(parseClimate(null).size).toBe(0);
    expect(parseClimate({ places: [] }).size).toBe(0);
  });
});
