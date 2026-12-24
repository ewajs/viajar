import { describe, expect, it } from 'vitest';
import {
  clipLine,
  clipRing,
  ringArea,
  round,
  simplifyLine,
  simplifyRing,
  type Point,
} from './simplify.ts';

const box = { west: 0, south: 0, east: 10, north: 10 };

describe('simplify', () => {
  it('drops points that barely stray and keeps the ends', () => {
    const line: Point[] = [
      [0, 0],
      [1, 0.01],
      [2, 0],
      [3, 1],
    ];
    expect(simplifyLine(line, () => 0.1)).toEqual([line[0], line[2], line[3]]);
    expect(simplifyLine(line, () => 5)).toEqual([line[0], line[3]]);
  });

  it('thins a ring without opening it, or gives it up', () => {
    const ring: Point[] = [
      [0, 0],
      [5, 0.01],
      [10, 0],
      [10, 10],
      [0, 10],
      [0, 0],
    ];
    const thin = simplifyRing(ring, () => 0.1);
    expect(thin).toHaveLength(5);
    expect(thin?.[0]).toEqual(thin?.at(-1));
    expect(simplifyRing(ring, () => 100)).toBeNull();
  });

  it('cuts a ring at a box', () => {
    const ring: Point[] = [
      [5, 5],
      [15, 5],
      [15, 8],
      [5, 8],
      [5, 5],
    ];
    const cut = clipRing(ring, box);
    expect(cut && ringArea(cut)).toBeCloseTo(15);
    expect(clipRing(ring, { ...box, east: 2 })).toBeNull();
  });

  it('keeps the parts of a line inside a box', () => {
    const line: Point[] = [
      [1, 1],
      [2, 2],
      [20, 2],
      [3, 3],
      [4, 4],
    ];
    expect(clipLine(line, box)).toHaveLength(2);
  });

  it('rounds, and drops points that became the same', () => {
    expect(
      round(
        [
          [1.0004, 2],
          [1.0001, 2],
          [3, 4],
        ],
        3,
      ),
    ).toEqual([
      [1, 2],
      [3, 4],
    ]);
  });
});
