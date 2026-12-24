/**
 * Builds the map's own offline base, committed under public/terrain/<version>/:
 *
 *   node scripts/terrain/build.ts            # both parts
 *   node scripts/terrain/build.ts elevation  # or only one: elevation, base
 *
 * - `dem/{z}/{x}/{y}.webp`: elevation, from the open Terrarium tiles (Mapzen), rounded to
 *   whole metres with the sea flattened, as lossless WebP.
 * - `base.json`: sea, lakes, rivers, borders and names from Natural Earth (public domain),
 *   thinned and rounded.
 *
 * Downloads are kept in .cache/terrain/, so a second run touches no network. A rebuild that
 * changes any file needs a new TERRAIN_VERSION (src/core/terrain.ts). See docs/guides/map.md.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import {
  ELEVATION_TIERS,
  latOfTileY,
  metresOf,
  SOUTHERN_LIMIT,
  terrariumOf,
  TERRAIN_VERSION,
  tilesOf,
  type Box,
  type Tile,
} from '../../src/core/terrain.ts';
import {
  clipLine,
  clipRing,
  ringArea,
  round,
  simplifyLine,
  simplifyRing,
  type Point,
} from './simplify.ts';

const root = new URL('../../', import.meta.url);
const cache = new URL('.cache/terrain/', root);
const out = new URL(`public/terrain/${TERRAIN_VERSION}/`, root);

const TERRARIUM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';
/** A tagged release, so a rebuild gets the same shapes. */
const NATURAL_EARTH =
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson';

async function download(url: string, file: URL): Promise<Buffer> {
  if (existsSync(file)) return readFileSync(file);
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${response.status} ${url}`);
      const data = Buffer.from(await response.arrayBuffer());
      mkdirSync(new URL('.', file), { recursive: true });
      writeFileSync(file, data);
      return data;
    } catch (error) {
      if (attempt === 4) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
    }
  }
}

// ---- Elevation

const TILE = 256;

/** One tile: whole metres, nothing below sea level, nothing south of the map's end. */
async function elevationTile({ z, x, y }: Tile): Promise<number> {
  const png = await download(
    `${TERRARIUM}/${z}/${x}/${y}.png`,
    new URL(`terrarium/${z}/${x}/${y}.png`, cache),
  );
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== TILE || info.height !== TILE || info.channels !== 3)
    throw new Error(`${z}/${x}/${y}: expected a ${TILE} px RGB tile`);
  for (let row = 0; row < TILE; row++) {
    const beyond = latOfTileY(y + (row + 0.5) / TILE, z) < SOUTHERN_LIMIT;
    for (let i = row * TILE * 3; i < (row + 1) * TILE * 3; i += 3) {
      const metres = metresOf(data[i] as number, data[i + 1] as number, data[i + 2] as number);
      [data[i], data[i + 1], data[i + 2]] = terrariumOf(beyond ? 0 : Math.max(0, metres));
    }
  }
  const raw = { raw: { width: TILE, height: TILE, channels: 3 } } as const;
  const webp = await sharp(data, raw).webp({ lossless: true, effort: 6 }).toBuffer();
  // Lossless must mean it: the bytes are numbers, not a picture.
  const back = await sharp(webp).removeAlpha().raw().toBuffer();
  if (!back.equals(data)) throw new Error(`${z}/${x}/${y}: WebP didn't keep the elevations`);
  const file = new URL(`dem/${z}/${x}/${y}.webp`, out);
  mkdirSync(new URL('.', file), { recursive: true });
  writeFileSync(file, webp);
  return webp.length;
}

async function buildElevation(): Promise<void> {
  rmSync(new URL('dem/', out), { recursive: true, force: true });
  for (const tier of ELEVATION_TIERS) {
    const tiles = tilesOf(tier);
    const sizes = new Map<number, number>();
    let next = 0;
    const worker = async () => {
      for (let tile = tiles[next++]; tile; tile = tiles[next++]) {
        const bytes = await elevationTile(tile);
        sizes.set(tile.z, (sizes.get(tile.z) ?? 0) + bytes);
      }
    };
    await Promise.all(Array.from({ length: 8 }, worker));
    for (const [z, bytes] of [...sizes].sort((a, b) => a[0] - b[0]))
      console.log(
        `elevation ${tier.id} z${z}: ${tiles.filter((t) => t.z === z).length} tiles, ${kb(bytes)}`,
      );
  }
}

// ---- Base map

interface Feature {
  readonly properties: Record<string, string | number | null>;
  readonly geometry: {
    readonly type: string;
    readonly coordinates: unknown;
  } | null;
}

async function naturalEarth(name: string): Promise<Feature[]> {
  const file = `${name}.geojson`;
  const text = await download(`${NATURAL_EARTH}/${file}`, new URL(`ne/${file}`, cache));
  return (JSON.parse(text.toString('utf8')) as { features: Feature[] }).features;
}

