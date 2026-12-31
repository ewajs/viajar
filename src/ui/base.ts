/** What every component shares: the base class, the context they're given and the common look. */
import { css, LitElement } from 'lit';
import { property } from 'lit/decorators.js';
import type { Car, CarModel, Habits } from '../core/car.ts';
import type { DriveFuel } from '../core/planner/refuel.ts';
import type { Proposal } from '../core/planner/propose.ts';
import type { World } from '../core/planner/world.ts';
import type { MapSpot } from '../core/map-links.ts';
import type { Place } from '../core/places.ts';
import type { DayForecast, PlaceFinder, WeatherProvider } from '../core/providers.ts';
import type { Station } from '../core/stations.ts';
import type { SharedTrip } from '../core/share.ts';
import type { Action, State } from '../core/state.ts';
import type { SyncState } from '../core/together.ts';
import type { Plan, Trip, TripQuery } from '../core/trip.ts';

/** A place's picture, with who to thank. */
export interface Photo {
  readonly file: string;
  readonly thumb: string;
  readonly author: string;
  readonly licence: string;
  readonly licenceUrl: string;
  readonly page: string;
}

export type TripTab = 'today' | 'plan' | 'places' | 'costs';

/** The part of the trip that's open, for the map to go to: one of its stops, drives or days. */
export type Focus =
  { readonly stop: number } | { readonly leg: number } | { readonly date: string };

export type Screen =
  | { readonly name: 'trips' }
  /** `edit`: changing the open trip's query instead of starting another. */
  | {
      readonly name: 'setup';
      readonly edit: boolean;
      readonly query: TripQuery;
      /** The step it opens on, from 0. */
      readonly step?: number;
    }
  | {
      readonly name: 'proposals';
      readonly edit: boolean;
      readonly query: TripQuery;
      readonly proposals: readonly Proposal[];
      readonly shown: number;
    }
  | { readonly name: 'trip'; readonly tab: TripTab }
  /** The map and every place, with no trip in between. */
  | { readonly name: 'explore' }
  /** What to do from one stop, day by day. */
  | { readonly name: 'days'; readonly stop: number; readonly day: number }
  /** What's ahead on the road, from where the phone is. */
  | { readonly name: 'near' };

/**
 * All a component needs, given whole from the root and replaced on every change, so any
 * change shows everywhere. Components never keep a copy of what's in here.
 */
export interface Context {
  readonly world: World;
  readonly photos: Readonly<Record<string, readonly Photo[]>>;
  /** How much each place is looked up, 1 being the most. */
  readonly popularity: ReadonlyMap<string, number>;
  readonly weather: WeatherProvider;
  /** What's expected at a place of the trip on a date, if it's known already. */
  forecast(place: string, date: string): DayForecast | undefined;
  /** When a place's forecast was asked, in `Date.now()` ms. */
  forecastAsked(place: string): number | undefined;
  readonly state: State;
  /** The trip on screen. */
  readonly trip: Trip | undefined;
  /** What places are judged by: the open trip's request, or the last one given. */
  readonly query: TripQuery;
  /** The hearts: the open trip's, or the wishlist. */
  readonly loved: readonly string[];
  readonly today: string;
  readonly car: Car;
  /** The cars whose range we know. */
  readonly cars: readonly CarModel[];
  readonly habits: Habits;
  /** Every fuel station; `null` until they load. */
  readonly stations: readonly Station[] | null;
  /** What to do about fuel on each of the open trip's days, by date. */
  readonly fuel: ReadonlyMap<string, DriveFuel>;
  dispatch(action: Action): void;
  /** Changes the open trip's plan, offering to undo it. */
  edit(plan: Plan, done: string): void;
  /** Adds a place to stay and goes on to what to do from there. */
  addStop(id: string): void;
  /** A trip with no stops yet, to be put together by hand. */
  fromScratch(query: TripQuery): void;
  go(screen: Screen): void;
  back(): void;
  showPlace(id: string | null): void;
  /** The day that's being planned, on the days screen: a place seen anywhere can go into it. */
  readonly planning: { readonly stop: number; readonly day: number } | null;
  /** What's open in the trip, and opening something else (`null` closes it). */
  readonly focus: Focus | null;
  look(focus: Focus | null): void;
  propose(query: TripQuery, edit: boolean): void;
  /** The setup for another trip, with the answers as they were left. */
  startTrip(): void;
  addTrip(trip: SharedTrip & Pick<Trip, 'together'>): void;
  share(trip: Trip): void;
  /** Puts a trip where someone else can change it too; whether it could. */
  planTogether(trip: Trip): Promise<boolean>;
  /** How a trip that's planned together is doing; `undefined` until it's known. */
  synced(id: string): SyncState | undefined;
  toast(text: string): void;
  showStation(station: Station): void;
  /** Google's places; `null` when they're turned off or we have no key. */
  readonly google: PlaceFinder | null;
  /** What Google calls one of our places, if we know. */
  googleId(place: string): string | undefined;
  /** Opens one of Google's places: our page, if we have it, and theirs otherwise. */
  showGoogle(id: string, theirs?: boolean): void;
  /** What a Google Maps link says about its place; nothing, until a short one is opened. */
  spot(url: string): MapSpot;
  /** The settings, where the car is. */
  openSettings(): void;
  /** Goes to where the open trip's car is set. */
  openCar(): void;
}

