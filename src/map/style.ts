/**
 * What the map draws, bottom to top, as a MapLibre style: a list of layers, each one a way
 * of painting part of a source. Three groups, in this order on screen:
 *
 * 1. Our base (`baseLayers`): relief, sea, lakes, rivers, borders. Always there, offline too.
 * 2. Online detail (`detailGround`, `detailLabels`): streets and towns from OpenFreeMap,
 *    slipped in between the base's layers when there's signal and taken out when there isn't.
 * 3. The trip's lines, which are part of the base but drawn above the detail's roads.
 *
 * Names of provinces, countries and seas aren't here: they are HTML, placed together with the
 * markers so that neither covers the other (markers.ts).
 *
 * Everything here is a pure description; maplibre.ts hands it to the map. Colours come from
 * palette.ts and from the design tokens. There are no glyph or sprite addresses: MapLibre
 * draws the detail's letters with the page's own fonts when a style names none.
 */
import type {
  Map as MapLibre,
  ExpressionSpecification,
  GeoJSONSourceSpecification,
  LayerSpecification,
  SourceSpecification,
  StyleSpecification,
} from 'maplibre-gl';
import { ELEVATION_TIERS, TERRAIN_VERSION } from '../core/terrain.ts';
import type { MapPalette } from './palette.ts';

/** Design tokens the map paints with, already resolved to a colour for the current mode. */
export interface Tokens {
  readonly route: string;
  /** The colors of the plans being compared. */
  readonly plans: readonly [string, string, string];
  readonly danger: string;
  readonly surface: string;
}

/** Font families for map lettering, as `text-font` lists: the first name carries the weight. */
export interface Fonts {
  readonly regular: string[];
  readonly strong: string[];
  readonly italic: string[];
}

export interface Look {
  readonly palette: MapPalette;
  readonly tokens: Tokens;
  readonly fonts: Fonts;
}

/** Source and layer names other files need. */
export const BASE = 'base';
export const DETAIL = 'detail';
export const LINES = 'lines';
export const DRAWING = 'drawing';
/** Invisible stand-ins for the HTML markers and their names: see `blockers` below. */
export const BLOCKERS = 'blockers';
/** Detail's ground goes under this layer, and its names under the other. */
export const ABOVE_GROUND = 'province-line';
export const ABOVE_DETAIL_NAMES = 'blocker-marker';

/** The zoom at which online detail starts to show, and where it's fully there. */
const DETAIL_FROM = 6.6;
const DETAIL_FULL = 7.6;

type Paint = Record<string, unknown>;
const zoom = (...stops: number[]): ExpressionSpecification =>
  ['interpolate', ['linear'], ['zoom'], ...stops] as ExpressionSpecification;
/** Line widths grow faster the closer you get, as roads do on any map. */
const grow = (...stops: (number | ExpressionSpecification)[]): ExpressionSpecification =>
  ['interpolate', ['exponential', 1.6], ['zoom'], ...stops] as ExpressionSpecification;
const kind = (t: string): ExpressionSpecification => ['==', ['get', 't'], t];
const fadeIn = (to = 1): ExpressionSpecification => zoom(DETAIL_FROM, 0, DETAIL_FULL, to);

// ---- Sources

/** Shapes as GeoJSON: what base.json holds, and what lines.ts makes. */
export interface Shapes {
  readonly type: 'FeatureCollection';
  readonly features: readonly {
    readonly type: 'Feature';
    readonly properties: Record<string, unknown> | null;
    readonly geometry: { readonly type: string; readonly coordinates: unknown };
  }[];
}
const empty: Shapes = { type: 'FeatureCollection', features: [] };
type GeoJSONData = GeoJSONSourceSpecification['data'];

/**
 * Our own files, under the app's address.
 *
 * @param base - base.json, already fetched; `null` when it couldn't be
 */