/** A polygon or multipolygon's rings, outer ones and holes alike. */
function ringsOf(feature: Feature): Point[][] {
  const g = feature.geometry;
  if (g?.type === 'Polygon') return g.coordinates as Point[][];
  if (g?.type === 'MultiPolygon') return (g.coordinates as Point[][][]).flat();
  return [];
}
/** Only the outer ring of each polygon. */
function outerRingsOf(feature: Feature): Point[][] {
  const g = feature.geometry;
  if (g?.type === 'Polygon') return [(g.coordinates as Point[][])[0] as Point[]];
  if (g?.type === 'MultiPolygon')
    return (g.coordinates as Point[][][]).map((polygon) => polygon[0] as Point[]);
  return [];
}
function linesOf(feature: Feature): Point[][] {
  const g = feature.geometry;
  if (g?.type === 'LineString') return [g.coordinates as Point[]];
  if (g?.type === 'MultiLineString') return g.coordinates as Point[][];
  return [];
}

/** What the base map draws: the far tier's box, down to where the map ends. */
const WIDE: Box = { west: -135, south: SOUTHERN_LIMIT, east: 0, north: 0 };
/** Where shapes keep their detail: Argentina and its neighbours' near side. */
const NEAR: Box = { west: -78, south: -58, east: -50, north: -18 };
/** The sea's outer edge: past anything the view can reach (VIEW_LIMITS). */
const SEA: Box = { west: -160, south: -80, east: 20, north: 0 };

const within = (p: Point, box: Box) =>
  p[0] >= box.west && p[0] <= box.east && p[1] >= box.south && p[1] <= box.north;
const touches = (points: readonly Point[], box: Box) => points.some((p) => within(p, box));

/** Degrees a shape may be off: about 900 m near, 6 km far away. */
const tolerance = (p: Point) => (within(p, NEAR) ? 0.008 : 0.06);
/** Islands and lakes smaller than this (square degrees) are left out: about 35 and 1200 km². */
const smallest = (p: Point) => (within(p, NEAR) ? 0.0035 : 0.12);
const DECIMALS = 3;

/** Islands that stay whatever their size: the Malvinas and the Georgias are drawn whole. */
const ALWAYS: Box[] = [
  { west: -61.5, south: -52.5, east: -57.6, north: -51 },
  { west: -38.3, south: -55, east: -35.7, north: -53.9 },
];

const key = (p: Point) => `${p[0]},${p[1]}`;

