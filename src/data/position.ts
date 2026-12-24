/** The phone's position, only while it's asked for. */
import type { LatLng } from '../core/providers.ts';

export interface Fix {
  readonly pos: LatLng;
  /** Metres it may be off. */
  readonly accuracy: number;
}
export type NoFix = 'denied' | 'unavailable';

/** Follows the position until the function it returns is called. */
export function followPosition(
  onFix: (fix: Fix) => void,
  onFail: (why: NoFix) => void,
): () => void {
  if (!('geolocation' in navigator)) {
    onFail('unavailable');
    return () => undefined;
  }
  const id = navigator.geolocation.watchPosition(
    ({ coords }) => onFix({ pos: [coords.latitude, coords.longitude], accuracy: coords.accuracy }),
    (error) => onFail(error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable'),
    // Ten seconds old is fine at road speed, and easier on the battery.
    { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 },
  );
  return () => navigator.geolocation.clearWatch(id);
}