export function sources(
  terrainUrl: string,
  base: Shapes | null,
): Record<string, SourceSpecification> {
  const out: Record<string, SourceSpecification> = {
    [BASE]: { type: 'geojson', data: (base ?? empty) as GeoJSONData, tolerance: 0.2 },
    // Whole lines, and the ones being drawn on: see lines.ts.
    [LINES]: { type: 'geojson', data: empty as GeoJSONData },
    [DRAWING]: { type: 'geojson', data: empty as GeoJSONData },
    [BLOCKERS]: { type: 'geojson', data: empty as GeoJSONData },
  };
  for (const tier of ELEVATION_TIERS) {
    const { west, south, east, north } = tier.box;
    out[`elevation-${tier.id}`] = {
      type: 'raster-dem',
      tiles: [`${terrainUrl}dem/{z}/{x}/{y}.webp`],
      encoding: 'terrarium',
      tileSize: 256,
      minzoom: tier.minzoom,
      maxzoom: tier.maxzoom,
      bounds: [west, south, east, north],
    };
  }
  return out;
}

/** The address of terrain version `TERRAIN_VERSION`, given the app's. */
export const terrainUrl = (appUrl: string): string => `${appUrl}terrain/${TERRAIN_VERSION}/`;

// ---- Base

/**
 * @param detail - whether online detail is showing. When it is, our coarse sea, lakes and
 *   rivers step aside up close, where OpenStreetMap's own water is far more exact.
 */
export function baseLayers(
  { palette: p, tokens, fonts }: Look,
  detail: boolean,
): LayerSpecification[] {
  const ramp: ExpressionSpecification = [
    'interpolate',
    ['linear'],
    ['elevation'],
    ...p.relief.flat(),
  ] as ExpressionSpecification;
  /** Ours up to here; beyond, the detail's. */
  const ours = (opacity: number): number | ExpressionSpecification =>
    detail ? zoom(8.5, opacity, 9.5, 0) : opacity;

  const relief = ELEVATION_TIERS.flatMap((tier): LayerSpecification[] => [
    {
      id: `relief-${tier.id}`,
      type: 'color-relief',
      source: `elevation-${tier.id}`,
      paint: { 'color-relief-color': ramp },
    },
    {
      id: `shade-${tier.id}`,
      type: 'hillshade',
      source: `elevation-${tier.id}`,
      paint: {
        'hillshade-method': 'standard',
        'hillshade-illumination-direction': 325,
        // Tiles are stretched up close, where strong shading would only show their grain.
        'hillshade-exaggeration': zoom(3, 0.42, 7, 0.5, 12, 0.38),
        'hillshade-shadow-color': p.shadow,
        'hillshade-highlight-color': p.highlight,
        'hillshade-accent-color': p.shadow,
      },
    },
  ]);

  const line = (
    id: string,
    filter: ExpressionSpecification,
    paint: Paint,
    more: Partial<LayerSpecification> = {},
  ) =>
    ({
      id,
      type: 'line',
      source: BASE,
      filter,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint,
      ...more,
    }) as LayerSpecification;

  /** The trip's lines, once for the finished ones and once for those being drawn on. */
  const trip = [LINES, DRAWING].flatMap((source): LayerSpecification[] => {
    const color: ExpressionSpecification = [
      'case',
      ['get', 'over'],
      tokens.danger,
      [
        'match',
        ['get', 'tone'],
        1,
        tokens.plans[0],
        2,
        tokens.plans[1],
        3,
        tokens.plans[2],
        tokens.route,
      ],
    ];
    const opacity: ExpressionSpecification = ['case', ['get', 'faded'], 0.5, 1];
    const round = { 'line-join': 'round', 'line-cap': 'round' } as const;
    return [
      {
        id: `${source}-trip-edge`,
        type: 'line',
        source,
        filter: ['==', ['get', 'kind'], 'trip'],
        layout: round,
        paint: { 'line-color': tokens.surface, 'line-width': 5, 'line-opacity': 0.7 },
      },
      {
        id: `${source}-leg-edge`,
        type: 'line',
        source,
        filter: ['==', ['get', 'kind'], 'leg'],
        layout: round,
        paint: { 'line-color': tokens.surface, 'line-width': zoom(4, 6, 10, 8) },
      },
      {
        id: `${source}-trip`,
        type: 'line',
        source,
        filter: ['==', ['get', 'kind'], 'trip'],
        layout: round,
        // A dash this short with round ends is a dot.
        paint: {
          'line-color': color,
          'line-width': 2.6,
          'line-dasharray': [0.01, 2.1],
          'line-opacity': opacity,
        },
      },
      {
        id: `${source}-leg`,
        type: 'line',
        source,
        filter: ['==', ['get', 'kind'], 'leg'],
        layout: round,
        paint: {
          'line-color': color,
          'line-width': zoom(4, 3.2, 10, 4.6),
          'line-opacity': opacity,
        },
      },
    ];
  });

  return [
    { id: 'land', type: 'background', paint: { 'background-color': p.relief[0]?.[1] ?? p.sea } },
    ...relief,
    {
      id: 'abroad',
      type: 'fill',
      source: BASE,
      filter: kind('abroad'),
      paint: { 'fill-color': p.abroad, 'fill-antialias': false },
    },
    {
      id: 'sea',
      type: 'fill',
      source: BASE,
      filter: kind('sea'),
      paint: { 'fill-color': p.sea, 'fill-antialias': false, 'fill-opacity': ours(1) },
    },
    line('coast', kind('sea'), {
      'line-color': p.coast,
      'line-width': zoom(3, 0.5, 7, 1),
      'line-opacity': ours(0.9),
    }),
    line('river', kind('river'), {
      'line-color': p.river,
      'line-width': [
        'interpolate',
        ['linear'],
        ['zoom'],
        3,
        ['match', ['get', 'r'], 1, 0.8, 2, 0.3, 0.1],
        8,
        ['match', ['get', 'r'], 1, 3, 2, 1.8, 1.1],
      ],
      'line-opacity': ours(1),
    }),
    {
      id: 'lake',
      type: 'fill',
      source: BASE,
      filter: kind('lake'),
      paint: { 'fill-color': p.sea, 'fill-outline-color': p.coast, 'fill-opacity': ours(1) },
    },
    line(
      ABOVE_GROUND,
      kind('province'),
      {
        'line-color': p.provinceLine,
        'line-width': zoom(4, 0.5, 8, 1.3),
        'line-dasharray': [3, 2],
      },
      { minzoom: 3 },
    ),
    line('country-line', kind('country'), {
      'line-color': p.countryLine,
      'line-width': zoom(3, 0.7, 8, 1.8),
    }),
    ...trip,
    ...blockers(fonts),
  ];
}

