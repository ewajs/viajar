/**
 * Everything the app remembers and the only way it changes: `reduce(state, action)`, pure.
 * Plans are edited with core/planner and arrive here whole, so undo is just the plan before.
 */
import { NEW_CAR, NEW_HABITS, readCar, readHabits, type Car, type Habits } from './car.ts';
import {
  cleanNote,
  NEW_BUDGET,
  readBudget,
  readNotes,
  type Budget,
  type PlaceNote,
} from './notebook.ts';
import { readName, readPlan, readQuery, type SharedTrip } from './share.ts';
import { readTogether } from './together.ts';
import type { Plan, Together, Trip, TripQuery } from './trip.ts';

export const THEMES = ['argento', 'yerba', 'quebrada'] as const;
export type Theme = (typeof THEMES)[number];
export type Mode = 'auto' | 'light' | 'dark';

export interface Settings {
  readonly theme: Theme;
  readonly mode: Mode;
  /** `null` follows the browser. */
  readonly language: 'es' | 'en' | null;
  readonly car: Car;
  readonly habits: Habits;
  /** What the map shows besides what one is looking at: nothing, until it's asked for. */
  readonly layers: { readonly stations: boolean; readonly places: boolean };
  /** Looking in Google Maps too, when there's signal. */
  readonly google: boolean;
}

export interface State {
  readonly trips: readonly Trip[];
  /** The trip on screen; `null` shows the list of trips. */
  readonly current: string | null;
  /** The setup's answers as they were left, so nobody has to give them twice. */
  readonly draft: TripQuery | null;
  /** Places marked while exploring, with no trip open: the next trip starts from them. */
  readonly wishlist: readonly string[];
  readonly settings: Settings;
}

export const INITIAL: State = {
  trips: [],
  current: null,
  draft: null,
  wishlist: [],
  settings: {
    theme: 'argento',
    mode: 'auto',
    language: null,
    car: NEW_CAR,
    habits: NEW_HABITS,
    layers: { stations: false, places: false },
    google: true,
  },
};

export type Action =
  /** `id` and `now` come from the edge: core has no randomness or clock. */
  | {
      readonly type: 'add-trip';
      readonly id: string;
      readonly now: number;
      readonly trip: SharedTrip & Pick<Trip, 'together'>;
    }
  /** Starts, follows or (with `null`) stops planning a trip with someone else. */
  | { readonly type: 'set-together'; readonly id: string; readonly together: Together | null }
  /** The trip as it is after someone else's changes. */
  | {
      readonly type: 'receive';
      readonly id: string;
      readonly now: number;
      readonly trip: SharedTrip;
      readonly together?: Together;
    }
  | { readonly type: 'open-trip'; readonly id: string | null }
  | { readonly type: 'delete-trip'; readonly id: string }
  | { readonly type: 'rename-trip'; readonly id: string; readonly name: string }
  | { readonly type: 'set-plan'; readonly now: number; readonly plan: Plan }
  | {
      readonly type: 'set-query';
      readonly now: number;
      readonly query: TripQuery;
      readonly plan: Plan;
    }
  /** In the open trip, or in the wishlist when there's none. */
  | { readonly type: 'toggle-loved'; readonly place: string }
  /** On the open trip: what one surely wants to do, what one would if there's time, or neither. */
  | { readonly type: 'set-wish'; readonly place: string; readonly wish: 'yes' | 'maybe' | null }
  | { readonly type: 'set-draft'; readonly query: TripQuery | null }
  | { readonly type: 'clear-wishlist' }
  /** Changes some of a place's note; what's left empty goes. */
  | { readonly type: 'set-note'; readonly place: string; readonly note: Partial<PlaceNote> }
  /** `today`, when a price changed: prices show how old they are. */
  | { readonly type: 'set-budget'; readonly budget: Partial<Budget>; readonly today?: string }
  | { readonly type: 'set-settings'; readonly settings: Partial<Settings> };

export const currentTrip = (state: State): Trip | undefined =>
  state.trips.find((t) => t.id === state.current);

