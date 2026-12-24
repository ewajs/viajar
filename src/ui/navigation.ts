/** Links that open the trip, or part of it, in the apps people drive with. No keys, no accounts. */
import { daysOf, legsOf } from '../core/planner/read.ts';
import { placeOf, type World } from '../core/planner/world.ts';
import type { Plan, TripQuery } from '../core/trip.ts';

const at = (world: World, id: string) => placeOf(world, id).pos.join(',');

/** The trip in Google Maps, for driving it there. It takes nine points on the way at most. */
export function googleMapsLink(world: World, query: TripQuery, plan: Plan): string {
  const middle = plan.stops.flatMap((s) => [...s.via, s.id]).concat(plan.homeVia);
  // Past nine, beds on the way and visits go first.
  const bases = new Set(plan.stops.filter((s) => !s.overnight).map((s) => s.id));
  const kept = middle.length > 9 ? middle.filter((id) => bases.has(id)).slice(0, 9) : middle;
  const params = new URLSearchParams({
    api: '1',
    travelmode: 'driving',
    origin: at(world, query.origin),
    destination: at(world, query.origin),
    ...(kept.length && { waypoints: kept.map((id) => at(world, id)).join('|') }),
  });
  return `https://www.google.com/maps/dir/?${params}`;
}

/** One drive in Google Maps, through `ids` in order. */
export function googleMapsLeg(world: World, ids: readonly string[]): string {
  const params = new URLSearchParams({
    api: '1',
    travelmode: 'driving',
    origin: at(world, ids[0]!),
    destination: at(world, ids.at(-1)!),
    ...(ids.length > 2 && {
      waypoints: ids
        .slice(1, -1)
        .map((id) => at(world, id))
        .join('|'),
    }),
  });
  return `https://www.google.com/maps/dir/?${params}`;
}

/** To a place in Google Maps, from wherever one is. */
export const googleMapsTo = (world: World, id: string): string =>
  `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${at(world, id)}`;

/** To a place in Waze, from wherever one is: it takes one destination and nothing else. */
export const wazeTo = (world: World, id: string): string =>
  `https://www.waze.com/ul?ll=${encodeURIComponent(at(world, id))}&navigate=yes`;

/** One stretch to drive, with no stops in between, so any navigator can take it. */
export interface Stretch {
  readonly date: string;
  readonly from: string;
  readonly to: string;
}

/** Everything one drives, day by day: visits on the way split a drive, tours aren't driven. */
export function stretchesOf(world: World, query: TripQuery, plan: Plan): Stretch[] {
  const legs = legsOf(world, query, plan);
  return daysOf(query, plan).flatMap((day) => {
    const { date } = day;
    if (day.trip && day.sleep) {
      const { sleep, trip } = day;
      if (trip.some((id) => placeOf(world, id).tour)) return [];
      return trip.map((to, i) => ({ date, from: trip[i - 1] ?? sleep, to }));
    }
    const leg = day.leg === undefined ? undefined : legs[day.leg];
    if (!leg || leg.noRoad) return [];
    const ids = [leg.from, ...leg.via, leg.to];
    return ids.slice(1).map((to, i) => ({ date, from: ids[i]!, to }));
  });
}