async function buildBase(): Promise<void> {
  const features: object[] = [];
  const add = (t: string, type: string, coordinates: unknown, more: object = {}) =>
    features.push({ type: 'Feature', properties: { t, ...more }, geometry: { type, coordinates } });
  /** Points that survived thinning, so a second shape along the same edge keeps the same ones. */
  const kept = new Set<string>();
  const remember = (points: readonly Point[]) => points.forEach((p) => kept.add(key(p)));

  // Land: thinned once, and used twice. Its rings are the holes of the sea.
  const land: Point[][] = [];
  for (const name of ['ne_10m_land', 'ne_10m_minor_islands'])
    for (const feature of await naturalEarth(name))
      for (const ring of outerRingsOf(feature)) {
        if (!touches(ring, WIDE)) continue;
        const clipped = clipRing(ring, WIDE);
        if (!clipped) continue;
        const first = clipped[0] as Point;
        const must = ALWAYS.some((box) => within(first, box));
        if (!must && ringArea(clipped) < smallest(first)) continue;
        const thin = simplifyRing(clipped, must ? () => 0.004 : tolerance);
        if (!thin) continue;
        remember(thin);
        land.push(round(thin, DECIMALS));
      }
  const seaEdge: Point[] = [
    [SEA.west, SEA.south],
    [SEA.east, SEA.south],
    [SEA.east, SEA.north],
    [SEA.west, SEA.north],
    [SEA.west, SEA.south],
  ];
  add('sea', 'Polygon', [seaEdge, ...land]);

  // Borders between countries, each drawn once.
  for (const feature of await naturalEarth('ne_10m_admin_0_boundary_lines_land'))
    for (const line of linesOf(feature))
      for (const part of clipLine(line, WIDE)) {
        const thin = simplifyLine(part, tolerance);
        remember(thin);
        add('country', 'LineString', round(thin, DECIMALS));
      }

  // Everything that isn't Argentina, to wash it out. Argentina's outline runs along the
  // coast and the borders above, and keeps exactly the points they kept.
  const countries = await naturalEarth('ne_10m_admin_0_countries');
  const argentina: Point[][] = [];
  for (const feature of countries) {
    // The Malvinas and the Georgias and Sandwich del Sur as Argentine territory (ADR 0007).
    if (!['ARG', 'FLK', 'SGS'].includes(String(feature.properties.ADM0_A3))) continue;
    for (const ring of outerRingsOf(feature)) {
      const thin = ring.filter((p) => kept.has(key(p)));
      if (thin.length < 3) continue;
      argentina.push(round([...thin, thin[0] as Point], DECIMALS));
    }
  }
  add('abroad', 'Polygon', [seaEdge, ...argentina]);

  // Provinces.
  const provinces = Object.fromEntries(
    (await naturalEarth('ne_10m_admin_1_states_provinces'))
      .filter((f) => f.properties.adm0_a3 === 'ARG')
      .map((f) => [String(f.properties.name), f]),
  );
  for (const feature of await naturalEarth('ne_10m_admin_1_states_provinces_lines')) {
    const sides = String(feature.properties.NAME).split(' - ');
    if (feature.properties.ADM0_A3 !== 'ARG' || !sides.every((side) => side in provinces)) continue;
    for (const line of linesOf(feature))
      add('province', 'LineString', round(simplifyLine(line, tolerance), DECIMALS));
  }

  // Lakes and rivers: every one of some size near, only the great ones far away.
  for (const feature of await naturalEarth('ne_10m_lakes')) {
    const rings: Point[][] = [];
    for (const ring of ringsOf(feature).slice(0, 1)) {
      const first = ring[0] as Point;
      if (!within(first, WIDE) || ringArea(ring) < smallest(first)) continue;
      const thin = simplifyRing(ring, tolerance);
      if (thin) rings.push(round(thin, DECIMALS));
    }
    if (rings.length) add('lake', 'Polygon', rings);
  }
  for (const feature of await naturalEarth('ne_10m_rivers_lake_centerlines')) {
    const rank = Number(feature.properties.scalerank);
    for (const line of linesOf(feature)) {
      const near = line.some((p) => within(p, NEAR));
      if (rank > (near ? 8 : 3)) continue;
      for (const part of clipLine(line, WIDE)) {
        const thin = round(simplifyLine(part, tolerance), DECIMALS);
        // 1 for the Paraná, 3 for a stream.
        if (thin.length > 1)
          add('river', 'LineString', thin, { r: rank <= 3 ? 1 : rank <= 6 ? 2 : 3 });
      }
    }
  }

  // Names. Provinces sit where Natural Earth puts them unless that's a bad spot for us.
  const moved: Record<string, Point> = {
    'Buenos Aires': [-60.3, -36.9],
    Salta: [-64.9, -24.6],
    'Tierra del Fuego': [-67.6, -54.35],
    Chubut: [-68.4, -43.9],
  };
  for (const [name, feature] of Object.entries(provinces)) {
    const at: Point = moved[name] ?? [
      Number(feature.properties.longitude),
      Number(feature.properties.latitude),
    ];
    const city = name === 'Ciudad de Buenos Aires';
    add('name', 'Point', round([at], 2)[0], {
      n: city ? 'CABA' : name,
      k: city ? 'city' : 'province',
    });
  }
  // Ours, in Spanish as Argentine maps print them (ADR 0007, 0011).
  const names: [string, string, Point][] = [
    ['argentina', 'Argentina', [-64.6, -35.3]],
    ['country', 'Chile', [-71.3, -32.2]],
    ['country', 'Uruguay', [-56, -32.9]],
    ['country', 'Paraguay', [-58.3, -23.4]],
    ['country', 'Bolivia', [-64.6, -17.2]],
    ['country', 'Brasil', [-51.5, -13.5]],
    ['country', 'Perú', [-74.8, -10.5]],
    ['island', 'Islas Malvinas', [-59.3, -52.55]],
    ['island', 'Islas Georgias del Sur', [-36.8, -55.15]],
    ['sea', 'Mar Argentino', [-61.2, -45.4]],
    ['sea', 'Océano Atlántico', [-44, -38]],
    ['sea', 'Océano Pacífico', [-86, -34]],
  ];
  for (const [k, n, at] of names) add('name', 'Point', at, { n, k });

  const file = new URL('base.json', out);
  mkdirSync(out, { recursive: true });
  writeFileSync(file, JSON.stringify({ type: 'FeatureCollection', features }));
  const count = (t: string) =>
    features.filter((f) => (f as { properties: { t: string } }).properties.t === t).length;
  console.log(
    `base.json: ${kb(statSync(file).size)}; ${land.length} islands and continents, ` +
      `${count('lake')} lakes, ${count('river')} rivers, ${count('province')} province borders`,
  );
}

const kb = (bytes: number) => `${Math.round(bytes / 1024)} KB`;

const only = process.argv[2];
if (only !== undefined && only !== 'elevation' && only !== 'base')
  throw new Error('Usage: node scripts/terrain/build.ts [elevation|base]');
if (only !== 'base') await buildElevation();
if (only !== 'elevation') await buildBase();
