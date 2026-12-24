/**
 * Chooses the legs of our road network and writes data/generated/roads.json:
 *
 *   scripts/roads/network.sh build && scripts/roads/network.sh up
 *   npm run data:roads
 *
 * Between 300 places there are 45,000 routes; the app needs all their times, offline. So we
 * keep only the legs that matter, a "greedy spanner": going through every pair from nearest
 * to farthest, a pair gets its own leg only when chaining the ones already chosen would take
 * clearly longer than the real route. What's left is the road map one would draw by hand.
 *
 * It's done twice, over the network with any road and over the one that prefers asphalt, so
 * both kinds of driver find their way. See docs/guides/roads.md.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { GravelTolerance, LatLng } from '../../src/core/providers.ts';
import { createRoadTable, encodeLine, thinMarks, type RoadLeg } from '../../src/core/roads.ts';
import { readPlaces } from '../data/places.ts';
import { EXTRA_LEGS } from './extra.ts';

const NETWORKS: { url: string; gravel: GravelTolerance }[] = [
  { url: 'http://127.0.0.1:5056', gravel: 'avoid' },
  { url: 'http://127.0.0.1:5055', gravel: 'any' },
];
/** How much slower than the real route a chain may be: 5 % and six minutes. 3 % would double the file. */
const STRETCH = 1.05;
const SLACK_HOURS = 0.1;
/** A place this far from any road isn't where we think it is, in metres. */
const MAX_SNAP = 1500;
/** Past this the map lacks the last stretch, and it's added as slow gravel, in metres. */
const MISSING_METRES = 1000;
/** A straight line's length to a winding track's, and how fast one drives it, in km/h. */
const WINDING = 1.4;
const TRACK_SPEED = 25;
/** Shapes are simplified to this, in degrees: about 200 m, less than a pixel at zoom 9. */
const TOLERANCE = 0.002;

interface TableAnswer {
  code: string;
  durations: (number | null)[][];
  sources: { distance: number }[];
}
interface RouteAnswer {
  code: string;
  routes: {
    distance: number;
    duration: number;
    geometry: { coordinates: [number, number][] };
    legs: {
      steps: {
        geometry: { coordinates: [number, number][] };
        intersections: { location: [number, number]; classes?: string[] }[];
      }[];
    }[];
  }[];
}

const ask = async <T>(url: string): Promise<T> => {
  const response = await fetch(url);
  const answer = (await response.json()) as T & { code: string; message?: string };
  if (answer.code !== 'Ok')
    throw new Error(`${url.slice(0, 90)}: ${answer.code} ${answer.message}`);
  return answer;
};
const coordinate = ([lat, lng]: LatLng) => `${lng.toFixed(5)},${lat.toFixed(5)}`;

/** Metres between two nearby points given as OSRM does, longitude first. */
function metresBetween(a: [number, number], b: [number, number]): number {
  const x = (b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180);
  return Math.hypot(x, b[1] - a[1]) * 111_195;
}

/** Ramer-Douglas-Peucker: drops the points a straight line nearly passes through. */
function simplify(points: LatLng[]): LatLng[] {
  if (points.length < 3) return points;
  const [a, b] = [points[0]!, points.at(-1)!];
  const [dy, dx] = [b[0] - a[0], b[1] - a[1]];
  const length = Math.hypot(dx, dy);
  let far = 0;
  let at = 0;
  points.forEach((p, i) => {
    const d = length
      ? Math.abs(dy * (p[1] - a[1]) - dx * (p[0] - a[0])) / length
      : Math.hypot(p[0] - a[0], p[1] - a[1]);
    if (d > far) [far, at] = [d, i];
  });
  if (far <= TOLERANCE) return [a, b];
  return [...simplify(points.slice(0, at + 1)).slice(0, -1), ...simplify(points.slice(at))];
}

const cache = process.env.ROADS_DIR ?? new URL('../../.cache/roads', import.meta.url).pathname;
const stations = JSON.parse(readFileSync(`${cache}/fuel.json`, 'utf8')) as [number, number][];
/** A station this close to the route counts, in metres: a town the road goes round is worth the detour. */
const FUEL_METRES = 5000;
/** Stations by hundredth of a degree, so each stretch only looks at those around it. */
const cell = (lat: number, lng: number) => `${Math.floor(lat * 100)} ${Math.floor(lng * 100)}`;
const stationsIn = Map.groupBy(stations, ([lat, lng]) => cell(lat, lng));

