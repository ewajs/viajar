import { describe, expect, it } from 'vitest';
import { road } from './planner/testing.ts';
import { createRoadTable, decodeLine, encodeLine, thinMarks } from './roads.ts';

describe('encoded lines', () => {
  it('match the format’s own example', () => {
    const points = [
      [38.5, -120.2],
      [40.7, -120.95],
      [43.252, -126.453],
    ] as const;
    expect(encodeLine(points)).toBe('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
    expect(decodeLine('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual(points);
  });
});

describe('createRoadTable', () => {
  const line = encodeLine([
    [-30, -60],
    [-31, -61],
  ]);
  const table = createRoadTable([
    { ...road('a', 'b', 1), line },
    road('b', 'c', 1),
    road('a', 'c', 1.5, 40),
  ]);
  it('chains legs, both ways alike', () => {
    expect(table.route('a', 'c', 'avoid')).toEqual({ hours: 2, km: 180, unpavedKm: 0 });
    expect(table.route('c', 'a', 'avoid')?.hours).toBe(2);
  });
  it('takes the gravel when it’s fine', () => {
    expect(table.route('a', 'c', 'any')).toMatchObject({ hours: 1.5, unpavedKm: 40 });
  });
  it('turns a line round when driven backwards', () => {
    expect(table.line('b', 'a', 'avoid')).toEqual([
      [-31, -61],
      [-30, -60],
    ]);
  });
  it('knows when there’s no road', () => {
    expect(table.route('a', 'nowhere', 'any')).toBeNull();
    expect(table.line('a', 'nowhere', 'any')).toEqual([]);
  });
});

describe('thinMarks', () => {
  it('never opens a gap in a long run of marks', () => {
    const everyKm = Array.from({ length: 200 }, (_, i) => i);
    const kept = thinMarks(everyKm);
    expect(kept.length).toBeLessThan(30);
    expect(Math.max(...kept.slice(1).map((km, i) => km - kept[i]!))).toBeLessThanOrEqual(10);
  });
  it('keeps both ends of a real gap', () => {
    expect(thinMarks([0, 1, 2, 3, 150, 151, 152])).toEqual([0, 3, 150, 152]);
  });
});