/**
 * The map can't see HTML, so a town's name from the online detail would be written right
 * under a marker. These two layers say where the markers and their names are, in the map's
 * own terms: text that is never painted but always takes its place, and being on top, takes
 * it first. markers.ts fills the source after each layout.
 */
function blockers(fonts: Fonts): LayerSpecification[] {
  const unseen = {
    'text-font': fonts.strong,
    'text-allow-overlap': true,
    'text-padding': 1,
    'text-max-width': 100,
  };
  return [
    {
      id: ABOVE_DETAIL_NAMES,
      type: 'symbol',
      source: BLOCKERS,
      filter: ['has', 'size'],
      // A dot as wide as the marker.
      layout: { ...unseen, 'text-field': '●', 'text-size': ['*', 1.3, ['get', 'size']] },
      paint: { 'text-opacity': 0 },
    },
    {
      id: 'blocker-name',
      type: 'symbol',
      source: BLOCKERS,
      filter: ['has', 'name'],
      layout: { ...unseen, 'text-field': ['get', 'name'], 'text-size': 13 },
      paint: { 'text-opacity': 0 },
    },
  ];
}

/** The whole style the map starts with: our base alone. */
export function baseStyle(look: Look, appUrl: string, base: Shapes | null): StyleSpecification {
  return {
    version: 8,
    sources: sources(terrainUrl(appUrl), base),
    layers: baseLayers(look, false),
    // Colours change with the mode in a blink, not in a slow cross-fade.
    transition: { duration: 200, delay: 0 },
  };
}

// ---- Online detail: OpenFreeMap's tiles, in the OpenMapTiles layout