export const placeIn = (ctx: Context, id: string): Place => ctx.world.places.get(id)!;

/** A component that's given the context. */
export class ViajarElement extends LitElement {
  @property({ attribute: false }) ctx!: Context;
}

/** Controls, cards and text sizes. Every component starts from these. */
export const shared = css`
  :host {
    display: block;
  }
  *,
  *::before,
  *::after {
    box-sizing: border-box;
    /* Tapping twice is choosing twice, never zooming. Said on every element: iOS doesn't
       take it from the page. */
    touch-action: manipulation;
  }
  /* Always wins, even over a component's own display. */
  [hidden] {
    display: none !important;
  }
  h1,
  h2,
  h3,
  p,
  ul,
  ol,
  figure {
    margin: 0;
    padding: 0;
  }
  ul,
  ol {
    list-style: none;
  }
  h1,
  h2,
  h3 {
    font-family: var(--font-display);
    font-weight: 700;
    line-height: 1.2;
    text-wrap: balance;
  }
  h1 {
    font-size: 1.6rem;
  }
  h2 {
    font-size: 1.2rem;
  }
  h3 {
    font-size: 1.05rem;
  }
  a {
    color: var(--color-accent-strong);
  }
  .spot .icon {
    margin-right: 3px;
    vertical-align: -2px;
  }
  .muted {
    color: var(--color-muted);
  }
  .small {
    font-size: 0.85rem;
  }
  .icon {
    flex: none;
  }
  button {
    -webkit-tap-highlight-color: transparent;
    -webkit-user-select: none;
    user-select: none;
    font: inherit;
    color: inherit;
    cursor: pointer;
  }
  :focus-visible {
    outline: 2px solid var(--color-accent-strong);
    outline-offset: 2px;
  }
  .button,
  .icon-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: 44px;
    border: 1px solid var(--color-line);
    border-radius: 999px;
    padding: 0 18px;
    background: var(--color-surface);
    font-weight: 600;
    text-decoration: none;
    color: var(--color-text);
    transition:
      background var(--dur) var(--ease),
      transform var(--dur) var(--ease);
  }
  .button:active,
  .icon-button:active {
    transform: scale(0.97);
  }
  @media (hover: hover) {
    .button:hover,
    .icon-button:hover {
      background: var(--color-accent-soft);
    }
    .primary:hover {
      background: color-mix(in srgb, var(--color-accent) 88%, var(--color-text));
    }
  }
  .primary {
    border-color: transparent;
    background: var(--color-accent);
    color: var(--color-on-accent);
  }
  .quiet {
    border-color: transparent;
    background: transparent;
    color: var(--color-accent-strong);
    padding: 0 10px;
  }
  .danger {
    color: var(--color-danger);
  }
  .icon-button {
    width: 44px;
    padding: 0;
  }
  .button[disabled],
  .icon-button[disabled] {
    opacity: 0.4;
    pointer-events: none;
  }
  .wide {
    width: 100%;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .grow {
    flex: 1;
    min-width: 0;
  }
  .card {
    border: 1px solid var(--color-line);
    border-radius: var(--radius);
    background: var(--color-surface);
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    border: 1px solid var(--color-line);
    border-radius: 999px;
    padding: 0 14px;
    background: var(--color-surface);
    font-size: 0.92rem;
    font-weight: 500;
    white-space: nowrap;
    transition: background var(--dur) var(--ease);
  }
  .chip[aria-pressed='true'],
  .chip[aria-checked='true'] {
    border-color: var(--color-accent-strong);
    background: var(--color-accent-soft);
    color: var(--color-accent-strong);
  }
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    border-radius: 999px;
    padding: 2px 9px;
    background: var(--color-accent-soft);
    color: var(--color-accent-strong);
    font-size: 0.78rem;
    font-weight: 600;
    white-space: nowrap;
  }
  .badge.sun {
    background: var(--color-sun);
    color: var(--color-on-sun);
  }
  .badge.warn {
    background: var(--color-warn-soft);
    color: var(--color-warn);
  }
  /* A place's name inside a sentence. */
  .inline {
    display: inline;
    border: 0;
    padding: 0;
    background: none;
    color: var(--color-accent-strong);
    font-weight: 600;
    text-align: left;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .thumb {
    flex: none;
    width: 64px;
    height: 64px;
    border-radius: var(--radius-small);
    object-fit: cover;
    background: var(--color-accent-soft);
  }
  div.thumb {
    display: grid;
    place-content: center;
    color: var(--color-accent-strong);
  }
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
`;
