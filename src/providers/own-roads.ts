import type { TravelProvider } from '../core/providers.ts';
import { createRoadTable, type RoadsFile } from '../core/roads.ts';

/** Travel times from our own network, computed from OpenStreetMap by scripts/roads. Works offline. */
export const ownRoads = (url: string): TravelProvider => ({
  id: 'own-roads',
  credit: {
    text: '© OpenStreetMap contributors (ODbL)',
    url: 'https://www.openstreetmap.org/copyright',
  },
  async load() {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    const file = (await response.json()) as RoadsFile;
    return createRoadTable(file.legs);
  },
});
