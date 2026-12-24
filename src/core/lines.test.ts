import { describe, expect, it } from 'vitest';
import { lengthsAlong, pointAlong, startOfLine } from './lines.ts';
import type { LatLng } from './providers.ts';

// On the equator, where a degree east is as long as a degree north.
const line: LatLng[] = [
  [0, 0],
  [0, 2],
  [2, 2],
];

describe('lines', () => {
  it('measures up to each point', () => {
    const lengths = lengthsAlong(line);
    expect(lengths[0]).toBe(0);
    expect(lengths[1]).toBeCloseTo(2, 2);
    expect(lengths[2]).toBeCloseTo(4, 2);
  });

  it('finds the middle', () => {
    const middle = pointAlong(line, 0.5);
    expect(middle?.[0]).toBeCloseTo(0, 2);
    expect(middle?.[1]).toBeCloseTo(2, 2);
    expect(pointAlong([], 0.5)).toBeNull();
  });

  it('cuts the first part, ending between two points', () => {
    const lengths = lengthsAlong(line);
    const part = startOfLine(line, lengths, 0.75);
    expect(part).toHaveLength(3);
    expect(part[2]?.[0]).toBeCloseTo(1, 2);
    expect(startOfLine(line, lengths, 0)).toEqual([[0, 0]]);
    expect(startOfLine(line, lengths, 1)).toEqual(line);
  });
});
