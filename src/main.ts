/** Wires the app together: data and providers in, state saved, the map kept in step. */
import '@fontsource-variable/inter/wght.css';
import '@fontsource-variable/overpass/wght.css';
import { registerSW } from 'virtual:pwa-register';
import type { Place } from './core/places.ts';
import type { CarModel } from './core/car.ts';
import { readStations, type StationsFile } from './core/stations.ts';
import type { Camera, LatLng, MapView } from './core/providers.ts';
import { picturesToKeep } from './core/offline.ts';
import { keepKnown, type SharedTrip } from './core/share.ts';
import { reduce, type Action, type State } from './core/state.ts';
import { reloadAllowed, UPDATE_CHECK_MS, updateNow } from './core/updates.ts';
import { hashIn, hasTrip, tripFromHash, tripLink } from './data/link.ts';
import { followPosition } from './data/position.ts';
import { loadState, onOtherTab, saveState } from './data/storage.ts';
import { language, pickLanguage, setLanguage, t } from './i18n/i18n.ts';
import { createOpenMeteo } from './providers/open-meteo.ts';
import { ownRoads } from './providers/own-roads.ts';
import type { Photo } from './ui/base.ts';
import './ui/styles.css';
import type { MapState } from './ui/viajar-app.ts';
import './ui/viajar-app.ts';

const base = import.meta.env.BASE_URL;

async function load<T>(file: string): Promise<T> {
  const response = await fetch(`${base}data/${file}`);
  if (!response.ok) throw new Error(`${file}: ${response.status}`);
  return (await response.json()) as T;
}
/** For what the app can do without. */
const optional = <T>(file: string, otherwise: T): Promise<T> =>
  load<T>(file).catch(() => otherwise);

// ---- State: one value, changed only by core's reducer, saved after every change

let state: State = loadState();
const app = document.createElement('viajar-app');

function dispatch(action: Action) {
  setState(reduce(state, action));
  // The first trip is worth asking the browser not to throw anything away.
  if (action.type === 'add-trip') void navigator.storage?.persist?.();
  if (!saveState(state))
    app.notify(
      t({
        es: 'No se pudo guardar en este dispositivo.',
        en: 'It couldn’t be saved on this device.',
      }),
    );
}

function setState(next: State) {
  const { settings } = next;
  state = next;
  app.state = next;
  const root = document.documentElement;
  root.dataset.theme = settings.theme;
  if (settings.mode === 'auto') delete root.dataset.mode;
  else root.dataset.mode = settings.mode;
  const wanted = settings.language ?? pickLanguage(null, navigator.languages);
  if (wanted !== language()) setLanguage(wanted);
  root.lang = wanted === 'es' ? 'es-AR' : 'en';
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', getComputedStyle(root).getPropertyValue('--color-surface').trim());
  map?.setDark(isDark());
}

const systemDark = matchMedia('(prefers-color-scheme: dark)');
const isDark = () =>
  state.settings.mode === 'auto' ? systemDark.matches : state.settings.mode === 'dark';
systemDark.addEventListener('change', () => setState(state));
onOtherTab(setState);
app.addEventListener('action', (event) => dispatch((event as CustomEvent<Action>).detail));

// ---- The map: loaded after the first paint, then told what to show

let map: MapView | undefined;
let wanted: MapState | undefined;
let framed = '';
/** What was on the map before a place opened. */
let before: { framing: string; camera: Camera } | undefined;

function drawMap() {
  if (!map || !wanted) return;
  const { scene, selected, padding, framing } = wanted;
  map.setPadding(padding);
  map.setMarkers(scene.markers);
  map.setLines(scene.lines);
  map.select(selected);
  map.setStations(wanted.stations);
  if (framing === framed || !scene.frame.length) return;
  const place = framing.startsWith('place ');
  if (place && !framed.startsWith('place ')) before = { framing: framed, camera: map.camera() };
  // Closing a place goes back to what one was looking at, wherever that was.
  if (!place && before?.framing === framing) map.restore(before.camera);
  else if (scene.frame.length === 1) map.flyTo(scene.frame[0]!);
  else map.fit(scene.frame, framed !== '');
  if (!place) before = undefined;
  framed = framing;
}
app.addEventListener('map-state', (event) => {
  wanted = (event as CustomEvent<MapState>).detail;
  drawMap();
});
app.addEventListener('point', (event) => map?.point((event as CustomEvent<string | null>).detail));
app.addEventListener('zoom', (event) => map?.zoomBy((event as CustomEvent<number>).detail));