/** Where there's fuel along a route, in km from its start. */
function fuelAlong(points: [number, number][]): number[] {
  const marks = new Set<number>();
  let metres = 0;
  points.forEach((point, i) => {
    const before = points[i - 1];
    // Long straights have few points: look every kilometre.
    const length = before ? metresBetween(before, point) : 0;
    const steps = Math.max(1, Math.ceil(length / 1000));
    for (let k = 1; k <= steps; k++) {
      const share = before ? k / steps : 1;
      const lng = before ? before[0] + (point[0] - before[0]) * share : point[0];
      const lat = before ? before[1] + (point[1] - before[1]) * share : point[1];
      for (let y = -5; y <= 5; y++)
        for (let x = -6; x <= 6; x++)
          for (const [slat, slng] of stationsIn.get(cell(lat + y / 100, lng + x / 100)) ?? [])
            if (metresBetween([lng, lat], [slng, slat]) < FUEL_METRES)
              marks.add(Math.round((metres + length * share) / 1000));
    }
    metres += length;
  });
  return thinMarks([...marks].sort((x, y) => x - y));
}

const places = readPlaces().filter((p) => !p.tour);
const coordinates = places.map((p) => coordinate(p.pos));

/** The route between two places in one network, measured and simplified. */
async function legBetween(url: string, a: number, b: number): Promise<RoadLeg> {
  const { routes } = await ask<RouteAnswer>(
    `${url}/route/v1/driving/${coordinates[a]};${coordinates[b]}?overview=full&geometries=geojson&steps=true`,
  );
  const route = routes[0]!;
  let unpaved = 0;
  for (const { geometry, intersections } of route.legs[0]!.steps) {
    // Each intersection says the class of the road after it, up to the next one.
    let rough = false;
    let next = 0;
    geometry.coordinates.forEach((point, i) => {
      const before = geometry.coordinates[i - 1];
      if (before && rough) unpaved += metresBetween(before, point);
      const mark = intersections[next];
      if (!mark || metresBetween(mark.location, point) > 1) return;
      rough = mark.classes?.includes('unpaved') ?? false;
      next++;
    });
  }
  const track = missing[a]! + missing[b]!;
  const points = route.geometry.coordinates.map(([lng, lat]): LatLng => [lat, lng]);
  return {
    a: places[a]!.id,
    b: places[b]!.id,
    hours: Math.round((route.duration / 3600 + track / TRACK_SPEED) * 100) / 100,
    km: Math.round((route.distance / 1000 + track) * 10) / 10,
    unpavedKm: Math.round((unpaved / 1000 + track) * 10) / 10,
    line: encodeLine(simplify(points)),
    fuel: fuelAlong(route.geometry.coordinates),
  };
}

/** Kilometres from each place to the nearest road the map has, when they matter. */
let missing: number[] = places.map(() => 0);

const index = new Map(places.map((p, i) => [p.id, i]));
const legs: RoadLeg[] = EXTRA_LEGS.filter((l) => index.has(l.a) && index.has(l.b));
const problems: string[] = [];
for (const { url, gravel } of NETWORKS) {
  const table = await ask<TableAnswer>(
    `${url}/table/v1/driving/${coordinates.join(';')}?annotations=duration`,
  );
  if (!missing.some(Boolean))
    missing = table.sources.map((s) =>
      s.distance > MISSING_METRES ? (s.distance / 1000) * WINDING : 0,
    );
  if (gravel === 'any')
    table.sources.forEach((s, i) => {
      if (s.distance > MAX_SNAP)
        problems.push(
          `${places[i]!.id} is ${Math.round(s.distance / 100) / 10} km from a road: that's added as a track`,
        );
    });
  const pairs: { a: number; b: number; hours: number }[] = [];
  for (let a = 0; a < places.length; a++)
    for (let b = a + 1; b < places.length; b++) {
      const seconds = table.durations[a]![b];
      if (seconds == null) continue;
      pairs.push({ a, b, hours: seconds / 3600 + (missing[a]! + missing[b]!) / TRACK_SPEED });
    }
  pairs.sort((x, y) => x.hours - y.hours);
  let chosen = createRoadTable(legs);
  let added = 0;
  for (const { a, b, hours } of pairs) {
    const chain = chosen.route(places[a]!.id, places[b]!.id, gravel);
    if (chain && chain.hours <= hours * STRETCH + SLACK_HOURS) continue;
    legs.push(await legBetween(url, a, b));
    chosen = createRoadTable(legs);
    added++;
  }
  console.log(`${gravel}: ${pairs.length} pairs, ${added} legs`);
}

const out = new URL('../../data/generated/', import.meta.url);
mkdirSync(out, { recursive: true });
const date = process.env.OSM_DATE;
if (!date) throw new Error('Set OSM_DATE to the day of the OpenStreetMap extract (YYYY-MM-DD).');
const lines = legs
  .toSorted((x, y) => `${x.a} ${x.b}`.localeCompare(`${y.a} ${y.b}`))
  .map((l) => JSON.stringify(l));
writeFileSync(new URL('roads.json', out), `{"date":"${date}","legs":[\n${lines.join(',\n')}\n]}\n`);
const alone = places.filter((p) => !legs.some((l) => l.a === p.id || l.b === p.id));
for (const p of alone) problems.push(`${p.id} has no road at all`);
console.log(`${legs.length} legs. ${problems.length ? `Check:\n  ${problems.join('\n  ')}` : ''}`);
