/**
 * The map on a page of its own, for trying it without the rest of the app:
 *
 *   npm run data && npx vite --port 5191
 *   http://localhost:5191/viajar/dev/map.html
 *
 * It makes up a trip from the catalogue (public/data/places.json): markers of every kind,
 * legs and day trips. Not part of the build. The address takes options:
 *
 *   ?dark            start in dark mode
 *   ?n=300           that many more made-up places, to measure with
 *   ?view=cuyo       start at: country (default), cuyo, town
 *   ?sheet           pretend a panel covers part of the map (bottom on a phone, left on desktop)
 *   ?bare            no buttons
 *
 * `window.view` is the MapView and `window.demo` what was given to it, for the console and
 * for scripts/terrain's screenshots.
 */
import '@fontsource-variable/inter/wght.css';
import '@fontsource-variable/overpass/wght.css';
import type { Place } from '../src/core/places.ts';
import type { LatLng, MapLine, MapMarker, MapView } from '../src/core/providers.ts';
import { ARGENTINA } from '../src/core/terrain.ts';
import { maplibreProvider } from '../src/map/maplibre.ts';
import '../src/ui/styles.css';

const options = new URLSearchParams(location.search);
const root = document.documentElement;

/** The same numbers on every visit, so screenshots can be compared. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

/**
 * A made-up landscape, different for each name: there are no real photos to show here. A
 * small bitmap, as the real ones are, so that measuring is fair.
 */
function photo(name: string): string {
  const next = random([...name].reduce((sum, c) => sum * 31 + c.charCodeAt(0), 7) >>> 0);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const c = canvas.getContext('2d') as CanvasRenderingContext2D;
  const hue = Math.round(next() * 360);
  const peak = 20 + next() * 50;
  c.fillStyle = `hsl(${200 + next() * 30} 70% ${60 + next() * 20}%)`;
  c.fillRect(0, 0, 96, 96);
  c.fillStyle = 'hsl(45 95% 70%)';
  c.beginPath();
  c.arc(20 + next() * 56, 24, 8, 0, 7);
  c.fill();
  c.fillStyle = `hsl(${hue} 30% 42%)`;
  c.beginPath();
  for (const [x, y] of [
    [0, 68],
    [peak, 28],
    [peak + 20, 56],
    [peak + 38, 40],
    [96, 70],
    [96, 96],
    [0, 96],
  ])
    c.lineTo(x as number, y as number);
  c.fill();
  c.fillStyle = `hsl(${hue + 40} 35% 30%)`;
  c.beginPath();
  c.moveTo(0, 76);
  c.quadraticCurveTo(48, 58, 96, 78);
  c.lineTo(96, 96);
  c.lineTo(0, 96);
  c.fill();
  return canvas.toDataURL('image/webp', 0.8);
}

/** A wobbly way between two points, as a road would be. */
function road(from: LatLng, to: LatLng, next: () => number): LatLng[] {
  const steps = 24;
  const bend = (next() - 0.5) * 0.5;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const swing = Math.sin(t * Math.PI) * bend + Math.sin(t * Math.PI * 5) * 0.03;
    return [
      from[0] + (to[0] - from[0]) * t + (to[1] - from[1]) * swing,
      from[1] + (to[1] - from[1]) * t - (to[0] - from[0]) * swing,
    ] as const;
  });
}

const places = (await (
  await fetch(`${import.meta.env.BASE_URL}data/places.json`)
).json()) as Place[];
const byId = new Map(places.map((place) => [place.id, place]));
const at = (id: string): LatLng => byId.get(id)?.pos ?? [-34.6, -58.4];
const name = (id: string) => byId.get(id)?.name.es ?? id;

// A loop through Cuyo from Buenos Aires.
const HOME = 'buenos-aires';
const STOPS = ['merlo', 'mendoza', 'uspallata', 'barreal', 'valle-fertil', 'villa-union'];
const OVERNIGHT = ['villa-mercedes', 'cordoba'];
const TRIPS: [from: string, to: string][] = [
  ['mendoza', 'cacheuta'],
  ['uspallata', 'aconcagua'],
  ['barreal', 'el-leoncito'],
  ['valle-fertil', 'ischigualasto'],
  ['villa-union', 'talampaya'],
  ['villa-union', 'laguna-brava'],
];
const used = new Set([HOME, ...STOPS, ...OVERNIGHT, ...TRIPS.map(([, to]) => to)]);

