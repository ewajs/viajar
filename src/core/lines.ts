/**
 * Measuring along a line on the map: where its middle is (for its label) and its first part
 * (for drawing it on little by little). Lengths are in degrees on a flat sheet, with
 * longitudes narrowed by the latitude: good enough to split a line, not to measure a trip.
 */
import type { LatLng } from './providers.ts';

/** For each point, the length of the line up to it. Empty for an empty line. */
export function lengthsAlong(points: readonly LatLng[]): number[] {
  const lengths: number[] = [];
  let total = 0;
  points.forEach((point, i) => {
    const prev = points[i - 1];
    if (prev) {
      const narrow = Math.cos((((prev[0] + point[0]) / 2) * Math.PI) / 180);
      total += Math.hypot(point[0] - prev[0], (point[1] - prev[1]) * narrow);
    }
    lengths.push(total);
  });
  return lengths;
}

/**
 * The line from its start up to a fraction (0 to 1) of its length, ending at a point made
 * for that. `lengths` is what `lengthsAlong` gave for these points.
 */
export function startOfLine(
  points: readonly LatLng[],
  lengths: readonly number[],
  fraction: number,
): LatLng[] {
  const first = points[0];
  if (!first) return [];
  const target = (lengths[lengths.length - 1] ?? 0) * Math.min(1, Math.max(0, fraction));
  const part: LatLng[] = [first];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as LatLng;
    const b = points[i] as LatLng;
    const before = lengths[i - 1] as number;
    const after = lengths[i] as number;
    if (after <= target) {
      part.push(b);
      continue;
    }
    const t = after === before ? 0 : (target - before) / (after - before);
    if (t > 0) part.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    break;
  }
  return part;
}

/** The point at a fraction of the line's length; `null` for an empty line. */
export function pointAlong(points: readonly LatLng[], fraction: number): LatLng | null {
  const part = startOfLine(points, lengthsAlong(points), fraction);
  return part[part.length - 1] ?? null;
}
