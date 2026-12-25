/** The day that's being planned, and putting a place in it from wherever it's seen. */
import { addArrival, addTrip } from '../core/planner/edit.ts';
import { daysOf, type Day } from '../core/planner/read.ts';
import { usedIn } from '../core/planner/world.ts';
import { t } from '../i18n/i18n.ts';
import { placeIn, type Context } from './base.ts';
import { dayNumber, weekday } from './format.ts';

export const planningDay = (ctx: Context): Day | undefined => {
  const { trip, planning } = ctx;
  if (!trip || !planning) return undefined;
  const { query, plan } = trip;
  return daysOf(query, plan).find((d) => d.stop === planning.stop && d.index === planning.day + 1);
};

export const dayName = (day: Day): string => `${weekday(day.date)} ${dayNumber(day.date)}`;

/** Whether a place can go into that day: it isn't in the trip yet, nor where one sleeps. */
export const canAdd = (ctx: Context, id: string): boolean =>
  ctx.planning !== null &&
  ctx.trip !== undefined &&
  !usedIn(ctx.trip.plan).has(id) &&
  placeIn(ctx, id).role !== 'stopover';

export function addToDay(ctx: Context, id: string) {
  const { trip, planning } = ctx;
  if (!trip || !planning) return;
  const { query, plan } = trip;
  const { stop, day } = planning;
  const name = t(placeIn(ctx, id).name);
  ctx.edit(
    day < 0
      ? addArrival(ctx.world, query, plan, stop, id)
      : addTrip(ctx.world, query, plan, stop, id, day),
    t({ es: `Sumaste ${name}`, en: `Added ${name}` }),
  );
}
