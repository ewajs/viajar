/** What to know before setting off on a drive. Fuel has its own file: refuel.ts. */
import { withRests, type Habits } from '../car.ts';
import { sunOn } from '../sky.ts';
import type { Leg } from './read.ts';
import { placeOf, visitHours, type World } from './world.ts';

export interface RoadDay {
  /**
   * The latest to leave and arrive before sunset, visits and rests included, as an hour of
   * the day; `null` where the Sun doesn't set.
   */
  readonly leaveBy: number | null;
  /** When one gets there leaving at the usual time. */
  readonly arrival: number;
  readonly sunset: number | null;
}

export function roadDay(world: World, leg: Leg, date: string, habits: Habits): RoadDay {
  const sunset = sunOn(date, placeOf(world, leg.to).pos)?.set ?? null;
  const visits = leg.via.reduce((sum, id) => sum + visitHours(placeOf(world, id)), 0);
  const all = withRests(leg.hours, habits) + visits;
  return {
    leaveBy: sunset === null ? null : sunset - all,
    arrival: habits.departure + all,
    sunset,
  };
}
