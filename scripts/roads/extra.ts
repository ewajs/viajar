/**
 * Legs the network can't work out, written by hand. For now, the way to Tierra del Fuego:
 * it crosses Chile and the Strait of Magellan by ferry, and the OpenStreetMap extract ends at
 * the border.
 */
import { encodeLine, type RoadLeg } from '../../src/core/roads.ts';

export const EXTRA_LEGS: readonly RoadLeg[] = [
  {
    a: 'rio-gallegos',
    b: 'rio-grande',
    // Our estimate: some five hours at the wheel, and two for the ferry and both borders.
    hours: 7,
    km: 380,
    unpavedKm: 0,
    line: encodeLine([
      [-51.623, -69.218],
      [-52.14, -69.53], // Monte Aymond, the border
      [-52.456, -69.545], // Primera Angostura, the ferry
      [-52.5, -69.63],
      [-52.776, -69.29], // Cerro Sombrero
      [-53.317, -68.655], // San Sebastián, the border again
      [-53.7858, -67.7019],
    ]),
    // Unknown on the Chilean side: marked at both ends only.
    fuel: [0, 380],
  },
];