export function reduce(state: State, action: Action): State {
  const change = (id: string | null, edit: (trip: Trip) => Trip): State => ({
    ...state,
    trips: state.trips.map((t) => (t.id === id ? edit(t) : t)),
  });
  switch (action.type) {
    case 'add-trip': {
      const trip: Trip = {
        maybe: [],
        notes: {},
        budget: NEW_BUDGET,
        ...action.trip,
        id: action.id,
        updated: action.now,
      };
      return { ...state, trips: [trip, ...state.trips], current: trip.id };
    }
    case 'open-trip':
      return { ...state, current: action.id };
    case 'delete-trip':
      return {
        ...state,
        trips: state.trips.filter((t) => t.id !== action.id),
        current: state.current === action.id ? null : state.current,
      };
    case 'set-together':
      return change(action.id, (t) => {
        const { together, ...alone } = { ...t, together: action.together };
        return together ? { ...alone, together } : alone;
      });
    case 'receive': {
      const { trip, now, together } = action;
      return change(action.id, (t) => ({
        ...t,
        ...trip,
        maybe: trip.maybe ?? [],
        updated: now,
        ...(together && { together }),
      }));
    }
    case 'rename-trip':
      return change(action.id, (t) => ({ ...t, name: readName(action.name) || t.name }));
    case 'set-plan':
      return change(state.current, (t) => ({ ...t, plan: action.plan, updated: action.now }));
    case 'set-query':
      return change(state.current, (t) => ({
        ...t,
        query: action.query,
        plan: action.plan,
        updated: action.now,
      }));
    case 'toggle-loved': {
      const toggle = (list: readonly string[]) =>
        list.includes(action.place)
          ? list.filter((id) => id !== action.place)
          : [...list, action.place];
      return state.current
        ? change(state.current, (t) => ({
            ...t,
            loved: toggle(t.loved),
            maybe: t.maybe.filter((id) => id !== action.place),
          }))
        : { ...state, wishlist: toggle(state.wishlist) };
    }
    case 'set-wish': {
      const { place, wish } = action;
      const put = (list: readonly string[], on: boolean) => [
        ...list.filter((id) => id !== place),
        ...(on ? [place] : []),
      ];
      return change(state.current, (t) => ({
        ...t,
        loved: put(t.loved, wish === 'yes'),
        maybe: put(t.maybe, wish === 'maybe'),
      }));
    }
    case 'set-note':
      return change(state.current, (t) => {
        const { [action.place]: before, ...others } = t.notes;
        const note = cleanNote({ ...before, ...action.note });
        return { ...t, notes: note ? { ...others, [action.place]: note } : others };
      });
    case 'set-budget':
      return change(state.current, (t) => ({
        ...t,
        budget: readBudget({
          ...t.budget,
          ...action.budget,
          ...(action.today && { updated: action.today }),
        }),
      }));
    case 'set-draft':
      return { ...state, draft: action.query };
    case 'clear-wishlist':
      return { ...state, wishlist: [] };
    case 'set-settings':
      return { ...state, settings: { ...state.settings, ...action.settings } };
  }
}

type Raw = Record<string, unknown>;
const isObject = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);

/** What was saved, keeping every trip that can still be read: one bad trip loses only itself. */
export function readState(raw: unknown): State {
  if (!isObject(raw)) return INITIAL;
  const trips = (Array.isArray(raw.trips) ? (raw.trips as unknown[]) : []).flatMap((t): Trip[] => {
    if (!isObject(t) || typeof t.id !== 'string') return [];
    const query = readQuery(t.query);
    const plan = readPlan(t.plan);
    if (!query || !plan) return [];
    const loved = Array.isArray(t.loved) ? t.loved.filter((x) => typeof x === 'string') : [];
    const maybe = Array.isArray(t.maybe) ? t.maybe.filter((x) => typeof x === 'string') : [];
    const updated = typeof t.updated === 'number' ? t.updated : 0;
    const [notes, budget] = [readNotes(t.notes), readBudget(t.budget)];
    const together = readTogether(t.together);
    return [
      {
        ...{ id: t.id, name: readName(t.name), query, plan, loved, maybe, notes, budget, updated },
        ...(together && { together }),
      },
    ];
  });
  const saved = isObject(raw.settings) ? raw.settings : {};
  const { theme, mode, language } = saved;
  const layers = isObject(saved.layers) ? saved.layers : {};
  return {
    trips,
    current: trips.some((t) => t.id === raw.current) ? (raw.current as string) : null,
    draft: readQuery(raw.draft),
    wishlist: Array.isArray(raw.wishlist) ? raw.wishlist.filter((x) => typeof x === 'string') : [],
    settings: {
      theme: THEMES.find((x) => x === theme) ?? INITIAL.settings.theme,
      mode: mode === 'light' || mode === 'dark' ? mode : 'auto',
      language: language === 'es' || language === 'en' ? language : null,
      car: readCar(saved.car),
      habits: readHabits(saved.habits),
      layers: { stations: layers.stations === true, places: layers.places === true },
      google: saved.google !== false,
    },
  };
}