const next = random(54);
const markers: MapMarker[] = [
  { id: HOME, pos: at(HOME), label: name(HOME), kind: 'home', rank: 0 },
  ...STOPS.map((id, i): MapMarker => {
    return {
      id,
      pos: at(id),
      label: name(id),
      kind: 'stop',
      number: i + 1,
      photo: photo(id),
      rank: 100,
    };
  }),
  ...OVERNIGHT.map((id): MapMarker => {
    return { id, pos: at(id), label: name(id), kind: 'overnight', rank: 50 };
  }),
  ...TRIPS.map(([, id]): MapMarker => {
    return { id, pos: at(id), label: name(id), kind: 'trip', photo: photo(id), rank: 60 };
  }),
  ...places
    .filter((place) => !used.has(place.id) && place.role !== 'stopover')
    .map((place): MapMarker => {
      const appeal = Math.max(0, ...Object.values(place.appeal));
      return {
        id: place.id,
        pos: place.pos,
        label: place.name.es,
        kind: 'place',
        photo: photo(place.id),
        rank: appeal * 10 + next(),
      };
    }),
  // Made-up places all over the country, for measuring.
  ...Array.from({ length: Number(options.get('n') ?? 0) }, (_, i): MapMarker => {
    const pos: LatLng = [
      ARGENTINA.south + 1 + next() * (ARGENTINA.north - ARGENTINA.south - 2),
      -71 + next() * 13,
    ];
    return {
      id: `x${i}`,
      pos,
      label: `Lugar ${i + 1}`,
      kind: 'place',
      photo: photo(`x${i}`),
      rank: next() * 50,
    };
  }),
];

const route = [HOME, 'villa-mercedes', ...STOPS, 'cordoba', HOME];
const hours = [
  '7 h 40',
  '2 h 15',
  '4 h 10',
  '1 h 30',
  '2 h 05',
  '5 h 20',
  '3 h 00',
  '6 h 10',
  '7 h 30',
];
const lines: MapLine[] = [
  ...route.slice(1).map((to, i): MapLine => {
    const from = route[i] as string;
    return {
      id: `${from}>${to}`,
      points: road(at(from), at(to), next),
      kind: 'leg',
      // One leg too long for a day, to see the warning.
      over: to === 'valle-fertil',
      label: hours[i] ?? '',
    };
  }),
  ...TRIPS.map(([from, to]): MapLine => {
    return {
      id: `${from}~${to}`,
      points: road(at(from), at(to), next),
      kind: 'trip',
      over: false,
      label: '50 min',
    };
  }),
];

let dark =
  options.has('dark') ||
  (!options.has('light') && matchMedia('(prefers-color-scheme: dark)').matches);
root.dataset.mode = dark ? 'dark' : 'light';

const container = document.querySelector<HTMLElement>('#map') as HTMLElement;
let selected: string | null = null;
const view: MapView = await maplibreProvider.create(container, {
  onSelect(id) {
    selected = id;
    view.select(id);
    console.info('select', id);
  },
});
view.setDark(dark);

const sheet = document.querySelector<HTMLElement>('#sheet') as HTMLElement;
function setSheet(on: boolean): void {
  const phone = innerWidth < 700;
  sheet.hidden = !on;
  sheet.style.cssText = phone
    ? 'left:0;right:0;bottom:0;height:42%'
    : 'left:12px;top:12px;bottom:12px;width:380px';
  view.setPadding(
    !on
      ? { top: 0, right: 0, bottom: 0, left: 0 }
      : phone
        ? { top: 0, right: 0, bottom: innerHeight * 0.42, left: 0 }
        : { top: 0, right: 0, bottom: 0, left: 392 },
  );
}
if (options.has('sheet')) setSheet(true);

view.setMarkers(markers);
view.setLines(lines);

const views: Record<string, () => void> = {
  country: () =>
    view.fit(
      [
        [ARGENTINA.north, ARGENTINA.west],
        [ARGENTINA.south, ARGENTINA.east],
      ],
      false,
    ),
  trip: () =>
    view.fit(
      lines.flatMap((line) => line.points),
      false,
    ),
  cuyo: () =>
    view.fit(
      [
        [-28.2, -70.4],
        [-35.6, -64.6],
      ],
      false,
    ),
  town: () => view.flyTo(at('uspallata'), 12),
};
views[options.get('view') ?? 'country']?.();

if (!options.has('bare')) {
  const panel = document.querySelector<HTMLElement>('#panel') as HTMLElement;
  const button = (text: string, action: () => void) => {
    const el = document.createElement('button');
    el.textContent = text;
    el.addEventListener('click', action);
    panel.append(el);
  };
  button('light / dark', () => {
    dark = !dark;
    root.dataset.mode = dark ? 'dark' : 'light';
    view.setDark(dark);
  });
  button('+', () => view.zoomBy(1));
  button('−', () => view.zoomBy(-1));
  for (const [key, go] of Object.entries(views)) button(key, go);
  button('panel', () => setSheet(sheet.hidden));
  button('lines', () => {
    view.setLines([]);
    setTimeout(() => view.setLines(lines), 300);
  });
  button('theme', () => {
    const themes = ['argento', 'yerba', 'quebrada'];
    root.dataset.theme =
      themes[(themes.indexOf(root.dataset.theme ?? 'argento') + 1) % 3] ?? 'argento';
    view.setDark(dark);
  });
}

Object.assign(window, { view, demo: { markers, lines, selected: () => selected } });
