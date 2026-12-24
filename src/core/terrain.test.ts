import { describe, expect, it } from 'vitest';
import {
  ARGENTINA,
  ELEVATION_TIERS,
  latOfTileY,
  metresOf,
  terrariumOf,
  tilesIn,
  tilesOf,
  tileX,
  tileY,
  VIEW_LIMITS,
  viewLimits,
} from './terrain.ts';

describe('terrain', () => {
  it('finds the tile of a place', () => {
    // Buenos Aires, zoom 7.
    expect(Math.floor(tileX(-58.42, 7))).toBe(43);
    expect(Math.floor(tileY(-34.61, 7))).toBe(77);
    expect(latOfTileY(tileY(-34.61, 7), 7)).toBeCloseTo(-34.61, 6);
  });

  it('lists the tiles of each tier', () => {
    const [far, near] = ELEVATION_TIERS;
    // The far box is exactly six zoom 3 tiles.
    expect(tilesIn(far.box, 3)).toHaveLength(6);
    expect(tilesOf(far)).toHaveLength(6 + 24 + 96);
    expect(tilesOf(near)).toHaveLength(50 + 180);
  });

  it('writes whole metres as Terrarium pixels and reads them back', () => {
    for (const metres of [0, 1, 255, 256, 6961])
      expect(metresOf(...terrariumOf(metres))).toBe(metres);
    expect(terrariumOf(0.4)).toEqual([128, 0, 0]);
  });

  it('holds the view around Argentina, in the shape of the window', () => {
    for (const aspect of [0.46, 1.53, 3]) {
      const box = viewLimits(aspect);
      expect(box.west).toBeLessThan(ARGENTINA.west);
      expect(box.east).toBeGreaterThan(ARGENTINA.east);
      expect(box.south).toBeLessThan(ARGENTINA.south);
      expect(box.north).toBeGreaterThan(ARGENTINA.north);
      expect(box.west).toBeGreaterThanOrEqual(VIEW_LIMITS.west);
      expect(box.north).toBeLessThanOrEqual(VIEW_LIMITS.north);
    }
    const phone = viewLimits(0.46);
    const desktop = viewLimits(1.53);
    expect(desktop.east - desktop.west).toBeGreaterThan(phone.east - phone.west);
  });
});
