/** What to download for a trip without signal. */
import type { Place } from './places.ts';
import { usedIn } from './planner/world.ts';
import type { Trip } from './trip.ts';

interface Picture {
  readonly file: string;
  readonly thumb: string;
}

/**
 * The pictures worth keeping: every small one, for lists and the map, and the big ones only of the
 * provinces the trips go through. All of them would be some 80 MB.
 */
export function picturesToKeep(
  places: ReadonlyMap<string, Place>,
  photos: Readonly<Record<string, readonly Picture[]>>,
  trips: readonly Pick<Trip, 'plan'>[],
): string[] {
  const provinces = new Set(
    trips.flatMap((trip) => [...usedIn(trip.plan)].map((id) => places.get(id)?.province)),
  );
  return Object.entries(photos).flatMap(([id, list]) =>
    list.flatMap((p) => (provinces.has(places.get(id)?.province) ? [p.thumb, p.file] : [p.thumb])),
  );
}
