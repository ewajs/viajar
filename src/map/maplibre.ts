/**
 * The map, made with MapLibre GL: the app's `MapProvider` (ADR 0003). This file is the glue;
 * what is drawn is in style.ts, markers in markers.ts, lines in lines.ts and the online extra
 * in detail.ts. docs/guides/map.md explains how they fit.
 */
import { Map as MapLibre, Marker, setWorkerUrl, type LngLatBoundsLike } from 'maplibre-gl';
// MapLibre parses tiles in workers. Their code is a file of its own, which Vite copies next
// to the app's (so it is precached with it) and gives us the address of.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { pointAlong } from '../core/lines.ts';
import type {
  Credit,
  HTMLElementLike,
  LatLng,
  MapEvents,
  MapLine,
  MapMarker,
  MapPadding,
  MapProvider,
  MapView,
} from '../core/providers.ts';
import { ARGENTINA, viewLimits, type Box } from '../core/terrain.ts';
import { Detail } from './detail.ts';
import type { Station } from '../core/stations.ts';
import { Lines } from './lines.ts';
import { Stations } from './stations.ts';
import './map.css';
import { Overlay, type PlaceName } from './markers.ts';
import { DARK, LIGHT } from './palette.ts';
import {
  baseLayers,
  baseStyle,
  detailGround,
  detailLabels,
  paintsOf,
  terrainUrl,
  type Fonts,
  type Look,
  type Shapes,
  type Tokens,
} from './style.ts';

/**
 * Who the map owes. The first three are for the online detail and the rest for our base; the
 * terrain line is worded as its sources ask.
 */
const credits: readonly Credit[] = [
  { text: '© OpenStreetMap', url: 'https://www.openstreetmap.org/copyright' },
  { text: 'OpenFreeMap', url: 'https://openfreemap.org' },
  { text: '© OpenMapTiles', url: 'https://www.openmaptiles.org/' },
  { text: 'Natural Earth', url: 'https://www.naturalearthdata.com/' },
  {
    text: 'Mapzen terrain tiles: SRTM and GMTED2010 data courtesy of the U.S. Geological Survey; ETOPO1, NOAA',
    url: 'https://github.com/tilezen/joerd/blob/master/docs/attribution.md',
  },
  { text: 'MapLibre', url: 'https://maplibre.org/' },
];

/** Room left around what `fit` frames, for the markers' own size and their names. */
const FIT_MARGIN = 52;
/** `fit` and `flyTo` don't go closer than a town unless asked. */
const FIT_CLOSEST = 11;
const CLOSEST = 14;

const bounds = ({ west, south, east, north }: Box): LngLatBoundsLike => [
  [west, south],
  [east, north],
];

/** Whether the page is showing its dark colours where this element is. */
function isDark(el: HTMLElement): boolean {
  const probe = document.createElement('span');
  probe.style.color = 'light-dark(rgb(0, 0, 0), rgb(255, 255, 255))';
  el.append(probe);
  const dark = getComputedStyle(probe).color.includes('255');
  probe.remove();
  return dark;
}

/** The design tokens the map itself paints with, as colours for one mode. */
function readTokens(el: HTMLElement, dark: boolean): Tokens {
  const probe = document.createElement('span');
  probe.style.colorScheme = dark ? 'dark' : 'light';
  el.append(probe);
  const read = (token: string) => {
    probe.style.color = `var(${token})`;
    return getComputedStyle(probe).color;
  };
  const tokens: Tokens = {
    route: read('--color-route'),
    plans: [read('--color-plan-1'), read('--color-plan-2'), read('--color-plan-3')],
    danger: read('--color-danger'),
    surface: read('--color-surface'),
  };
  probe.remove();
  return tokens;
}

/**
 * The UI's font as MapLibre wants it. With no glyph address in the style, MapLibre draws
 * letters with the page's fonts: it takes the list as CSS families and reads the weight and
 * slant out of the first name, which therefore only has to carry those words.
 */
