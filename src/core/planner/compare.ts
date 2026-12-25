/** Plans side by side, in the same terms, saying which is best at each. */
import type { Plan, TripQuery } from '../trip.ts';
import { totalsOf } from './read.ts';
import { usedIn, type World } from './world.ts';

export type Measure = 'wishes' | 'hours' | 'longest' | 'sights' | 'crowd' | 'gravel' | 'stays';

export interface Row {
  readonly measure: Measure;
  /** One per plan, in order. */
  readonly values: readonly number[];
  /** The plans that do best; none when there's nothing in it, or it's a matter of taste. */
  readonly best: readonly number[];
}

/** Less is better, except for what there is to see. How many places to stay in is a taste. */
const BETTER: Record<Measure, 'less' | 'more' | null> = {
  wishes: 'more',
  hours: 'less',
  longest: 'less',
  sights: 'more',
  crowd: 'less',
  gravel: 'less',
  stays: null,
};
/** Differences smaller than this don't count: nobody chooses a trip for ten minutes. */
const NOTICED: Record<Measure, number> = {
  wishes: 1,
  hours: 0.5,
  longest: 0.25,
  sights: 1,
  crowd: 0.4,
  gravel: 5,
  stays: 1,
};

export function comparePlans(
  world: World,
  query: TripQuery,
  plans: readonly Plan[],
  /** What one asked for by name: how much of it each plan has comes first. */
  loved: readonly string[] = [],
): Row[] {
  const totals = plans.map((plan) => totalsOf(world, query, plan));
  const values: Record<Measure, number[]> = {
    wishes: plans.map((plan) => {
      const used = usedIn(plan);
      return loved.filter((id) => used.has(id)).length;
    }),
    hours: totals.map((x) => x.hours),
    longest: totals.map((x) => x.longestHours),
    stays: totals.map((x) => x.bases),
    // Everything one gets to see, beds on the way aside.
    sights: plans.map((plan) => {
      const beds = plan.stops.filter((s) => s.overnight).map((s) => s.id);
      return [...usedIn(plan)].filter((id) => !beds.includes(id)).length;
    }),
    crowd: totals.map((x) => x.crowd),
    gravel: totals.map((x) => x.unpavedKm),
  };
  const told = (Object.keys(values) as Measure[]).filter((m) => m !== 'wishes' || loved.length);
  return told.map((measure) => {
    const list = values[measure];
    const better = BETTER[measure];
    const goal = better === 'more' ? Math.max(...list) : Math.min(...list);
    const near = list.flatMap((x, i) => (Math.abs(x - goal) < NOTICED[measure] ? [i] : []));
    return { measure, values: list, best: better && near.length < list.length ? near : [] };
  });
}
