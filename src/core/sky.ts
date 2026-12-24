/** The Moon and the Sun, to a minute or two: enough to pick a night for stars or an hour to arrive. */
import type { LatLng } from './providers.ts';

const DAY = 86_400_000;
/** Mean length of a lunation, in days, and a new moon to count from. */
const LUNATION = 29.530588853;
const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);

export interface Moon {
  /** 0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter. */
  readonly phase: number;
  /** How much of the disc is lit, 0 to 1. */
  readonly lit: number;
}

/** The Moon on the night of a date in Argentina (midnight, UTC-3). */
export function moonOn(date: string): Moon {
  const midnight = Date.parse(`${date}T00:00:00Z`) + DAY + 3 * 3_600_000;
  const age = ((((midnight - NEW_MOON) / DAY) % LUNATION) + LUNATION) % LUNATION;
  const phase = age / LUNATION;
  return { phase, lit: (1 - Math.cos(2 * Math.PI * phase)) / 2 };
}

/** Dark enough for the Milky Way: a thin moon that's gone early or up late. */
export const isDarkNight = (date: string): boolean => moonOn(date).lit < 0.25;

/**
 * Sunrise and sunset in hours of Argentine time (UTC-3), by the usual low-precision
 * formulas; `null` where the Sun doesn't rise or set.
 * @example sunOn('2026-12-21', [-34.6, -58.4]).set // about 20.1
 */
export function sunOn(date: string, [lat, lng]: LatLng): { rise: number; set: number } | null {
  const rad = Math.PI / 180;
  const days = (Date.parse(`${date}T12:00:00Z`) - Date.UTC(2000, 0, 1, 12)) / DAY;
  const anomaly = (357.5291 + 0.98560028 * days) * rad;
  const centre = 1.9148 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly);
  const longitude = anomaly + (centre + 282.9372) * rad;
  const declination = Math.asin(Math.sin(longitude) * Math.sin(23.44 * rad));
  // How far solar noon is from 12, in hours.
  const equation = (-0.0053 * Math.sin(anomaly) + 0.0069 * Math.sin(2 * longitude)) * 24;
  const noon = 12 - lng / 15 - 3 - equation * -1;
  // The Sun's upper edge, with refraction: 0.833° below the horizon.
  const cos =
    (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * Math.sin(declination)) /
    (Math.cos(lat * rad) * Math.cos(declination));
  if (Math.abs(cos) > 1) return null;
  const half = Math.acos(cos) / rad / 15;
  return { rise: noon - half, set: noon + half };
}
