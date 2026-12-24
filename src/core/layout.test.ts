import { describe, expect, it } from 'vitest';
import { layout, type LayoutItem } from './layout.ts';

const pin = (x: number, y: number, rank: number, more: Partial<LayoutItem> = {}): LayoutItem => ({
  x,
  y,
  rank,
  fixed: false,
  body: { width: 30, height: 30 },
  label: { width: 60, height: 14 },
  ...more,
});

describe('layout', () => {
  it('draws a lone marker whole with its name below', () => {
    expect(layout([pin(100, 100, 1)])).toEqual([{ whole: true, label: 'below' }]);
  });

  it('shrinks the lower rank of two that overlap, whatever their order', () => {
    const [low, high] = layout([pin(100, 100, 1), pin(110, 100, 2)]);
    expect(low).toEqual({ whole: false, label: null });
    expect(high?.whole).toBe(true);
  });

  it('keeps a marker of the trip in its place and still names it', () => {
    const stop = { fixed: true, small: { width: 20, height: 20 } };
    const [first, second] = layout([pin(100, 100, 2, stop), pin(110, 100, 1, stop)]);
    expect(first?.whole).toBe(true);
    expect(second?.whole).toBe(false);
    expect(second?.label).not.toBeNull();
  });

  it('moves a name to another side, and hides it when none is free', () => {
    // The second marker sits right where the first one's name would go.
    const [above] = layout([pin(100, 100, 2), pin(100, 140, 1)]);
    expect(above?.label).toBe('right');
    const frame = { left: 80, top: 80, right: 120, bottom: 120 };
    expect(layout([pin(100, 100, 1)], { frame })[0]?.label).toBeNull();
  });

  it('never lets two names overlap', () => {
    const placed = layout([pin(100, 100, 2), pin(150, 100, 1)]);
    expect(placed.map((p) => p.label)).toEqual(['below', 'right']);
  });

  it('places scenery last, only where nothing is', () => {
    const name = { background: true, body: { width: 80, height: 12 } };
    const [, hidden, shown] = layout([
      pin(100, 100, 1),
      pin(100, 122, 9, name),
      pin(300, 300, 0, name),
    ]);
    expect(hidden?.whole).toBe(false);
    expect(shown?.whole).toBe(true);
  });

  it('places a thousand markers in a few milliseconds', () => {
    const items = Array.from({ length: 1000 }, (_, i) => pin((i * 37) % 390, (i * 91) % 844, i));
    const start = Date.now();
    layout(items);
    expect(Date.now() - start).toBeLessThan(50);
  });
});
