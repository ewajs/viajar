import { css, html, LitElement, nothing } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { calendarFile, type CalendarEntry } from '../core/calendar.ts';
import { addDays, monthOf, nightsBetween, weekdayOf } from '../core/dates.ts';
import { addStop, EMPTY_PLAN, fixPlan, makeRoom } from '../core/planner/edit.ts';
import { consumptionOf, type CarModel } from '../core/car.ts';
import { NEW_BUDGET } from '../core/notebook.ts';
import { fuelPlan, type DriveFuel, type FuelStop } from '../core/planner/refuel.ts';
import type { Station } from '../core/stations.ts';
import { placesToWatch } from '../core/weather-advice.ts';
import { planName, proposePlans, type Proposal } from '../core/planner/propose.ts';
import { daysOf } from '../core/planner/read.ts';
import type { World } from '../core/planner/world.ts';
import { APPEALS, REGIONS, type Region } from '../core/places.ts';
import type {
  Credit,
  Forecast,
  MapPadding,
  PlaceFinder,
  WeatherProvider,
} from '../core/providers.ts';
import { mapLinksOf, readMapLink, shortLink, type MapSpot } from '../core/map-links.ts';
import { same } from '../core/merge.ts';
import type { SharedTrip } from '../core/share.ts';
import { currentTrip, type Action, type State } from '../core/state.ts';
import { contentOf, type SyncState } from '../core/together.ts';
import type { Plan, Trip, TripQuery } from '../core/trip.ts';
import { onLanguageChange, t } from '../i18n/i18n.ts';
import {
  placeIn,
  shared,
  type Context,
  type Focus,
  type Photo,
  type Screen,
  type TripTab,
} from './base.ts';
import type { BottomSheet, SheetSize } from './bottom-sheet.ts';
import { count, list, monthName, range } from './format.ts';
import { icon } from './icons.ts';
import { BASE } from './parts.ts';
import { googleMapsLink } from './navigation.ts';
import { addToDay } from './planning.ts';
import { momentOf } from './moment.ts';
import { FUEL_ID, SPOT_ID, spotMarkers, type Scene } from './scene.ts';
import type { SettingsDialog } from './settings-dialog.ts';
import type { GoogleDialog } from './google-dialog.ts';
import type { LinkDialog } from './link-dialog.ts';
import type { Whereabouts } from './near-view.ts';
import type { PlacePeek } from './place-peek.ts';
import type { StationDialog } from './station-dialog.ts';
import type { ShareDialog, Sharing } from './share-dialog.ts';
import type { SharedDialog } from './shared-dialog.ts';
import './bottom-sheet.ts';
import './budget-view.ts';
import './itinerary-view.ts';
import './google-dialog.ts';
import './google-results.ts';
import './link-dialog.ts';
import './day-strip.ts';
import './days-view.ts';
import './near-view.ts';
import './place-card.ts';
import './place-peek.ts';
import './places-view.ts';
import './proposals-view.ts';
import './settings-dialog.ts';
import './setup-view.ts';
import './share-dialog.ts';
import './shared-dialog.ts';
import './station-dialog.ts';
import './today-view.ts';
import './trips-view.ts';
import './wishes-view.ts';

/** How long a notice stays, in ms; longer when it can be undone. */
const TOAST_MS = 3_000;
const UNDO_MS = 7_000;

/** From this width, in px, the panel sits beside the map instead of over it (as in the CSS). */
const WIDE = 840;

/** Screens with a button at the bottom, which a notice mustn't cover. */
const FOOTED: readonly Screen['name'][] = ['setup', 'proposals', 'explore', 'days'];

const NO_STATIONS: readonly Station[] = [];

const idOf = (stop: { readonly id: string }) => stop.id;

/** For a trip someone changed with a newer version than this. */
export const tooOld = () =>
  t({
    es: 'Este viaje usa una versión más nueva de Viajar. Cerrá la app, volvé a abrirla y va a estar.',
    en: 'This trip uses a newer version of Viajar. Close the app and open it again to see it.',
  });

interface Toast {
  readonly text: string;
  readonly undo?: () => void;
}

/** What a browser history entry remembers. */
interface Entry {
  readonly screen: Screen;
  readonly place: string | null;
}

/** What the map should do after a change. */
export interface MapState {
  readonly scene: Scene;
  readonly selected: string | null;
  readonly stations: readonly Station[];
  readonly padding: MapPadding;
  /** Changes when the scene should be framed again; staying the same leaves the view alone. */
  readonly framing: string;
}

/**
 * @component The app: which screen shows, the trip being edited, and everything around it.
 * The map lives in its `map` slot and hears through `map-state` events.
 *
 * Properties: the data it works with, and `state`, which `main.ts` keeps and saves.
 * Events: `action` (detail: an `Action`), `map-state`, `share-trip` (detail: what to share), `zoom`
 * (detail: 1 or -1), `missed` (detail: Google's id of a place we don't have), `locate` and `locate-stop`, `open-link` (detail: what was pasted), `copy-link` (detail: the trip).
 */
@customElement('viajar-app')
export class ViajarApp extends LitElement {
  @property({ attribute: false }) world!: World;
  @property({ attribute: false }) photos: Readonly<Record<string, readonly Photo[]>> = {};
  @property({ attribute: false }) popularity: ReadonlyMap<string, number> = new Map();
  @property({ attribute: false }) weather!: WeatherProvider;
  @property({ attribute: false }) state!: State;
  @property({ attribute: false }) credits: readonly Credit[] = [];
  /** How each trip planned together is doing. */
  @property({ attribute: false }) syncs: ReadonlyMap<string, SyncState> = new Map();
  @property({ attribute: false }) google: PlaceFinder | null = null;
  /** What Google calls our places, by our id. */
  @property({ attribute: false }) googleIds: ReadonlyMap<string, string> = new Map();
  /** Where each of Google's short links goes, once known. */
  @property({ attribute: false }) opened: ReadonlyMap<string, string> = new Map();
  @property({ attribute: false }) planTogether!: (trip: Trip) => Promise<boolean>;
  @property({ attribute: false }) saveOffline!: (progress: (done: number) => void) => Promise<void>;
  /** Where the phone is, while it's being followed. */
  @property({ attribute: false }) at: Whereabouts = 'looking';
  @property({ attribute: false }) stations: readonly Station[] | null = null;
  @property({ attribute: false }) cars: readonly CarModel[] = [];
  @property() today = '';
  @property() version = '';