async function startMap() {
  const { maplibreProvider } = await import('./map/maplibre.ts');
  const container = document.createElement('div');
  container.slot = 'map';
  container.style.cssText = 'position:absolute;inset:0';
  app.append(container);
  app.credits = [...app.credits, ...maplibreProvider.credits];
  map = await maplibreProvider.create(container, {
    onSelect: (id) => app.select(id),
    onPoint: (id, at) => app.pointed(id, at),
    onStation: (station) => app.station(station),
  });
  map.setDark(isDark());
  drawMap();
}

// ---- Where the phone is: followed only while "Cerca mío" is open

let stopFollowing: (() => void) | undefined;
let here: LatLng | undefined;

app.addEventListener('locate', () => {
  if (here) map?.flyTo(here, 9);
  if (stopFollowing && here) return;
  stopFollowing?.();
  app.at = 'looking';
  let first = true;
  stopFollowing = followPosition(
    ({ pos, accuracy }) => {
      here = pos;
      app.at = pos;
      map?.setPosition(pos, accuracy);
      if (first) map?.flyTo(pos, 9);
      first = false;
    },
    (why) => {
      // Losing the signal for a moment doesn't undo what's known.
      if (why === 'denied' || !here) app.at = why;
    },
  );
});
app.addEventListener('locate-stop', () => {
  stopFollowing?.();
  stopFollowing = undefined;
  here = undefined;
  map?.setPosition(null);
});

// ---- Sharing

app.addEventListener(
  'share-trip',
  (event) => void share((event as CustomEvent<SharedTrip>).detail),
);

async function copyLink(trip: SharedTrip) {
  try {
    await navigator.clipboard.writeText(await tripLink(trip));
    app.notify(t({ es: 'Link copiado', en: 'Link copied' }));
  } catch {
    app.notify(t({ es: 'No se pudo copiar', en: 'It couldn’t be copied' }));
  }
}

async function share(trip: SharedTrip) {
  const url = await tripLink(trip);
  try {
    // A phone's share sheet; on computers, the clipboard is handier.
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ title: trip.name, url });
      return;
    }
    await copyLink(trip);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return;
    app.notify(t({ es: 'No se pudo compartir', en: 'It couldn’t be shared' }));
  }
}

async function receive() {
  const { hash } = location;
  if (!hasTrip(hash)) return;
  // Out of the address, so reloading doesn't offer it again.
  history.replaceState(history.state, '', location.pathname + location.search);
  await offer(hash);
}

async function offer(hash: string) {
  const trip: SharedTrip | null = await tripFromHash(hash);
  const known = (id: string) => app.world.places.has(id);
  if (trip && known(trip.query.origin)) await app.offer(keepKnown(trip, known));
  else
    app.notify(
      t({ es: 'El link está incompleto o dañado', en: 'The link is incomplete or damaged' }),
    );
}
addEventListener('hashchange', () => void receive());
app.addEventListener(
  'open-link',
  (event) => void offer(hashIn((event as CustomEvent<string>).detail)),
);
app.addEventListener(
  'copy-link',
  (event) => void copyLink((event as CustomEvent<SharedTrip>).detail),
);

// ---- Offline copy: the service worker keeps whatever is fetched

