/**
 * Where our own offline base map lives and what it covers: the one thing the script that
 * builds it (`scripts/terrain`) and the map that draws it (`src/map`) must agree on.
 * See docs/guides/map.md.
 */

/**
 * Part of every terrain address (`terrain/<version>/…`). The browser keeps terrain forever
 * under its name, so a rebuild that changes any file needs a new number.
 */
export const TERRAIN_VERSION = 1;

/** A rectangle in degrees. */
export interface Box {
  readonly west: number;
  readonly south: number;
  readonly east: number;
  readonly north: number;
}

/** A square of the web's usual tile pyramid: zoom, column, and row counted from the north. */
export interface Tile {
  readonly z: number;
  readonly x: number;
  readonly y: number;
}

/** A set of elevation tiles: every tile touching `box`, at each zoom from `minzoom` to `maxzoom`. */
export interface ElevationTier {
  readonly id: string;
  readonly minzoom: number;
  readonly maxzoom: number;
  readonly box: Box;
}

/**
 * Elevation comes in two sets. `far` is coarse and wide, so a desktop window showing the whole
 * country has relief to its edges; `near` is finer, for Argentina and what a road trip crosses
 * into. The far box is exactly the six zoom 3 tiles around South America below the equator.
 */
export const ELEVATION_TIERS = [
  {
    id: 'far',
    minzoom: 3,
    maxzoom: 5,
    box: { west: -135, south: -66.5, east: 0, north: 0 },
  },
  {
    id: 'near',
    minzoom: 6,
    maxzoom: 7,
    box: { west: -76, south: -56, east: -52, north: -20 },
  },
] as const satisfies readonly ElevationTier[];

/**
 * The map ends here. Nothing is drawn south of it: Antarctica is out of scope for a road trip,
 * and 60° S is where the Antarctic Treaty begins.
 */
export const SOUTHERN_LIMIT = -60;

/** As far as the view may wander: inside what the far tier and the base map cover. */
export const VIEW_LIMITS: Box = { west: -132, south: -74, east: -3, north: -1 };

/** What a view of the whole country frames, the Malvinas included. */
export const ARGENTINA: Box = { west: -73.6, south: -55.1, east: -53.6, north: -21.7 };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** The column of the tile holding a longitude, as a fraction: 2.5 is the middle of column 2. */
export const tileX = (lng: number, z: number): number => ((lng + 180) / 360) * 2 ** z;

/** The row of the tile holding a latitude, as a fraction (Web Mercator). */
export function tileY(lat: number, z: number): number {
  const rad = (clamp(lat, -85.0511, 85.0511) * Math.PI) / 180;
  return ((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * 2 ** z;
}

/** The latitude of a row's northern edge; fractions give the latitudes inside it. */
export function latOfTileY(y: number, z: number): number {
  return (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;
}

/** The longitude of a column's western edge. */
export const lngOfTileX = (x: number, z: number): number => (x / 2 ** z) * 360 - 180;

/** Every tile at zoom `z` that shares some area with the box, row by row from the north-west. */
export function tilesIn(box: Box, z: number): Tile[] {
  // A box edge lying exactly on a tile edge doesn't claim the tile beyond it.
  const edge = 1e-9;
  const last = 2 ** z - 1;
  const x0 = clamp(Math.floor(tileX(box.west, z) + edge), 0, last);
  const x1 = clamp(Math.ceil(tileX(box.east, z) - edge) - 1, 0, last);
  const y0 = clamp(Math.floor(tileY(box.north, z) + edge), 0, last);
  const y1 = clamp(Math.ceil(tileY(box.south, z) - edge) - 1, 0, last);
  const tiles: Tile[] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) tiles.push({ z, x, y });
  return tiles;
}

/** All the tiles of a tier. */
export function tilesOf(tier: ElevationTier): Tile[] {
  const tiles: Tile[] = [];
  for (let z = tier.minzoom; z <= tier.maxzoom; z++) tiles.push(...tilesIn(tier.box, z));
  return tiles;
}

/**
 * The rectangle the view is held in, for a window of a given shape (width over height). It
 * is Argentina with room around it for panels to cover (`room` times its size), widened or
 * heightened to the window's shape so that the whole country fits on a phone and on a wide
 * screen alike, and never beyond `VIEW_LIMITS`.
 */
export function viewLimits(aspect: number, room = 2.2): Box {
  const midX = (tileX(ARGENTINA.west, 0) + tileX(ARGENTINA.east, 0)) / 2;
  const midY = (tileY(ARGENTINA.north, 0) + tileY(ARGENTINA.south, 0)) / 2;
  let width = (tileX(ARGENTINA.east, 0) - tileX(ARGENTINA.west, 0)) * room;
  let height = (tileY(ARGENTINA.south, 0) - tileY(ARGENTINA.north, 0)) * room;
  if (width / height < aspect) width = height * aspect;
  else height = width / aspect;
  return {
    west: Math.max(VIEW_LIMITS.west, lngOfTileX(midX - width / 2, 0)),
    east: Math.min(VIEW_LIMITS.east, lngOfTileX(midX + width / 2, 0)),
    north: Math.min(VIEW_LIMITS.north, latOfTileY(midY - height / 2, 0)),
    south: Math.max(VIEW_LIMITS.south, latOfTileY(midY + height / 2, 0)),
  };
}

/**
 * Elevation in metres as the three bytes of a Terrarium pixel, and back. We store whole
 * metres, so blue (the fraction) is always 0.
 */
export function terrariumOf(metres: number): [number, number, number] {
  const value = Math.round(metres) + 32768;
  return [value >> 8, value & 255, 0];
}
export const metresOf = (r: number, g: number, b: number): number => r * 256 + g + b / 256 - 32768;
