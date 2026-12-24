/**
 * The map's own colours, light and dark: everything that isn't a design token. Tokens (the
 * route, the warning, surfaces and text) are read from src/ui/styles.css when the map is
 * made, so markers and lines follow the theme; the ground doesn't change with it.
 *
 * Both modes sit next to the argento theme: celeste water, pale land so that photos and the
 * gold of the stops stand out, and navy for what is written.
 */

export interface MapPalette {
  /** Elevation in metres to colour, low to high. The first one is also the flat land. */
  readonly relief: readonly (readonly [metres: number, color: string])[];
  /** Slopes facing away from the light, and facing it. */
  readonly shadow: string;
  readonly highlight: string;
  /** Painted over every country but Argentina, to set it back. */
  readonly abroad: string;
  readonly sea: string;
  readonly coast: string;
  readonly river: string;
  readonly provinceLine: string;
  readonly countryLine: string;
  /** Water's names in the detail, and the edge around every letter there. */
  readonly waterName: string;
  readonly halo: string;

  // Online detail (OpenFreeMap).
  readonly park: string;
  readonly built: string;
  readonly building: string;
  /** National and provincial routes; the rest of the roads; what holds them off the ground. */
  readonly highway: string;
  readonly road: string;
  readonly roadEdge: string;
  /** Gravel and tracks, drawn dashed. */
  readonly gravel: string;
  readonly roadName: string;
  readonly townName: string;
  readonly parkName: string;
}

export const LIGHT: MapPalette = {
  relief: [
    [0, '#dbe7cd'],
    [150, '#e3ebd0'],
    [400, '#ecedd2'],
    [800, '#f2e9c9'],
    [1500, '#efdcb4'],
    [2500, '#e5c9a0'],
    [3500, '#d9b695'],
    [4500, '#d6bdaa'],
    [5500, '#ece2dc'],
    [6500, '#ffffff'],
  ],
  shadow: 'rgba(52, 66, 92, 0.42)',
  highlight: 'rgba(255, 255, 255, 0.55)',
  abroad: 'rgba(244, 247, 250, 0.62)',
  sea: '#bfdcf3',
  coast: '#7fb0d9',
  river: '#8fbfe6',
  provinceLine: 'rgba(72, 96, 122, 0.5)',
  countryLine: 'rgba(52, 74, 100, 0.75)',
  waterName: '#3d78b0',
  halo: 'rgba(255, 255, 255, 0.85)',

  park: 'rgba(104, 168, 96, 0.2)',
  built: 'rgba(120, 112, 104, 0.16)',
  building: 'rgba(120, 108, 100, 0.3)',
  highway: '#fbd772',
  road: '#ffffff',
  roadEdge: '#a79c8c',
  gravel: '#8d7f6c',
  roadName: '#6b5a33',
  townName: '#13304d',
  parkName: '#2f6b3a',
};

export const DARK: MapPalette = {
  relief: [
    [0, '#17313a'],
    [150, '#1a343b'],
    [400, '#1f373c'],
    [800, '#263b3d'],
    [1500, '#30403f'],
    [2500, '#3d4644'],
    [3500, '#4b4c4b'],
    [4500, '#5c5a5c'],
    [5500, '#838892'],
    [6500, '#c9d3e0'],
  ],
  shadow: 'rgba(2, 8, 18, 0.55)',
  highlight: 'rgba(170, 200, 230, 0.16)',
  abroad: 'rgba(11, 26, 43, 0.42)',
  sea: '#081524',
  coast: '#2d5175',
  river: '#2f5f8c',
  provinceLine: 'rgba(160, 188, 214, 0.38)',
  countryLine: 'rgba(176, 204, 230, 0.62)',
  waterName: '#6fa3d3',
  halo: 'rgba(8, 20, 34, 0.85)',

  park: 'rgba(96, 170, 110, 0.16)',
  built: 'rgba(200, 210, 225, 0.08)',
  building: 'rgba(200, 210, 225, 0.14)',
  highway: '#a98a3c',
  road: '#5d7186',
  roadEdge: '#0e1d2e',
  gravel: '#9b8f7a',
  roadName: '#e4cf94',
  townName: '#eef5fb',
  parkName: '#8fcf9c',
};
