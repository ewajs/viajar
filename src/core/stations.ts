/** Fuel stations, from OpenStreetMap: scripts/roads/stations.ts writes the file. */
import type { LatLng } from './providers.ts';

export interface StationsFile {
  /** Day of the OpenStreetMap data, `YYYY-MM-DD`. */
  readonly date: string;
  readonly brands: readonly string[];
  /**
   * Three numbers each: latitude and longitude in ten-thousandths of a degree, and twice the
   * brand's index, plus one if it sells CNG.
   */
  readonly points: readonly number[];
}

export interface Station {
  readonly pos: LatLng;
  /** Empty when it has none, or nobody noted it. */
  readonly brand: string;
  /** Compressed natural gas: GNC, what a good part of Argentina's cars run on. */
  readonly cng: boolean;
}

export const readStations = ({ brands, points }: StationsFile): Station[] =>
  Array.from({ length: Math.floor(points.length / 3) }, (_, i) => {
    const [lat, lng, kind] = [points[i * 3]!, points[i * 3 + 1]!, points[i * 3 + 2]!];
    return { pos: [lat / 1e4, lng / 1e4], brand: brands[kind >> 1] ?? '', cng: kind % 2 === 1 };
  });