const MAIN_ROADS = ['motorway', 'trunk', 'primary'];
const ROADS = [...MAIN_ROADS, 'secondary', 'tertiary'];
const STREETS = ['minor', 'service'];
const TRACKS = ['track', 'path'];
const isIn = (property: string, values: string[]): ExpressionSpecification => [
  'in',
  ['get', property],
  ['literal', values],
];
const unpaved: ExpressionSpecification = ['==', ['get', 'surface'], 'unpaved'];
const noTunnel: ExpressionSpecification = ['!=', ['get', 'brunnel'], 'tunnel'];
/** A place's name in Spanish where OpenStreetMap has one: Puerto Argentino, not Stanley. */
const placeName: ExpressionSpecification = ['coalesce', ['get', 'name:es'], ['get', 'name']];

const roadWidth = (scale: number): ExpressionSpecification =>
  grow(7, ['*', scale, ['match', ['get', 'class'], MAIN_ROADS, 1.1, 0.6]], 13, [
    '*',
    scale,
    ['match', ['get', 'class'], MAIN_ROADS, 5, 'secondary', 3.6, 2.6],
  ]);

/** Land use, water and roads: goes under our borders. */
export function detailGround({ palette: p }: Look): LayerSpecification[] {
  const layer = (
    id: string,
    type: 'fill' | 'line',
    sourceLayer: string,
    paint: Paint,
    more: Partial<LayerSpecification> = {},
  ) =>
    ({
      id: `detail-${id}`,
      type,
      source: DETAIL,
      'source-layer': sourceLayer,
      minzoom: DETAIL_FROM,
      ...(type === 'line' ? { layout: { 'line-join': 'round', 'line-cap': 'round' } } : {}),
      paint,
      ...more,
    }) as LayerSpecification;

  return [
    layer('park', 'fill', 'park', { 'fill-color': p.park, 'fill-opacity': fadeIn() }),
    layer(
      'built',
      'fill',
      'landuse',
      { 'fill-color': p.built, 'fill-opacity': fadeIn() },
      { filter: isIn('class', ['residential', 'commercial', 'industrial', 'retail']) },
    ),
    layer(
      'water',
      'fill',
      'water',
      { 'fill-color': p.sea, 'fill-opacity': fadeIn() },
      { filter: noTunnel },
    ),
    layer(
      'waterway',
      'line',
      'waterway',
      {
        'line-color': p.river,
        'line-width': grow(8, ['match', ['get', 'class'], 'river', 1.2, 0.5], 13, 3),
        'line-opacity': fadeIn(),
      },
      { filter: noTunnel },
    ),
    layer('building', 'fill', 'building', { 'fill-color': p.building }, { minzoom: 13 }),
    layer(
      'track',
      'line',
      'transportation',
      { 'line-color': p.gravel, 'line-width': grow(11, 0.7, 14, 1.4), 'line-dasharray': [3, 2.5] },
      { minzoom: 11, filter: isIn('class', TRACKS) },
    ),
    layer(
      'street',
      'line',
      'transportation',
      {
        'line-color': p.road,
        'line-width': grow(10, 0.5, 14, 4),
        'line-opacity': zoom(10, 0, 11, 1),
      },
      { minzoom: 10, filter: ['all', isIn('class', STREETS), ['!', unpaved]] },
    ),
    layer(
      'street-gravel',
      'line',
      'transportation',
      { 'line-color': p.gravel, 'line-width': grow(10, 0.5, 14, 1.8), 'line-dasharray': [3, 2] },
      { minzoom: 10.5, filter: ['all', isIn('class', STREETS), unpaved] },
    ),
    layer(
      'road-edge',
      'line',
      'transportation',
      { 'line-color': p.roadEdge, 'line-width': roadWidth(1.45), 'line-opacity': fadeIn(0.9) },
      { filter: ['all', isIn('class', ROADS), ['!', unpaved]], layout: { 'line-join': 'round' } },
    ),
    layer(
      'road',
      'line',
      'transportation',
      {
        'line-color': ['match', ['get', 'class'], MAIN_ROADS, p.highway, p.road],
        'line-width': roadWidth(1),
        'line-opacity': fadeIn(),
      },
      { filter: ['all', isIn('class', ROADS), ['!', unpaved]] },
    ),
    // Gravel: what a road trip here most needs to tell apart.
    layer(
      'road-gravel',
      'line',
      'transportation',
      {
        'line-color': p.gravel,
        'line-width': roadWidth(0.6),
        'line-dasharray': [2.5, 1.8],
        'line-opacity': fadeIn(),
      },
      { filter: ['all', isIn('class', ROADS), unpaved], layout: { 'line-join': 'round' } },
    ),
  ];
}

