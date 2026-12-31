/** Planning a trip with someone else: what's kept about it, and what to do with what arrives. */
import { mergeTrips, same } from './merge.ts';
import type { World } from './planner/world.ts';
import { packTrip, readTrip, unpackTrip, type SharedTrip } from './share.ts';
import type { Together, Trip } from './trip.ts';

/** 128 bits in base 64: nobody guesses one. */
export const isSecret = (x: unknown): x is string => typeof x === 'string' && /^[\w-]{22}$/.test(x);

export function readTogether(raw: unknown): Together | null {
  const { secret, version, base } = (raw ?? {}) as Record<string, unknown>;
  const trip = readTrip(base);
  return isSecret(secret) && Number.isInteger(version) && (version as number) >= 0 && trip
    ? { secret, version: version as number, base: trip }
    : null;
}

/** The trip as the others get it, so two that say the same are equal. */
export const contentOf = (trip: SharedTrip): SharedTrip => unpackTrip(packTrip(trip))!;

/** Whether something here hasn't been sent. */
export const hasNews = (trip: Trip): boolean =>
  trip.together !== undefined &&
  (trip.together.version === 0 || !same(contentOf(trip), trip.together.base));

/**
 * `synced`: both ends say the same. `waiting`: something couldn't be sent or asked yet. `old`:
 * someone has a newer Viajar, and touching their trip with this one could lose part of it.
 */
export type SyncState = 'synced' | 'waiting' | 'old';

export interface Received {
  readonly trip: SharedTrip;
  readonly together: Together;
}

/** The trip with what somebody else sent put in. */
export function receive(
  world: World,
  trip: Trip,
  together: Together,
  version: number,
  theirs: SharedTrip,
): Received {
  return {
    trip: mergeTrips(world, together.base, contentOf(trip), theirs),
    together: { ...together, version, base: theirs },
  };
}
