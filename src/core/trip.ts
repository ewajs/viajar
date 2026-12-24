/**
 * What the app remembers: trips, each with what was asked for (the query) and the answer
 * being worked on (the plan). Plain data, so it can be stored, compared and put in a link.
 */
import type { Budget, Notes } from './notebook.ts';
import { APPEALS, type Appeal, type Region } from './places.ts';
import type { GravelTolerance } from './providers.ts';

/** What the traveller can care about: every appeal, plus places without crowds. */
export const INTERESTS = [...APPEALS, 'quiet'] as const;
export type Interest = Appeal | 'quiet';

/** 0: doesn't matter; 3: what the trip is about. */
export type Weight = 0 | 1 | 2 | 3;

/** What a trip has to fulfil: the setup's questions. */
export interface TripQuery {
  /** The place it leaves from and comes back to. */
  readonly origin: string;
  /** First and last day, `YYYY-MM-DD`. */
  readonly start: string;
  readonly end: string;
  /** Where to look; empty means anywhere. */
  readonly regions: readonly Region[];
  /** The longest drive in a day, in hours; and in km, when that matters too. */
  readonly maxHours: number;
  readonly maxKm: number | null;
  /** How far a day trip may go, in hours one way. */
  readonly tripHours: number;
  /** How many places to stay in; `null` lets the planner decide. */
  readonly bases: number | null;
  readonly gravel: GravelTolerance;
  /** `calm` leaves free days; `full` fills them. */
  readonly pace: 'calm' | 'balanced' | 'full';
  readonly interests: Readonly<Partial<Record<Interest, Weight>>>;
}

/** The places one day visits, in order; none on a free day. */
export type DayTrip = readonly string[];

export interface Stop {
  readonly id: string;
  readonly nights: number;
  /** What each full day here is for, the first being the day after arriving. */
  readonly trips: readonly DayTrip[];
  /** Places visited on the way here. */
  readonly via: readonly string[];
  /** Only a bed on the way: the planner may move it. */
  readonly overnight?: boolean;
}

export interface Plan {
  readonly stops: readonly Stop[];
  /** Places visited on the way back. */
  readonly homeVia: readonly string[];
}

export interface Trip {
  readonly id: string;
  readonly name: string;
  readonly query: TripQuery;
  readonly plan: Plan;
  /** Places the traveller marked: the planner prefers them. */
  readonly loved: readonly string[];
  /** Bookings and notes, by place. */
  readonly notes: Notes;
  readonly budget: Budget;
  /** When it was last changed, ms. */
  readonly updated: number;
}