/** Names of roads, parks and towns: goes above the trip's lines, under the blockers. */
export function detailLabels({ palette: p, fonts }: Look): LayerSpecification[] {
  const label = (
    id: string,
    sourceLayer: string,
    layout: Paint,
    paint: Paint,
    more: Partial<LayerSpecification> = {},
  ) =>
    ({
      id: `detail-${id}`,
      type: 'symbol',
      source: DETAIL,
      'source-layer': sourceLayer,
      minzoom: DETAIL_FROM,
      layout: {
        'text-field': placeName,
        'text-font': fonts.regular,
        'text-max-width': 8,
        ...layout,
      },
      paint: { 'text-halo-color': p.halo, 'text-halo-width': 1.3, ...paint },
      ...more,
    }) as LayerSpecification;

  return [
    label(
      'road-ref',
      'transportation_name',
      {
        'text-field': ['get', 'ref'],
        'text-font': fonts.strong,
        'text-size': 10,
        'symbol-placement': 'line',
        'symbol-spacing': 320,
        'text-rotation-alignment': 'viewport',
        'text-padding': 12,
      },
      { 'text-color': p.roadName, 'text-halo-width': 1.6 },
      { minzoom: 7.5, filter: ['all', ['has', 'ref'], isIn('class', ROADS)] },
    ),
    label(
      'water-name',
      'water_name',
      { 'text-font': fonts.italic, 'text-size': 11.5, 'text-max-width': 6 },
      { 'text-color': p.waterName, 'text-opacity': fadeIn() },
      { minzoom: 8, filter: ['==', ['get', 'class'], 'lake'] },
    ),
    label(
      'park-name',
      'park',
      { 'text-font': fonts.italic, 'text-size': 11.5, 'symbol-sort-key': ['get', 'rank'] },
      { 'text-color': p.parkName, 'text-opacity': fadeIn() },
      { filter: ['all', ['has', 'name'], ['==', ['geometry-type'], 'Point']] },
    ),
    label(
      'peak',
      'mountain_peak',
      {
        'text-field': ['concat', placeName, '\n', ['to-string', ['get', 'ele']], ' m'],
        'text-size': 10.5,
      },
      { 'text-color': p.roadName },
      { minzoom: 9, filter: ['all', ['has', 'name'], ['has', 'ele'], ['<=', ['get', 'rank'], 2]] },
    ),
    label(
      'village',
      'place',
      { 'text-size': zoom(9, 10.5, 13, 13), 'symbol-sort-key': ['get', 'rank'] },
      { 'text-color': p.townName, 'text-opacity': 0.9 },
      { minzoom: 9.5, filter: isIn('class', ['village', 'hamlet', 'suburb', 'neighbourhood']) },
    ),
    label(
      'town',
      'place',
      {
        'text-font': fonts.strong,
        'text-size': zoom(7, 10.5, 12, 15),
        'symbol-sort-key': ['get', 'rank'],
      },
      { 'text-color': p.townName, 'text-opacity': fadeIn() },
      { filter: ['==', ['get', 'class'], 'town'] },
    ),
    label(
      'city',
      'place',
      {
        'text-font': fonts.strong,
        'text-size': zoom(7, 12.5, 12, 19),
        'symbol-sort-key': ['get', 'rank'],
      },
      { 'text-color': p.townName, 'text-opacity': fadeIn() },
      { filter: ['==', ['get', 'class'], 'city'] },
    ),
  ];
}

/** Every paint property of the given layers, to repaint a map that already has them. */
export function paintsOf(layers: readonly LayerSpecification[]): [string, ...PaintArgs][] {
  return layers.flatMap((layer) =>
    Object.entries(('paint' in layer && layer.paint) || {}).map(
      ([property, value]) => [layer.id, property, value] as [string, ...PaintArgs],
    ),
  );
}
type PaintArgs = [
  Parameters<MapLibre['setPaintProperty']>[1],
  Parameters<MapLibre['setPaintProperty']>[2],
];
