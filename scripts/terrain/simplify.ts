/**
 * The geometry the base map script needs: thinning lines, cutting rings at a rectangle and
 * measuring them. Plain functions on `[lng, lat]` pairs, in degrees.
 */
import type { Box } from '../../src/core/terrain.ts';

export type Point = readonly [number, number];

/** How far a point may stray from the thinned line, in degrees; it may vary from place to place. */
export type Tolerance = (point: Point) => number;

/** Distance from `p` to the segment `a`–`b`, in degrees. */
function distance(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length2 = dx * dx + dy * dy;
  const t =
    length2 === 0
      ? 0
      : Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/**
 * Thins a line (Douglas–Peucker): keeps both ends, and of the points between only those
 * that stray from the thinned line by more than the tolerance where they are.
 */
export function simplifyLine(points: readonly Point[], tolerance: Tolerance): Point[] {
  if (points.length <= 2) return [...points];
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const pending: [number, number][] = [[0, points.length - 1]];
  for (let span = pending.pop(); span; span = pending.pop()) {
    const [first, last] = span;
    const a = points[first] as Point;
    const b = points[last] as Point;
    let worst = 1;
    let at = -1;
    for (let i = first + 1; i < last; i++) {
      const p = points[i] as Point;
      const ratio = distance(p, a, b) / tolerance(p);
      if (ratio > worst) {
        worst = ratio;
        at = i;
      }
    }
    if (at < 0) continue;
    keep[at] = 1;
    pending.push([first, at], [at, last]);
  }
  return points.filter((_, i) => keep[i]);
}

/**
 * Thins a closed ring (first point repeated at the end). It is cut in two at its first point
 * and at the one farthest from it. Returns `null` when what's left has no area.
 */
export function simplifyRing(ring: readonly Point[], tolerance: Tolerance): Point[] | null {
  if (ring.length < 4) return null;
  const start = ring[0] as Point;
  let far = 0;
  let farthest = 0;
  for (let i = 1; i < ring.length - 1; i++) {
    const p = ring[i] as Point;
    const d = Math.hypot(p[0] - start[0], p[1] - start[1]);
    if (d > farthest) {
      farthest = d;
      far = i;
    }
  }
  const out = [
    ...simplifyLine(ring.slice(0, far + 1), tolerance),
    ...simplifyLine(ring.slice(far), tolerance).slice(1),
  ];
  return out.length >= 4 ? out : null;
}

/** A ring's area in square degrees, always positive. */
export function ringArea(ring: readonly Point[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const a = ring[i] as Point;
    const b = ring[i + 1] as Point;
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum) / 2;
}

/**
 * The part of a closed ring inside a box (Sutherland–Hodgman), closed again; `null` when
 * nothing is. A ring that leaves and comes back is joined along the box's edge, which is fine
 * for filling as long as that edge is never on screen.
 */
export function clipRing(ring: readonly Point[], box: Box): Point[] | null {
  type Side = { inside: (p: Point) => boolean; cross: (a: Point, b: Point) => Point };
  const atLng = (lng: number) => (a: Point, b: Point) =>
    [lng, a[1] + ((b[1] - a[1]) * (lng - a[0])) / (b[0] - a[0])] as const;
  const atLat = (lat: number) => (a: Point, b: Point) =>
    [a[0] + ((b[0] - a[0]) * (lat - a[1])) / (b[1] - a[1]), lat] as const;
  const sides: Side[] = [
    { inside: (p) => p[0] >= box.west, cross: atLng(box.west) },
    { inside: (p) => p[0] <= box.east, cross: atLng(box.east) },
    { inside: (p) => p[1] >= box.south, cross: atLat(box.south) },
    { inside: (p) => p[1] <= box.north, cross: atLat(box.north) },
  ];
  let points: Point[] = ring.slice(0, -1);
  for (const side of sides) {
    const next: Point[] = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i] as Point;
      const b = points[(i + 1) % points.length] as Point;
      if (side.inside(a)) next.push(a);
      if (side.inside(a) !== side.inside(b)) next.push(side.cross(a, b));
    }
    points = next;
    if (points.length < 3) return null;
  }
  return [...points, points[0] as Point];
}

/** The parts of a line inside a box: whole points only, so a part ends at its last point inside. */
export function clipLine(points: readonly Point[], box: Box): Point[][] {
  const inside = (p: Point) =>
    p[0] >= box.west && p[0] <= box.east && p[1] >= box.south && p[1] <= box.north;
  const parts: Point[][] = [];
  let part: Point[] = [];
  for (const p of points) {
    if (inside(p)) part.push(p);
    else {
      if (part.length > 1) parts.push(part);
      part = [];
    }
  }
  if (part.length > 1) parts.push(part);
  return parts;
}

/** Rounds to a number of decimals and drops points that became equal to the one before. */
export function round(points: readonly Point[], decimals: number): Point[] {
  const k = 10 ** decimals;
  const out: Point[] = [];
  for (const [lng, lat] of points) {
    const p = [Math.round(lng * k) / k, Math.round(lat * k) / k] as const;
    const prev = out[out.length - 1];
    if (!prev || prev[0] !== p[0] || prev[1] !== p[1]) out.push(p);
  }
  return out;
}