  @state() private screen: Screen = { name: 'trips' };
  @state() private place: string | null = null;
  @state() private size: SheetSize = 'half';
  @state() private toast: Toast | null = null;
  @state() private working = false;
  /** What the places tab's filters let through; `null` is everything. */
  @state() private listed: readonly string[] | null = null;
  /** What's open in the trip: the map goes there. */
  @state() private looking: Focus | null = null;
  /** The map frames the whole way, home included. */
  @state() private whole = false;
  @state() private layersOpen = false;
  #toastTimer = 0;
  /** The coming days at the open trip's places, as they arrive. */
  @state() private forecasts: ReadonlyMap<string, Forecast> = new Map();
  #watched = '';
  /** Where the list was, and how tall the sheet, before a place opened over them. */
  #before = { scrolled: 0, size: 'half' as SheetSize };
  /** What was drawn last, to notice when it's something else. */
  #drawn = '';
  @query('bottom-sheet') private sheet!: BottomSheet;
  @query('settings-dialog') private settings!: SettingsDialog;
  @query('station-dialog') private stationDialog!: StationDialog;
  @query('link-dialog') private linkDialog!: LinkDialog;
  @query('google-dialog') private googleDialog!: GoogleDialog;
  @query('place-peek') private peek!: PlacePeek;
  @query('share-dialog') private shareDialog!: ShareDialog;
  @query('shared-dialog') private sharedDialog!: SharedDialog;

  static override styles = [
    shared,
    css`
      :host {
        position: fixed;
        inset: 0;
        display: grid;
        grid-template: auto 1fr / 440px 1fr;
        background: var(--color-bg);
      }
      .top {
        z-index: 6;
        display: flex;
        grid-column: 1 / -1;
        align-items: center;
        gap: 4px;
        min-height: 56px;
        padding: env(safe-area-inset-top) 8px 0;
        border-bottom: 1px solid var(--color-line);
        background: var(--color-surface);
      }
      .top .icon-button {
        border: 0;
        background: none;
      }
      .brand {
        display: flex;
        align-items: center;
        gap: 10px;
        padding-left: 8px;
        font: 800 1.25rem var(--font-display);
      }
      .brand img {
        width: 32px;
        height: 32px;
        border-radius: 9px;
      }
      .title {
        flex: 1;
        min-width: 0;
        border: 0;
        padding: 6px 4px;
        background: none;
        text-align: left;
      }
      .title b {
        display: block;
        overflow: hidden;
        font: 700 1.05rem/1.2 var(--font-display);
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .title span {
        color: var(--color-muted);
        font-size: 0.82rem;
      }
      input.title {
        height: 44px;
        border: 1px solid var(--color-accent-strong);
        border-radius: var(--radius-small);
        padding: 0 10px;
        color: var(--color-text);
        font: 700 1.05rem var(--font-display);
      }
      .map {
        position: relative;
        grid-column: 2;
        grid-row: 2;
        min-height: 0;
      }
      bottom-sheet {
        grid-column: 1;
        grid-row: 2;
        border-right: 1px solid var(--color-line);
      }
      .zoom {
        position: absolute;
        top: 12px;
        right: 12px;
        z-index: 2;
        display: grid;
        border-radius: var(--radius-small);
        box-shadow: var(--shadow);
        overflow: hidden;
      }
      .zoom .icon-button {
        border: 0;
        border-radius: 0;
        background: var(--color-surface);
      }
      .zoom .icon-button + .icon-button {
        border-top: 1px solid var(--color-line);
      }
      .layers {
        position: absolute;
        top: 160px;
        right: 12px;
        z-index: 2;
        display: grid;
        gap: 8px;
      }
      .layers .icon-button {
        border: 0;
        border-radius: var(--radius-small);
        box-shadow: var(--shadow);
      }
      .layers [aria-expanded='true'],
      .layers [aria-pressed='true'] {
        background: var(--color-accent-strong);
        color: var(--color-surface);
      }
      .menu {
        position: absolute;
        top: 0;
        right: 52px;
        width: max-content;
        border-radius: var(--radius);
        padding: 4px 16px;
        background: var(--color-surface);
        box-shadow: var(--shadow);
      }
      .menu label {
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 44px;
        font-size: 0.95rem;
      }
      .menu input {
        width: 20px;
        height: 20px;
        accent-color: var(--color-accent-strong);
      }
      .tabs {
        display: flex;
        gap: 4px;
        margin: 10px 16px;
        border-radius: 999px;
        padding: 4px;
        background: var(--color-accent-soft);
      }
      .tabs button {
        flex: 1 1 auto;
        height: 40px;
        padding: 0 4px;
        border: 0;
        white-space: nowrap;
        border-radius: 999px;
        background: none;
        color: var(--color-muted);
        font-weight: 600;
      }
      .tabs [aria-selected='true'] {
        background: var(--color-surface);
        color: var(--color-text);
        box-shadow: 0 1px 3px rgb(10 30 55 / 0.15);
      }
      .under {
        display: flex;
        flex-direction: column;
      }
      .under > proposals-view,
      .under > days-view,
      .under > setup-view,
      .under > places-view {
        flex: 1;
      }
      .foot {
        padding: 12px 16px calc(12px + env(safe-area-inset-bottom));
        border-top: 1px solid var(--color-line);
        background: var(--color-surface);
      }
      .back {
        margin: 4px 8px;
      }
      .toast {
        position: absolute;
        right: 12px;
        bottom: calc(16px + env(safe-area-inset-bottom));
        left: 12px;
        z-index: 20;
        display: flex;
        align-items: center;
        gap: 10px;
        width: fit-content;
        max-width: 460px;
        min-height: 48px;
        margin: 0 auto;
        border-radius: 14px;
        padding: 4px 8px 4px 18px;
        background: var(--color-text);
        color: var(--color-bg);
        box-shadow: var(--shadow);
        animation: rise var(--dur) var(--ease);
      }
      @media (max-width: 839.98px) {
        .toast.above {
          bottom: calc(84px + env(safe-area-inset-bottom));
        }
      }
      .toast .button {
        border: 0;
        background: none;
        color: inherit;
        text-decoration: underline;
      }
      @keyframes rise {
        from {
          opacity: 0;
          transform: translateY(12px);
        }
      }
      .working {
        display: grid;
        place-items: center;
        gap: 14px;
        padding: 60px 16px;
      }
      .working img {
        animation: turn 9s linear infinite;
      }
      @keyframes turn {
        to {
          transform: rotate(1turn);
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .working img {
          animation: none;
        }
      }
      @media (max-width: 839.98px) {
        :host {
          /* Not wider than the screen, whatever a field or a name would like to measure. */
          grid-template-columns: minmax(0, 1fr);
        }
        .area {
          position: relative;
          grid-row: 2;
          grid-column: 1;
          min-height: 0;
        }
        .map {
          position: absolute;
          inset: 0;
        }
        bottom-sheet {
          border: 0;
        }
      }
      @media (min-width: 840px) {
        .area {
          display: contents;
        }
      }
    `,
  ];

