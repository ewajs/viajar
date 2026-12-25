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

/** The brands one can choose to fill up at: the ones with stations all over a part of the country. */
export const BRANDS = ['YPF', 'Shell', 'Axion', 'Puma', 'Gulf', 'Dapsa', 'Refinor'] as const;

/** As mapped by many hands: "PUMA ENERGY", "Axion Energy" and "dapsa" are the ones we know. */
const known = (brand: string): string => {
  const plain = brand.toLowerCase();
  return BRANDS.find((b) => plain.split(' ')[0] === b.toLowerCase()) ?? brand;
};

export const readStations = ({ brands, points }: StationsFile): Station[] => {
  const names = brands.map(known);
  return Array.from({ length: Math.floor(points.length / 3) }, (_, i) => {
    const [lat, lng, kind] = [points[i * 3]!, points[i * 3 + 1]!, points[i * 3 + 2]!];
    return { pos: [lat / 1e4, lng / 1e4], brand: names[kind >> 1] ?? '', cng: kind % 2 === 1 };
  });
};
