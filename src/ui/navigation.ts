/** Links that open the trip, or part of it, in the apps people drive with. No keys, no accounts. */
import { daysOf, legsOf } from '../core/planner/read.ts';
import { placeOf, type World } from '../core/planner/world.ts';
import { hasRoad, PROVINCES, type Place } from '../core/places.ts';
import type { LatLng } from '../core/providers.ts';
import type { Plan, TripQuery } from '../core/trip.ts';
import { t } from '../i18n/i18n.ts';

/** Where a navigator can take one: what's reached on foot or in a 4x4, from where that starts. */
function parked(world: World, id: string): Place {
  const place = placeOf(world, id);
  const from = hasRoad(place) ? undefined : place.plans?.[0]?.from;
  return from ? placeOf(world, from) : place;
}
const at = (world: World, id: string) => parked(world, id).pos.join(',');

/** Phones and tablets, where a Google Maps link may open in its app or its smaller site. */
const onPhone = () => matchMedia('(pointer: coarse)').matches;

/** The trip in Google Maps. It takes nine points on the way at most. */
export function googleMapsLink(
  world: World,
  query: TripQuery,
  plan: Plan,
  phone = onPhone(),
): string {
  const middle = plan.stops.flatMap((s) => [...s.via, s.id]).concat(plan.homeVia);
  // Past nine, beds on the way and visits go first.
  const bases = new Set(plan.stops.filter((s) => !s.overnight).map((s) => s.id));
  const kept = middle.length > 9 ? middle.filter((id) => bases.has(id)).slice(0, 9) : middle;
  const ids = [query.origin, ...kept, query.origin];
  return phone ? googleMapsLeg(world, ids) : namedLink(world, ids);
}

/**
 * The documented link takes coordinates or names. Given coordinates, Google labels each with the
 * nearest shop; given names, it may pick another place called the same. This is the form of the
 * links Google itself makes, which has both, but only its full site reads it (decision 0034).
 */
function namedLink(world: World, ids: readonly string[]): string {
  const places = ids.map((id) => placeOf(world, id));
  const names = places.map((p) =>
    encodeURIComponent(`${t(p.name)}, ${PROVINCES[p.province].name}`).replaceAll('%20', '+'),
  );
  // Each `!Nm` says how many fields it holds, itself aside; `1d` is the longitude, `3e0` by car.
  const points = places.map(({ pos: [lat, lng] }) => `!1m5!1m1!1s0x0:0x0!2m2!1d${lng}!2d${lat}`);
  const fields = places.length * 6 + 1;
  return `https://www.google.com/maps/dir/${names.join('/')}/data=!4m${fields + 1}!4m${fields}${points.join('')}!3e0`;
}

/** Through `ids` in order in Google Maps, in the form that opens anywhere. */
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
export const wazeTo = (world: World, id: string): string => wazeToPoint(parked(world, id).pos);

export const wazeToPoint = (pos: LatLng): string =>
  `https://www.waze.com/ul?ll=${encodeURIComponent(pos.join(','))}&navigate=yes`;

/** One stretch to drive, with no stops in between, so any navigator can take it. */
export interface Stretch {
  readonly date: string;
  readonly from: string;
  readonly to: string;
}

/** Everything one drives, day by day: visits on the way split a drive, and what starts at
 * the door isn't one. */
export function stretchesOf(world: World, query: TripQuery, plan: Plan): Stretch[] {
  const legs = legsOf(world, query, plan);
  return daysOf(query, plan).flatMap((day) => {
    const { date } = day;
    if (day.trip && day.sleep) {
      const { sleep, trip } = day;
      return trip
        .map((to, i) => ({ date, from: trip[i - 1] ?? sleep, to }))
        .filter(({ from, to }) => parked(world, to) !== parked(world, from));
    }
    const leg = day.leg === undefined ? undefined : legs[day.leg];
    if (!leg || leg.noRoad) return [];
    const ids = [leg.from, ...leg.via, leg.to];
    return ids.slice(1).map((to, i) => ({ date, from: ids[i]!, to }));
  });
}