  override connectedCallback() {
    super.connectedCallback();
    onLanguageChange(() => this.requestUpdate());
    addEventListener('popstate', this.#popped);
    const trip = currentTrip(this.state);
    // On the road, what one opens it for is today.
    if (trip) this.screen = { name: 'trip', tab: this.#underway(trip) ? 'today' : 'plan' };
    history.replaceState(this.#entry(), '');
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    removeEventListener('popstate', this.#popped);
  }

  #underway = ({ query, plan }: Trip): boolean =>
    plan.stops.length > 0 && query.start <= this.today && this.today <= query.end;

  /** Offers to keep a trip that came in a link, or to join it. */
  async offer(trip: SharedTrip & Pick<Trip, 'together'>) {
    await this.updateComplete;
    await this.sharedDialog.open(trip);
  }

  /** Goes to one of the trips. */
  open(id: string) {
    this.#dispatch({ type: 'open-trip', id });
    this.#go({ name: 'trip', tab: 'plan' });
  }

  /** Somebody else changed a trip: it says so if it's the one on screen. */
  received(before: Trip, after: Trip) {
    if (after.id !== this.state.current || same(contentOf(before), contentOf(after))) return;
    const { screen } = this;
    if (screen.name === 'days') {
      // The stop may have moved, or gone.
      const id = before.plan.stops[screen.stop]?.id;
      const stop = after.plan.stops.findIndex((s) => s.id === id && !s.overnight);
      this.screen = stop < 0 ? { name: 'trip', tab: 'plan' } : { ...screen, stop };
      history.replaceState(this.#entry(), '');
    }
    if (!same(before.plan.stops.map(idOf), after.plan.stops.map(idOf))) this.looking = null;
    this.notify(t({ es: 'Llegaron cambios al viaje', en: 'The trip was changed' }), () => {
      const now = this.state.trips.find((x) => x.id === after.id);
      if (now && same(contentOf(now), contentOf(after)))
        this.#dispatch({
          type: 'receive',
          id: after.id,
          now: Date.now(),
          trip: contentOf(before),
        });
    });
  }

  notify(text: string, undo?: () => void) {
    clearTimeout(this.#toastTimer);
    this.toast = { text, ...(undo && { undo }) };
    this.#toastTimer = window.setTimeout(() => (this.toast = null), undo ? UNDO_MS : TOAST_MS);
  }

  /** The mouse is over a marker, or left it. */
  pointed(id: string | null, at: { x: number; y: number }) {
    if (id && !id.startsWith(FUEL_ID) && !id.startsWith(SPOT_ID) && id !== this.place)
      this.peek.show(id, { x: at.x, y: at.y });
    else this.peek.hide();
  }

  /** A row under the mouse makes its marker stand out: every row about a place says which. */
  #pointedRow = '';
  #overRow = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    const row = event
      .composedPath()
      .find((el): el is HTMLElement => el instanceof HTMLElement && !!el.dataset.place);
    const id = event.type === 'pointerleave' ? '' : (row?.dataset.place ?? '');
    if (id === this.#pointedRow) return;
    this.#pointedRow = id;
    this.dispatchEvent(new CustomEvent<string | null>('point', { detail: id || null }));
  };

  /** A marker was tapped, or the empty map. */
  select(id: string | null) {
    if (id?.startsWith(FUEL_ID)) {
      const stop = this.#fills()[Number(id.slice(FUEL_ID.length))];
      if (stop) this.station(stop.station);
      return;
    }
    if (id?.startsWith(SPOT_ID)) {
      const link = this.#links()[Number(id.slice(SPOT_ID.length))];
      if (link?.place) this.#show(link.place);
      else if (link) window.open(link.url, '_blank', 'noopener');
      return;
    }
    // In the itinerary a stop opens there first, and the map goes to it; again, and it's told whole.
    const trip = currentTrip(this.state);
    const { screen, looking: focus } = this;
    if (id && trip && !this.place && screen.name === 'trip' && screen.tab === 'plan') {
      const stop = trip.plan.stops.findIndex((s) => s.id === id && !s.overnight);
      if (stop >= 0 && !(focus && 'stop' in focus && focus.stop === stop)) {
        this.looking = { stop };
        if (this.size === 'peek') this.size = 'half';
        return;
      }
    }
    // A finger can't point first, as the mouse does: its first tap says what it is.
    const peeked = this.peek.place;
    this.peek.hide();
    if (id && id !== peeked && !this.place && matchMedia('(hover: none)').matches)
      return this.peek.show(id);
    if (id) this.#show(id);
    else if (this.place) history.back();
  }

  // ---- Where we are

  #entry = (): Entry => ({ screen: this.screen, place: this.place });

  #popped = (event: PopStateEvent) => {
    const entry = event.state as Entry | null;
    // A link opened while the app is open changes the hash and carries no entry.
    if (!entry) return;
    const lost =
      (['trip', 'days'].includes(entry.screen.name) || editing(entry.screen)) &&
      !currentTrip(this.state);
    const closing = this.place !== null && entry.place === null;
    this.screen = lost ? { name: 'trips' } : entry.screen;
    this.place = entry.place;
    if (!closing) return;
    // Back to the list as it was, not to its top.
    this.size = this.#before.size;
    const { scrolled } = this.#before;
    void this.updateComplete.then(() => this.sheet.scrollTo(scrolled));
  };

  #go(screen: Screen) {
    // Another tab, or another proposal, isn't somewhere to go back from.
    const same = screen.name === this.screen.name && !this.place;
    const map = screen.name === 'explore';
    if (screen.name === 'trips' || map) this.#dispatch({ type: 'open-trip', id: null });
    const tab = (s: Screen) => (s.name === 'trip' ? s.tab : s.name);
    if (tab(screen) !== tab(this.screen)) [this.looking, this.whole] = [null, false];
    this.peek?.hide();
    this.screen = screen;
    this.place = null;
    if (screen.name !== 'trip' || screen.tab !== 'places') this.listed = null;
    // Exploring is about the map; everything else, about what's in the sheet.
    if (map && !same) this.size = 'peek';
    else if (this.size === 'peek') this.size = 'half';
    history[same ? 'replaceState' : 'pushState'](this.#entry(), '');
    // Looking at another plan keeps the comparison where it is.
    if (!(same && screen.name === 'proposals')) this.sheet?.scrollTo(0);
  }

  #show(id: string | null) {
    if (id === this.place) return;
    if (!id) return history.back();
    const replace = this.place !== null;
    if (!replace) this.#before = { scrolled: this.sheet.scrolled, size: this.size };
    this.peek.hide();
    this.place = id;
    if (this.size === 'peek') this.size = 'half';
    history[replace ? 'replaceState' : 'pushState'](this.#entry(), '');
    this.sheet?.scrollTo(0);
  }

  // ---- What can be done

  #dispatch(action: Action) {
    this.dispatchEvent(new CustomEvent<Action>('action', { detail: action }));
  }

  #context(): Context {
    const trip = currentTrip(this.state);
    return {
      world: this.world,
      photos: this.photos,
      popularity: this.popularity,
      weather: this.weather,
      state: this.state,
      trip,
      query: trip?.query ?? this.#newQuery(),
      loved: trip?.loved ?? this.state.wishlist,
      today: this.today,
      forecast: (place, date) => this.forecasts.get(place)?.days.find((d) => d.date === date),
      forecastAsked: (place) => this.forecasts.get(place)?.asked,
      car: this.state.settings.car,
      cars: this.cars,
      habits: this.state.settings.habits,
      stations: this.stations,
      fuel: this.#fuel(trip),
      dispatch: (action) => this.#dispatch(action),
      edit: (plan, done) => this.#edit(plan, done),
      go: (screen) => this.#go(screen),
      back: () => history.back(),
      showPlace: (id) => this.#show(id),
      planning:
        this.screen.name === 'days' ? { stop: this.screen.stop, day: this.screen.day } : null,
      focus: this.looking,
      look: (focus) => (this.looking = focus),
      propose: (query, edit) => void this.#propose(query, edit),
      startTrip: () => this.#go({ name: 'setup', edit: false, query: this.#newQuery() }),
      addStop: (id) => this.#addStop(id),
      fromScratch: (query) => this.#fromScratch(query),
      addTrip: (shared) => this.#add(shared),
      share: (shared) => void this.shareDialog.open(shared),
      planTogether: (trip) => this.planTogether(trip),
      synced: (id) => this.syncs.get(id),
      toast: (text) => this.notify(text),
      showStation: (station) => void this.stationDialog.open(station),
      google: this.state.settings.google ? this.google : null,
      googleId: (place) => this.googleIds.get(place),
      showGoogle: (id, theirs) => this.#showGoogle(id, theirs),
      spot: (url) => this.#spot(url),
      openSettings: () => this.settings.open(),
      openCar: () => {
        const trip = currentTrip(this.state);
        if (trip) this.#go({ name: 'setup', edit: true, query: trip.query, step: 3 });
      },
    };
  }

  /** Ours if we have it. If not, it's worth knowing what people look for and we lack. */
  #showGoogle(id: string, theirs = false) {
    const ours = [...this.googleIds].find(([, google]) => google === id)?.[0];
    if (ours && !theirs) return this.#show(ours);
    void this.googleDialog.open(id, !!ours);
    if (!ours) this.dispatchEvent(new CustomEvent<string>('missed', { detail: id }));
  }