async function saveOffline(progress: (done: number) => void) {
  await navigator.serviceWorker?.ready;
  const photos = picturesToKeep(app.world.places, app.photos, app.state.trips);
  const terrain = await load<readonly string[]>('terrain.json');
  const files = [
    ...terrain.map((file) => `terrain/${file}`),
    ...photos.map((file) => `photos/${file}`),
  ];
  let done = 0;
  let failed = 0;
  const queue = files.values();
  const worker = async () => {
    for (const file of queue) {
      const response = await fetch(base + file).catch(() => null);
      if (!response?.ok) failed++;
      progress(++done / files.length);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  if (failed) throw new Error(`${failed} files failed`);
  // Asks the browser not to throw it away when space runs low.
  await navigator.storage?.persist?.();
}

// ---- Updates: a new version waits for a safe moment (decision 0004)

const RELOADED_KEY = 'viajar-reloaded';
let lastInput = performance.now();
let returned = false;
let pressed = false;
for (const type of ['pointerdown', 'keydown', 'wheel'] as const)
  addEventListener(
    type,
    () => {
      lastInput = performance.now();
      returned = false;
      pressed = type === 'pointerdown';
    },
    { passive: true, capture: true },
  );
for (const type of ['pointerup', 'pointercancel'] as const)
  addEventListener(type, () => (pressed = false), { capture: true });

const applyUpdate = registerSW({
  onNeedRefresh() {
    const consider = () => {
      const last = Number(sessionStorage.getItem(RELOADED_KEY)) || null;
      const now = updateNow({
        pending: true,
        visible: document.visibilityState === 'visible',
        // A date being typed, a search or a dialog would be lost.
        busy: pressed || app.matches(':focus-within'),
        idleMs: performance.now() - lastInput,
        returned,
      });
      if (!now || !reloadAllowed(last, Date.now())) return;
      sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
      void applyUpdate(true);
    };
    addEventListener('visibilitychange', () => {
      returned = document.visibilityState === 'visible';
      consider();
    });
    setInterval(consider, 5_000);
  },
  onRegisteredSW(_url, registration) {
    setInterval(() => {
      if (navigator.onLine) registration?.update().catch(() => undefined);
    }, UPDATE_CHECK_MS);
  },
});

// ---- A new day, or signal again: the app may have been open since yesterday

/** The day here, whatever the time zone. */
const todayHere = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
const refresh = () => {
  if (app.isConnected && document.visibilityState === 'visible') app.refresh(todayHere());
};
addEventListener('visibilitychange', refresh);
addEventListener('online', refresh);

// ---- Start

async function start() {
  const places = await load<Place[]>('places.json');
  const roads = ownRoads(`${base}data/roads.json`);
  const [table, photos, climate, popularity, cars] = await Promise.all([
    roads.load(places),
    optional<{ places: Record<string, Photo[]> }>('photos.json', { places: {} }),
    optional<unknown>('climate.json', null),
    optional<{ places: Record<string, { rank: number }> }>('popularity.json', { places: {} }),
    optional<readonly CarModel[]>('cars.json', []),
  ]);
  app.world = { places: new Map(places.map((p) => [p.id, p])), table };
  app.photos = photos.places;
  app.cars = cars;
  app.popularity = new Map(Object.entries(popularity.places).map(([id, p]) => [id, p.rank]));
  app.weather = createOpenMeteo(climate);
  app.credits = [roads.credit, app.weather.credit];
  app.version = __APP_VERSION__;
  app.today = todayHere();
  app.saveOffline = saveOffline;
  // Trips saved with places that are gone since.
  const known = (id: string) => app.world.places.has(id);
  setState({
    ...state,
    wishlist: state.wishlist.filter(known),
    draft: state.draft && known(state.draft.origin) ? state.draft : null,
    trips: state.trips.filter((x) => known(x.query.origin)).map((x) => keepKnown(x, known)),
  });
  document.body.replaceChildren(app);
  await receive();
  // Not needed to start, but fetched right away so it's there without signal.
  void load<StationsFile>('stations.json')
    .then((file) => (app.stations = readStations(file)))
    .catch(() => undefined);
  await startMap();
}

start().catch((error: unknown) => {
  console.error(error);
  if (app.isConnected) return; // Only the map failed: everything else works.
  const text = document.createElement('p');
  text.style.cssText = 'display:grid;place-content:center;min-height:90dvh;margin:0 24px';
  text.textContent = t({
    es: 'No se pudo cargar Viajar. Revisá la conexión y volvé a probar.',
    en: 'Viajar couldn’t load. Check your connection and try again.',
  });
  document.body.replaceChildren(text);
});
