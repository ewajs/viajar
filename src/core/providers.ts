/**
 * What Viajar gets from outside and may one day get from someone else (ADR 0003): the map, travel
 * times, weather and places beyond the catalogue. The app only knows these contracts; `main.ts` picks who
 * fulfils them. Ours come first and work offline; Google's could take their place.
 */
import type { Place } from './places.ts';
import type { Station } from './stations.ts';

/** Latitude and longitude, degrees. */
export type LatLng = readonly [number, number];

/** Who to thank, shown on the map and in the credits. */
export interface Credit {
  readonly text: string;
  readonly url: string;
}

// ---- Travel times

/** How much gravel the driver accepts: only what can't be avoided, some, or any. */
export type GravelTolerance = 'avoid' | 'some' | 'any';

/** A way between two places. */
export interface Route {
  readonly hours: number;
  readonly km: number;
  /** Kilometres of it that aren't paved. */
  readonly unpavedKm: number;
}

/**
 * Travel between any two places, answered at once: planning compares thousands of routes, so
 * a provider that asks a server has to fetch what it needs first, in `load`.
 */
export interface TravelTable {
  /** The best route; `null` when there's no way by car. */
  route(from: string, to: string, gravel: GravelTolerance): Route | null;
  /** The places it goes through, both ends included; empty when there's no way. */
  path(from: string, to: string, gravel: GravelTolerance): string[];
  /** Its line on the map; empty when the provider has none. */
  line(from: string, to: string, gravel: GravelTolerance): LatLng[];
}

export interface TravelProvider {
  readonly id: string;
  readonly credit: Credit;
  load(places: readonly Place[]): Promise<TravelTable>;
}

// ---- Weather

/** What a month is usually like. */
export interface MonthClimate {
  /** Average daily high and low, °C. */
  readonly high: number;
  readonly low: number;
  /**
   * Days with at least 1 mm of rain or snow. Far from any station we don't know how many: then, whether
   * it's one of the months it rains more or less there, or `null`.
   */
  readonly wetDays: number | RainHint | null;
}
/** One of the wettest months of the place, or of the driest. */
export type RainHint = 'more' | 'less';

export interface DayForecast {
  /** `YYYY-MM-DD`, local. */
  readonly date: string;
  readonly high: number;
  readonly low: number;
  /** Chance of rain, 0 to 100. */
  readonly rainChance: number;
  /** Strongest gusts, km/h: they matter with a car in Patagonia. */
  readonly gusts: number;
  readonly sky: 'clear' | 'partly' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'storm';
}

/** The coming days, and when they were asked: the last ones known may be a few hours old. */
export interface Forecast {
  readonly days: readonly DayForecast[];
  /** `Date.now()` milliseconds. */
  readonly asked: number;
}

export interface WeatherProvider {
  readonly id: string;
  readonly credit: Credit;
  /** Twelve months, January first; `null` for a place it doesn't know. Works offline. */
  climate(placeId: string): readonly MonthClimate[] | null;
  /**
   * The coming days, as far as it can see. Without signal, the last ones it kept; it rejects
   * when it has none, or they're too old to trust.
   */
  forecast(pos: LatLng): Promise<Forecast>;
}

// ---- Places that aren't in our catalogue

/**
 * Finds any place there is, and tells about it, drawing in the element it's given: whose places
 * they are may say how they're shown. It needs a connection and may stop answering, so nothing
 * can depend on it. Both reject when there's nothing to show.
 */
export interface PlaceFinder {
  readonly id: string;
  /** What it finds for a text, around `near` if it's given; resolves to how many. */
  search(
    into: HTMLElementLike,
    text: string,
    near: LatLng | null,
    pick: (id: string) => void,
  ): Promise<number>;
  /** All it knows of one of them. */
  show(into: HTMLElementLike, id: string): Promise<void>;
}

// ---- Map

export interface MapMarker {
  readonly id: string;
  readonly pos: LatLng;
  readonly label: string;
  /** A stop is numbered and always shows; a trip is seen from a stop; a place is a suggestion. */
  readonly kind: 'home' | 'stop' | 'overnight' | 'trip' | 'place' | 'fuel';
  readonly number?: number;
  /** What's drawn inside when there's no picture: SVG shapes in a 24 px box. */
  readonly icon?: string;
  /** Which of the map's families of places it's from: each has its color. */
  readonly look?: 'town' | 'water' | 'land' | 'culture';
  /** Not what's being looked at. */
  readonly faded?: boolean;
  /** The zoom it shows from; always, when it doesn't say. */
  readonly from?: number;
  /** A small picture's address. */
  readonly photo?: string;
  /** Higher wins when labels collide. */
  readonly rank: number;
}

export interface MapLine {
  readonly id: string;
  readonly points: readonly LatLng[];
  readonly kind: 'leg' | 'trip';
  /** A leg that breaks a limit is drawn as a warning. */
  readonly over: boolean;
  /** Shown halfway ("4 h 10"). */
  readonly label?: string;
  /** Which of several plans it belongs to, when they're compared: each has its color. */
  readonly tone?: 1 | 2 | 3;
  /** One of the plans that aren't being looked at. */
  readonly faded?: boolean;
}

/** Pixels the panels cover at each edge: the map frames things in what's left. */
export interface MapPadding {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** What part of the map is on screen. */
export interface Camera {
  readonly center: LatLng;
  readonly zoom: number;
}

export interface MapView {
  setMarkers(markers: readonly MapMarker[]): void;
  setLines(lines: readonly MapLine[]): void;
  /** Rings the marker; `null` for none. */
  select(id: string | null): void;
  /** Makes a marker stand out while its row in a list is under the mouse. */
  point(id: string | null): void;
  setPadding(padding: MapPadding): void;
  /** Frames all of the points. */
  fit(points: readonly LatLng[], animate?: boolean): void;
  flyTo(pos: LatLng, zoom?: number): void;
  /** Where it's looking, and going back there. */
  camera(): Camera;
  restore(camera: Camera): void;
  /** Zooms in (positive) or out by that many levels: the buttons are the UI's. */
  zoomBy(delta: number): void;
  /** Fuel stations, drawn up close; none hides them. */
  setStations(stations: readonly Station[]): void;
  /** Shows where the traveller is, with how many metres it may be off; `null` hides it. */
  setPosition(pos: LatLng | null, accuracy?: number): void;
  setDark(dark: boolean): void;
  destroy(): void;
}

export interface MapEvents {
  /** One of the stations was tapped. */
  onStation(station: Station): void;
  /** A marker was tapped; `null`, the empty map. */
  onSelect(id: string | null): void;
  /** The mouse is over a marker, at that point of the map; `null` when it leaves. */
  onPoint(id: string | null, at: { readonly x: number; readonly y: number }): void;
}

export interface MapProvider {
  readonly id: string;
  readonly credits: readonly Credit[];
  create(container: HTMLElementLike, events: MapEvents): Promise<MapView>;
}

/** `HTMLElement`, which core can't name: it has no DOM types (tsconfig.core.json). */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface HTMLElementLike {}