  #spot = (url: string): MapSpot => readMapLink(this.opened.get(shortLink(url) ?? '') ?? url);

  #fuelOf: { of: readonly unknown[]; plan: ReadonlyMap<string, DriveFuel> } | null = null;

  /** Worked out once for each plan and car: it looks at every station along every road. */
  #fuel(trip: Trip | undefined): ReadonlyMap<string, DriveFuel> {
    if (!trip || !this.stations) return new Map();
    const { car } = this.state.settings;
    const of = [trip.plan, trip.query, car, this.stations];
    if (!this.#fuelOf || of.some((x, i) => x !== this.#fuelOf!.of[i]))
      this.#fuelOf = {
        of,
        plan: fuelPlan(this.world, trip.query, trip.plan, this.stations, car),
      };
    return this.#fuelOf.plan;
  }

  /** One of the stations on the map was tapped. */
  station(station: Station) {
    void this.stationDialog.open(station);
  }

  /** Asks for the weather where the trip goes, once it's close enough to be known. */
  async #watchWeather() {
    const trip = currentTrip(this.state);
    if (!trip) return;
    const ids = placesToWatch(trip.query, trip.plan, this.today);
    const key = `${this.today} ${ids.join()}`;
    if (key === this.#watched) return;
    this.#watched = key;
    // A few at a time: it's a free service, and a phone's signal.
    const queue = ids.values();
    const worker = async () => {
      for (const id of queue) {
        const forecast = await this.weather
          .forecast(this.world.places.get(id)!.pos)
          .catch(() => null);
        if (forecast) this.forecasts = new Map(this.forecasts).set(id, forecast);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  }

  /** Back on screen, or with signal again: the weather may have changed. */
  refresh(today: string) {
    this.today = today;
    this.#watched = '';
    this.requestUpdate();
  }

  #share(trip: Trip, how: Sharing) {
    if (how === 'stop') return this.#leave(trip);
    if (how === 'together')
      return this.dispatchEvent(new CustomEvent<Trip>('share-trip', { detail: trip }));
    const { name, query, plan, loved, maybe, notes, budget } = trip;
    const all = how === 'all';
    const detail: SharedTrip = { name, query, plan, loved, maybe, ...(all && { notes, budget }) };
    this.dispatchEvent(new CustomEvent<SharedTrip>('share-trip', { detail }));
  }

  /** Stops planning a trip together: it stays here, and with the others. */
  #leave({ id, together }: Trip) {
    this.#dispatch({ type: 'set-together', id, together: null });
    this.notify(
      t({
        es: 'Este viaje ahora es solo tuyo: los demás siguen con el suyo',
        en: 'This trip is now yours alone: the others carry on with theirs',
      }),
      () => this.#dispatch({ type: 'set-together', id, together: together ?? null }),
    );
  }

  #edit(plan: Plan, done: string) {
    const before = currentTrip(this.state);
    if (!before) return;
    this.#dispatch({ type: 'set-plan', now: Date.now(), plan });
    this.notify(done, () => {
      if (currentTrip(this.state)?.id === before.id)
        this.#dispatch({ type: 'set-plan', now: Date.now(), plan: before.plan });
    });
  }

  /** A new place to stay, then straight on to what to do from there. */
  #addStop(id: string) {
    const trip = currentTrip(this.state);
    if (!trip) return;
    const { query } = trip;
    const plan = makeRoom(this.world, query, addStop(this.world, query, trip.plan, id));
    const name = t(this.world.places.get(id)!.name);
    this.#edit(plan, t({ es: `Sumaste ${name}`, en: `Added ${name}` }));
    const stop = plan.stops.findIndex((s) => s.id === id && !s.overnight);
    this.#go(stop >= 0 ? { name: 'days', stop, day: 0 } : { name: 'trip', tab: 'plan' });
  }

  #fromScratch(query: TripQuery) {
    const month = monthName(monthOf(query.start));
    const name = t({ es: `Viaje de ${month}`, en: `${month} trip` });
    this.#add({ name, query, plan: EMPTY_PLAN, loved: this.state.wishlist });
    this.#dispatch({ type: 'clear-wishlist' });
  }

  #add(trip: SharedTrip & Pick<Trip, 'together'>) {
    const { car } = this.state.settings;
    const consumption = consumptionOf(
      car,
      this.cars.find((c) => c.id === car.model),
    );
    const budget = trip.budget ?? {
      ...NEW_BUDGET,
      ...(consumption && { consumption }),
    };
    this.#dispatch({
      type: 'add-trip',
      id: crypto.randomUUID(),
      now: Date.now(),
      trip: { ...trip, budget },
    });
    this.#go({ name: 'trip', tab: 'plan' });
  }

  async #propose(query: TripQuery, edit: boolean) {
    this.working = true;
    // Lets the notice paint: planning keeps the thread busy for a moment.
    await this.updateComplete;
    await new Promise((resolve) => setTimeout(resolve, 60));
    const loved = edit ? (currentTrip(this.state)?.loved ?? []) : this.state.wishlist;
    const proposals = proposePlans(this.world, query, loved);
    this.working = false;
    this.#go({ name: 'proposals', edit, query, proposals, shown: 0 });
  }

  #choose(query: TripQuery, { plan }: Proposal, edit: boolean) {
    const before = currentTrip(this.state);
    if (!edit || !before) {
      const names = planName(this.world, plan).map((id) => t(this.world.places.get(id)!.name));
      this.#add({ name: list(names), query, plan, loved: this.state.wishlist });
      this.#dispatch({ type: 'clear-wishlist' });
      this.notify(
        t({
          es: 'Viaje guardado en este dispositivo: lo encontrás en Tus viajes',
          en: 'Trip saved on this device: find it under Your trips',
        }),
      );
      return;
    }
    this.#dispatch({ type: 'set-query', now: Date.now(), query, plan });
    this.#go({ name: 'trip', tab: 'plan' });
    this.notify(t({ es: 'Viaje cambiado', en: 'Trip changed' }), () =>
      this.#dispatch({
        type: 'set-query',
        now: Date.now(),
        query: before.query,
        plan: before.plan,
      }),
    );
  }

  /**
   * The setup's starting point: the answers as they were left, whether or not a trip came of
   * them. Only dates that have passed move on, keeping the trip's length.
   */
  #newQuery(afresh = false): TripQuery {
    // A Saturday, two weeks from now at least.
    const soon = addDays(this.today, 14);
    const start = addDays(soon, (6 - weekdayOf(soon) + 7) % 7);
    const left = afresh ? null : (this.state.draft ?? this.state.trips[0]?.query);
    if (!left)
      return {
        origin: 'buenos-aires',
        start,
        end: addDays(start, 9),
        regions: [],
        maxHours: 8,
        maxKm: null,
        tripHours: 2.5,
        bases: null,
        gravel: 'avoid',
        pace: 'balanced',
        interests: {},
      };
    if (left.start >= this.today) return left;
    return { ...left, start, end: addDays(start, nightsBetween(left.start, left.end)) };
  }

  /** An answer in the setup: kept in the page's history and, for a new trip, on the device. */
  #answer(query: TripQuery) {
    if (this.screen.name !== 'setup') return;
    this.screen = { ...this.screen, query };
    history.replaceState(this.#entry(), '');
    if (!this.screen.edit) this.#dispatch({ type: 'set-draft', query });
  }

  #example() {
    // A different part of the country each time.
    const regions = Object.keys(REGIONS) as Region[];
    const region = regions[Math.floor(Math.random() * regions.length)]!;
    // Every kind of thing counts a little, so the region's own strengths decide.
    const interests = Object.fromEntries(APPEALS.map((a) => [a, 1]));
    const query: TripQuery = { ...this.#newQuery(), regions: [region], interests, bases: null };
    const plan = proposePlans(this.world, query)[0]?.plan ?? EMPTY_PLAN;
    this.#add({ name: t({ es: 'Viaje de ejemplo', en: 'Example trip' }), query, plan, loved: [] });
  }

  #delete(trip: Trip) {
    this.#dispatch({ type: 'delete-trip', id: trip.id });
    const text = trip.together
      ? {
          es: `Borraste ${trip.name} de este dispositivo: los demás lo siguen teniendo`,
          en: `Deleted ${trip.name} from this device: the others still have it`,
        }
      : { es: `Borraste ${trip.name}`, en: `Deleted ${trip.name}` };
    this.notify(t(text), () => {
      this.#dispatch({ type: 'add-trip', id: trip.id, now: trip.updated, trip });
      this.#dispatch({ type: 'open-trip', id: null });
    });
  }

  // ---- Drawing

  /** Screens that take the whole phone; there's nothing on the map to look at yet. */
  get #whole(): boolean {
    return !this.place && (this.screen.name === 'trips' || this.screen.name === 'setup');
  }

  override render() {
    const ctx = this.#context();
    return html`
      ${this.#top(ctx)}
      <div class="area">
        <div class="map" ?inert=${this.#whole && innerWidth < WIDE}>
          <slot name="map"></slot>
          <place-peek
            .ctx=${ctx}
            .bottom=${this.#covered()}
            @open-place=${(e: CustomEvent<string>) => this.#show(e.detail)}
            @add-place=${(e: CustomEvent<string>) => {
              this.peek.hide();
              addToDay(ctx, e.detail);
            }}
          ></place-peek>
          <div class="zoom">
            ${[1, -1].map(
              (delta) =>
                html`<button
                  class="icon-button"
                  aria-label=${
                    delta > 0
                      ? t({ es: 'Acercar', en: 'Zoom in' })
                      : t({ es: 'Alejar', en: 'Zoom out' })
                  }
                  @click=${() =>
                    this.dispatchEvent(new CustomEvent<number>('zoom', { detail: delta }))}
                >
                  ${icon(delta > 0 ? 'plus' : 'minus')}
                </button>`,
            )}
            <button
              class="icon-button"
              aria-label=${t({ es: 'Cerca mío', en: 'Near me' })}
              @click=${() => {
                if (this.screen.name !== 'near') this.#go({ name: 'near' });
                this.dispatchEvent(new Event('locate'));
              }}
            >
              ${icon('locate')}
            </button>
          </div>
          ${this.#layers()}
        </div>
        <bottom-sheet
          .size=${this.size}
          ?locked=${this.#whole || this.working}
          @pointerover=${this.#overRow}
          @pointerleave=${this.#overRow}
          @resized=${(e: CustomEvent<SheetSize>) => (this.size = e.detail)}
          @focusin=${(e: FocusEvent) => {
            // What one looks for shows under the field: there has to be room for it.
            if (this.size === 'peek' && e.composedPath()[0] instanceof HTMLInputElement)
              this.size = 'half';
          }}
        >
          ${this.working ? this.#busy() : this.#content(ctx)}
        </bottom-sheet>
      </div>
      ${
        this.toast
          ? html`<div
              class="toast ${FOOTED.includes(this.screen.name) && !this.place ? 'above' : ''}"
              role="status"
            >
              ${this.toast.text}
              ${
                this.toast.undo
                  ? html`<button
                      class="button"
                      @click=${() => {
                        const undo = this.toast?.undo;
                        this.toast = null;
                        undo?.();
                      }}
                    >
                      ${t({ es: 'Deshacer', en: 'Undo' })}
                    </button>`
                  : html`<span></span>`
              }
            </div>`
          : nothing
      }
      <settings-dialog
        ?google=${this.google !== null}
        .ctx=${ctx}
        .credits=${this.credits}
        .version=${this.version}
        .saveOffline=${this.saveOffline}
      ></settings-dialog>
      <google-dialog .ctx=${ctx}></google-dialog>
      <share-dialog
        .ctx=${ctx}
        @share=${(e: CustomEvent<{ trip: Trip; how: Sharing }>) =>
          this.#share(e.detail.trip, e.detail.how)}
      ></share-dialog>
      <shared-dialog
        .ctx=${ctx}
        @copy-link=${(e: CustomEvent<SharedTrip>) =>
          this.dispatchEvent(new CustomEvent<SharedTrip>('copy-link', { detail: e.detail }))}
      ></shared-dialog>
      <station-dialog .ctx=${ctx}></station-dialog>
      <link-dialog
        .ctx=${ctx}
        @open-link=${(e: CustomEvent<string>) =>
          this.dispatchEvent(new CustomEvent<string>('open-link', { detail: e.detail }))}
      ></link-dialog>
    `;
  }

  /** What else the map can show, and how much of the trip it frames. */
  #layers() {
    const { layers } = this.state.settings;
    const trip = this.screen.name === 'trip' && currentTrip(this.state)?.plan.stops.length;
    const toggle = (key: 'stations' | 'places', text: string) =>
      html`<label
        ><input
          type="checkbox"
          .checked=${layers[key]}
          @change=${(e: Event) =>
            this.#dispatch({
              type: 'set-settings',
              settings: { layers: { ...layers, [key]: (e.target as HTMLInputElement).checked } },
            })}
        />${text}</label
      >`;
    return html`<div class="layers">
      <button
        class="icon-button"
        aria-expanded=${this.layersOpen}
        aria-label=${t({ es: 'Qué mostrar en el mapa', en: 'What to show on the map' })}
        @click=${() => (this.layersOpen = !this.layersOpen)}
      >
        ${icon('layers')}
      </button>
      ${
        trip
          ? html`<button
              class="icon-button"
              aria-pressed=${this.whole}
              aria-label=${t({ es: 'Ver todo el recorrido', en: 'See the whole route' })}
              @click=${() => {
                [this.whole, this.looking] = [!this.whole, null];
                if (this.place) history.back();
              }}
            >
              ${icon('whole')}
            </button>`
          : nothing
      }
      ${
        this.layersOpen
          ? html`<div class="menu">
              ${toggle('stations', t({ es: 'Estaciones de servicio', en: 'Fuel stations' }))}
              ${
                trip
                  ? toggle(
                      'places',
                      t({ es: 'Más lugares para conocer', en: 'More places to see' }),
                    )
                  : nothing
              }
            </div>`
          : nothing
      }
    </div>`;
  }

  #busy() {
    return html`<div class="working" role="status">
      <img src="${BASE}sun.svg" alt="" width="96" height="96" />
      <p>${t({ es: 'Buscando el mejor recorrido…', en: 'Finding the best route…' })}</p>
    </div>`;
  }

  #top(ctx: Context) {
    const { screen } = this;
    const { trip } = ctx;
    const settings = html`<button
      class="icon-button"
      aria-label=${t({ es: 'Ajustes', en: 'Settings' })}
      @click=${() => this.settings.open()}
    >
      ${icon('settings')}
    </button>`;
    if (screen.name === 'trips')
      return html`<header class="top">
        <span class="brand grow"><img src="${BASE}favicon.svg" alt="" />Viajar</span>${settings}
      </header>`;
    if (screen.name !== 'trip' || !trip)
      return html`<header class="top">
        <button
          class="icon-button"
          aria-label=${t({ es: 'Volver', en: 'Back' })}
          @click=${() => history.back()}
        >
          ${icon('back', 24)}
        </button>
        <span class="title"
          ><b
            >${
              screen.name === 'days' && trip?.plan.stops[screen.stop]
                ? t({
                    es: `Días en ${t(placeIn(ctx, trip.plan.stops[screen.stop]!.id).name)}`,
                    en: `Days in ${t(placeIn(ctx, trip.plan.stops[screen.stop]!.id).name)}`,
                  })
                : screen.name === 'near'
                  ? t({ es: 'Cerca mío', en: 'Near me' })
                  : screen.name === 'explore'
                    ? t({ es: 'Explorar', en: 'Explore' })
                    : screen.name === 'proposals'
                      ? t({ es: 'Propuestas', en: 'Plans' })
                      : editing(screen)
                        ? t({ es: 'Cambiar el pedido', en: 'Change the request' })
                        : t({ es: 'Nuevo viaje', en: 'New trip' })
            }</b
          ></span
        >${settings}
      </header>`;
    return html`<header class="top">
      <button
        class="icon-button"
        aria-label=${t({ es: 'Tus viajes', en: 'Your trips' })}
        @click=${() => this.#go({ name: 'trips' })}
      >
        ${icon('back', 24)}
      </button>
      <input
        class="title"
        style="border-color:transparent"
        aria-label=${t({ es: 'Nombre del viaje', en: 'Name of the trip' })}
        maxlength="80"
        .value=${trip.name}
        @change=${(e: Event) => {
          const input = e.target as HTMLInputElement;
          this.#dispatch({ type: 'rename-trip', id: trip.id, name: input.value });
          input.value = currentTrip(this.state)?.name ?? '';
        }}
        @keydown=${(e: KeyboardEvent) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
      />
      <button
        class="icon-button"
        aria-label=${
          trip.together
            ? t({ es: 'Lo planean juntos', en: 'You plan it together' })
            : t({ es: 'Compartir', en: 'Share' })
        }
        @click=${() => ctx.share(trip)}
      >
        ${icon(trip.together ? 'people' : 'share')}
      </button>
      ${settings}
    </header>`;
  }

  /** The screen stays underneath an open place, with its filters and everything as it was. */
  #content(ctx: Context) {
    const { place } = this;
    return html`${
        place
          ? html`<button slot="head" class="button quiet back" @click=${() => history.back()}>
                ${icon('back')}${t({ es: 'Volver', en: 'Back' })}
              </button>
              <place-card .ctx=${ctx} .place=${place}></place-card>`
          : this.#tabs(ctx)
      }
      <div class="under" ?hidden=${place !== null}>${this.#screen(ctx)}</div>
      ${place ? nothing : this.#foot(ctx)}`;
  }

  /** The one thing to do next, where the thumb is. */
  #foot(ctx: Context) {
    const { screen } = this;
    const proposal = screen.name === 'proposals' ? screen.proposals[screen.shown] : undefined;
    if (screen.name === 'proposals' && proposal)
      return html`<div slot="foot" class="foot">
        <button
          class="button primary wide"
          @click=${() => this.#choose(screen.query, proposal, screen.edit)}
        >
          ${icon('check')}${t({ es: 'Elegir este viaje', en: 'Choose this trip' })}
        </button>
      </div>`;
    if (screen.name === 'days')
      return html`<div slot="foot" class="foot">
        <button class="button primary wide" @click=${() => this.#go({ name: 'trip', tab: 'plan' })}>
          ${icon('check')}${t({ es: 'Listo', en: 'Done' })}
        </button>
      </div>`;
    if (screen.name === 'explore' && ctx.loved.length)
      return html`<div slot="foot" class="foot">
        <button class="button primary wide" @click=${() => ctx.startTrip()}>
          ${icon('spark')}${t({ es: 'Armar viaje con', en: 'Plan a trip with' })}
          ${count(
            ctx.loved.length,
            { es: 'favorito', en: 'favourite' },
            { es: 'favoritos', en: 'favourites' },
          )}
        </button>
      </div>`;
    return nothing;
  }

  #screen(ctx: Context) {
    const { screen } = this;
    switch (screen.name) {
      case 'trips':
        return html`<trips-view
          .ctx=${ctx}
          @try-example=${() => this.#example()}
          @paste-link=${() => this.linkDialog.open()}
          @delete-trip=${(e: CustomEvent<Trip>) => this.#delete(e.detail)}
        ></trips-view>`;
      case 'setup':
        return html`<setup-view
          .ctx=${ctx}
          .query=${screen.query}
          .edit=${screen.edit}
          .step=${screen.step ?? 0}
          @query-change=${(e: CustomEvent<TripQuery>) => this.#answer(e.detail)}
          @keep-plan=${() => this.#keepPlan(screen.query)}
          @start-over=${() => {
            this.#dispatch({ type: 'set-draft', query: null });
            this.screen = { ...screen, query: this.#newQuery(true) };
            history.replaceState(this.#entry(), '');
          }}
        ></setup-view>`;
      case 'proposals':
        return html`<proposals-view .ctx=${ctx} .screen=${screen}></proposals-view>`;
      case 'explore':
        return html`<places-view
          .ctx=${ctx}
          @places-shown=${(e: CustomEvent<string[]>) => (this.listed = e.detail)}
        ></places-view>`;
      case 'days':
        return html`<days-view
          .ctx=${ctx}
          .stop=${screen.stop}
          .day=${screen.day}
          @places-shown=${(e: CustomEvent<string[]>) => (this.listed = e.detail)}
        ></days-view>`;
      case 'near':
        return html`<near-view .ctx=${ctx} .at=${this.at}></near-view>`;
      case 'trip':
        return ctx.trip ? this.#trip(ctx, ctx.trip, screen.tab) : nothing;
    }
  }

  #keepPlan(query: TripQuery) {
    const trip = currentTrip(this.state);
    if (!trip) return;
    // New dates or limits: the same bases, with nights and beds on the way worked out again.
    const plan = fixPlan(this.world, query, trip.plan);
    this.#choose(query, { plan, highlights: [] }, true);
  }

  /** Hands over the trip as a calendar file: one entry per stay and per day trip. */
  #calendar(trip: Trip) {
    const { query, plan } = trip;
    const name = (id: string) => t(this.world.places.get(id)!.name);
    const entries: CalendarEntry[] = [];
    let date = query.start;
    for (const stop of plan.stops) {
      const until = addDays(date, stop.nights);
      entries.push({ start: date, end: until, title: name(stop.id) });
      date = until;
    }
    for (const d of daysOf(query, plan))
      if (d.trip)
        entries.push({ start: d.date, end: addDays(d.date, 1), title: list(d.trip.map(name)) });
    const file = calendarFile(trip.id, entries, new Date());
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([file], { type: 'text/calendar' }));
    link.download = `${trip.name}.ics`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  }

  #tabs(ctx: Context) {
    const { screen } = this;
    if (screen.name === 'days')
      return html`<day-strip
        slot="head"
        .ctx=${ctx}
        .stop=${screen.stop}
        .day=${screen.day}
      ></day-strip>`;
    if (screen.name !== 'trip') return nothing;
    const tabs = [
      ['today', t({ es: 'Hoy', en: 'Today' })],
      ['plan', t({ es: 'Itinerario', en: 'Itinerary' })],
      ['places', t({ es: 'Qué hacer', en: 'To do' })],
      ['costs', t({ es: 'Gastos', en: 'Costs' })],
    ] as const;
    return html`<div slot="head" class="tabs" role="tablist">
      ${tabs.map(
        ([id, text]) =>
          html`<button
            role="tab"
            aria-selected=${id === screen.tab}
            @click=${() => this.#go({ name: 'trip', tab: id })}
          >
            ${text}
          </button>`,
      )}
    </div>`;
  }

  #trip(ctx: Context, trip: Trip, tab: TripTab) {
    const { query } = trip;
    return html`${
      tab === 'plan'
        ? html`<div class="row" style="padding:4px 16px 0">
              <span class="grow small muted"
                >${range(query.start, query.end)} · ${t({ es: 'desde', en: 'from' })}
                ${t(placeIn(ctx, query.origin).name)}</span
              >
              <button
                class="button quiet"
                @click=${() => this.#go({ name: 'setup', edit: true, query })}
              >
                ${icon('edit', 16)}${t({ es: 'Cambiar', en: 'Change' })}
              </button>
            </div>
            <itinerary-view
              .ctx=${ctx}
              @google-maps=${() =>
                window.open(googleMapsLink(this.world, query, trip.plan), '_blank', 'noopener')}
              @calendar=${() => this.#calendar(trip)}
            ></itinerary-view>`
        : tab === 'today'
          ? html`<today-view .ctx=${ctx}></today-view>`
          : tab === 'costs'
            ? html`<budget-view .ctx=${ctx}></budget-view>`
            : html`<wishes-view
                .ctx=${ctx}
                @places-shown=${(e: CustomEvent<string[]>) => (this.listed = e.detail)}
              ></wishes-view>`
    }`;
  }

  // ---- The map

  override updated() {
    void this.#watchWeather();
    const { screen, place } = this;
    const drawn = `${screen.name} ${screen.name === 'trip' ? screen.tab : ''} ${place ?? ''}`;
    if (this.#drawn && drawn !== this.#drawn) this.sheet?.appear();
    // Following the position costs battery: only while it's being looked at.
    if (this.#drawn.startsWith('near') && screen.name !== 'near')
      this.dispatchEvent(new Event('locate-stop'));
    this.#drawn = drawn;
    this.dispatchEvent(new CustomEvent<MapState>('map-state', { detail: this.#mapState() }));
  }

  #shown: { of: readonly unknown[]; list: readonly Station[] } | null = null;

  /** The stations one would use; the same list each time, for the map. */
  #visibleStations(): readonly Station[] {
    const { car, layers } = this.state.settings;
    if (!layers.stations || !this.stations) return NO_STATIONS;
    const of = [this.stations, car.fuel, car.brands];
    if (!this.#shown || of.some((x, i) => x !== this.#shown!.of[i]))
      this.#shown = {
        of,
        list: this.stations.filter(
          (s) =>
            (car.fuel === 'liquid' || s.cng) &&
            (!car.brands.length || car.brands.includes(s.brand)),
        ),
      };
    return this.#shown.list;
  }

  /** Every place to fill up on the open trip, in order. */
  #fills = (): FuelStop[] =>
    [...this.#fuel(currentTrip(this.state)).values()].flatMap((day) => day.stops);

  /** The map links written on the open trip. */
  #links = () => {
    const trip = currentTrip(this.state);
    return trip && ['trip', 'days', 'near'].includes(this.screen.name) ? mapLinksOf(trip) : [];
  };

  /** What the sheet covers of the map, on a phone. */
  #covered(): number {
    if (innerWidth >= WIDE) return 0;
    const height = this.renderRoot.querySelector('.area')?.clientHeight ?? 0;
    return { peek: 118, half: height * 0.52, full: height * 0.52 }[this.size];
  }

  #mapState(): MapState {
    const trip = currentTrip(this.state);
    const { layers } = this.state.settings;
    const { scene, framing } = momentOf({
      world: this.world,
      photos: this.photos,
      screen: this.screen,
      place: this.place,
      focus: this.looking,
      trip,
      today: this.today,
      listed: this.listed,
      layers,
      whole: this.whole,
      fuel: this.#fuel(trip),
    });
    const spots = spotMarkers(this.#links().map(({ url }) => this.#spot(url)));
    return {
      scene: spots.length ? { ...scene, markers: [...scene.markers, ...spots] } : scene,
      framing,
      selected: this.place,
      stations: this.#visibleStations(),
      padding: {
        top: 48,
        right: 64,
        bottom: this.#covered() + (innerWidth < WIDE ? 40 : 72),
        left: 48,
      },
    };
  }
}

const editing = (screen: Screen): boolean =>
  (screen.name === 'setup' || screen.name === 'proposals') && screen.edit;

declare global {
  interface HTMLElementTagNameMap {
    'viajar-app': ViajarApp;
  }
}