function readFonts(el: HTMLElement): Fonts {
  const families = getComputedStyle(el)
    .getPropertyValue('--font-ui')
    .split(',')
    .map((family) => family.trim().replace(/^['"]|['"]$/g, ''))
    .filter(Boolean);
  const first = families[0] ?? 'sans-serif';
  return {
    regular: [`${first} Medium`, ...families],
    strong: [`${first} Semibold`, ...families],
    italic: [`${first} Medium Italic`, ...families],
  };
}

/** How long a phone shows the whole credits, in ms. */
const CREDITS_MS = 5_000;

/** The credits, and how to fold them into their "©" button. */
function creditsElement(): { el: HTMLElement; fold: (folded: boolean) => void } {
  const el = document.createElement('div');
  el.className = 'vm-credits';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'vm-credits-toggle';
  toggle.textContent = '©';
  // Proper names only: the map has no language of its own.
  toggle.setAttribute('aria-label', '© OpenStreetMap, OpenFreeMap, Natural Earth…');
  const list = document.createElement('span');
  list.className = 'vm-credits-list';
  credits.forEach((credit, i) => {
    const link = document.createElement('a');
    link.href = credit.url;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = credit.text;
    list.append(i ? ' · ' : '', link);
  });
  const fold = (folded: boolean) => {
    el.classList.toggle('is-folded', folded);
    toggle.setAttribute('aria-expanded', String(!folded));
  };
  toggle.addEventListener('click', () => fold(!el.classList.contains('is-folded')));
  fold(false);
  el.append(toggle, list);
  return { el, fold };
}

async function create(container: HTMLElementLike, events: MapEvents): Promise<MapView> {
  const host = container as HTMLElement;
  const root = document.createElement('div');
  root.className = 'viajar-map';
  const canvasHost = document.createElement('div');
  canvasHost.className = 'vm-canvas';
  const creditsBox = creditsElement();
  root.append(canvasHost, creditsBox.el);
  host.append(root);

  let dark = isDark(root);
  const fonts = readFonts(root);
  const look = (): Look => ({
    palette: dark ? DARK : LIGHT,
    tokens: readTokens(root, dark),
    fonts,
  });
  const aspect = () => Math.max(0.2, root.clientWidth / Math.max(1, root.clientHeight));

  // The base map's shapes and names. Without them (never seen, and no signal) there's still
  // relief if its tiles are kept, and the trip.
  const appUrl = `${location.origin}${import.meta.env.BASE_URL}`;
  const base = await fetch(`${terrainUrl(appUrl)}base.json`)
    .then((response) => (response.ok ? (response.json() as Promise<Shapes>) : null))
    .catch(() => null);

  setWorkerUrl(workerUrl);
  const map = new MapLibre({
    container: canvasHost,
    style: baseStyle(look(), appUrl, base),
    bounds: bounds(ARGENTINA),
    fitBoundsOptions: { padding: 24 },
    maxBounds: bounds(viewLimits(aspect())),
    maxZoom: CLOSEST,
    // North stays up and the map stays flat.
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    rollEnabled: false,
    maxPitch: 0,
    renderWorldCopies: false,
    // Ours is in `creditsBox`, which knows about the panels.
    attributionControl: false,
    // A phone with three pixels per point would paint twice as many for little gain.
    pixelRatio: Math.min(devicePixelRatio, 2),
    locale: { 'Map.Title': document.documentElement.lang.startsWith('en') ? 'Map' : 'Mapa' },
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  // A tile or a file that didn't arrive is not news: what's there is drawn. See detail.ts.
  map.on('error', (e) => {
    if (import.meta.env.DEV && !('sourceId' in e)) console.warn('map:', e.error);
  });
  await map.once('style.load');

  /** Repaints layers already in the map: how colours change with no reload and no flash. */
  const repaint = (showingDetail: boolean) => {
    const current = look();
    const layers = [
      ...baseLayers(current, showingDetail),
      ...(detail.showing ? [...detailGround(current), ...detailLabels(current)] : []),
    ];
    for (const [layer, property, value] of paintsOf(layers))
      if (map.getLayer(layer)) map.setPaintProperty(layer, property, value);
  };
  let counting = false;
  const detail = new Detail(map, look, (showing) => {
    counting = showing;
    repaint(showing);
  });
  const overlay = new Overlay(map, events);
  const lines = new Lines(map);
  const stations = new Stations(map);
  overlay.setNames(
    (base?.features ?? []).flatMap((feature) => {
      const { t, n, k } = feature.properties as { t: string; n: string; k: PlaceName['kind'] };
      if (t !== 'name' || feature.geometry.type !== 'Point') return [];
      const [lng, lat] = feature.geometry.coordinates as [number, number];
      return [{ text: n, kind: k, pos: [lat, lng] as const }];
    }),
  );

  map.on('click', (e) => {
    if (overlay.owns(e.originalEvent.target)) return;
    const station = stations.at(e.point);
    if (station) events.onStation(station);
    else events.onSelect(null);
  });
  map.on('resize', () => map.setMaxBounds(bounds(viewLimits(aspect()))));
  // On a phone the credits show for a moment, or until the map is moved by hand, then fold into "©".
  // (Wider maps never fold them: map.css.)
  const foldCredits = () => creditsBox.fold(true);
  map.once('dragstart', foldCredits);
  // Or a few seconds after the map shows: long enough to be read, and one tap away after.
  map.once('load', () => setTimeout(foldCredits, CREDITS_MS));

  let lastPadding = '';
  let here: Marker | null = null;
  return {
    setMarkers: (markers: readonly MapMarker[]) => overlay.setMarkers(markers),
    setLines(next: readonly MapLine[]) {
      lines.set(next);
      overlay.setPills(
        next.flatMap((line) => {
          // What's faded doesn't say its hours.
          const pos =
            line.label === undefined || (line.faded && !line.tone)
              ? null
              : pointAlong(line.points, 0.5);
          return pos ? [{ id: line.id, pos, text: line.label ?? '', over: line.over }] : [];
        }),
      );
    },
    select: (id) => overlay.select(id),
    point: (id) => overlay.point(id),
    setPadding(padding: MapPadding) {
      // Said again on every change of the page: moving the map for it would cut short a flight
      // that's under way.
      const said = Object.values(padding).join();
      if (said === lastPadding) return;
      lastPadding = said;
      // The same ground stays under the same pixels: only what counts as the middle moves.
      const middle: [number, number] = [
        (padding.left + root.clientWidth - padding.right) / 2,
        (padding.top + root.clientHeight - padding.bottom) / 2,
      ];
      map.jumpTo({ center: map.unproject(middle), padding: { ...padding } });
      for (const side of ['top', 'right', 'bottom', 'left'] as const)
        root.style.setProperty(`--pad-${side}`, `${padding[side]}px`);
    },
    fit(points: readonly LatLng[], animate = true) {
      const [first] = points;
      if (!first) return;
      const lats = points.map((p) => p[0]);
      const lngs = points.map((p) => p[1]);
      map.fitBounds(
        [
          [Math.min(...lngs), Math.min(...lats)],
          [Math.max(...lngs), Math.max(...lats)],
        ],
        { padding: FIT_MARGIN, maxZoom: FIT_CLOSEST, animate, duration: 700 },
      );
    },
    flyTo(pos: LatLng, zoom?: number) {
      map.flyTo({
        center: [pos[1], pos[0]],
        zoom: zoom ?? Math.max(map.getZoom(), 9),
        maxDuration: 1600,
      });
    },
    camera() {
      const { lat, lng } = map.getCenter();
      return { center: [lat, lng], zoom: map.getZoom() };
    },
    restore: ({ center: [lat, lng], zoom }) =>
      void map.easeTo({ center: [lng, lat], zoom, duration: 500 }),
    setStations: (next: readonly Station[]) => stations.set(next),
    setPosition(pos: LatLng | null, accuracy = 0) {
      here?.remove();
      here = null;
      if (!pos) return;
      const element = document.createElement('div');
      element.className = 'vm-here';
      element.dataset.vague = String(accuracy > 1000);
      here = new Marker({ element }).setLngLat([pos[1], pos[0]]).addTo(map);
    },
    zoomBy: (delta) => void map.easeTo({ zoom: map.getZoom() + delta, duration: 220 }),
    setDark(next: boolean) {
      dark = next;
      // Markers read the tokens from the page; this tells them which mode to read.
      root.style.colorScheme = next ? 'dark' : 'light';
      repaint(counting);
    },
    destroy() {
      detail.destroy();
      lines.destroy();
      overlay.destroy();
      map.remove();
      root.remove();
    },
  };
}

export const maplibreProvider: MapProvider = { id: 'maplibre', credits, create };
