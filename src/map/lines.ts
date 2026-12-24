/**
 * The trip's lines. They are drawn by the map itself (style.ts has their layers), from two
 * sources: `lines` holds the finished ones, and `drawing` the ones that are new, which grow
 * from their start for a moment before moving to the first. Only `drawing` is rewritten on
 * each frame, and only while something is growing.
 */
import type { GeoJSONSource, Map as MapLibre } from 'maplibre-gl';
import { lengthsAlong, startOfLine } from '../core/lines.ts';
import type { LatLng, MapLine } from '../core/providers.ts';
import { DRAWING, LINES } from './style.ts';

/** How long a line takes to draw on, in milliseconds. */
const DRAW_MS = 520;

const feature = (line: MapLine, points: readonly LatLng[]) => ({
  type: 'Feature' as const,
  properties: {
    kind: line.kind,
    over: line.over,
    tone: line.tone ?? 0,
    faded: line.faded ?? false,
  },
  geometry: { type: 'LineString' as const, coordinates: points.map(([lat, lng]) => [lng, lat]) },
});
const collection = (features: ReturnType<typeof feature>[]) => ({
  type: 'FeatureCollection' as const,
  features,
});
/** Tells a line that changed from the same one sent again. */
const signature = (line: MapLine) =>
  `${line.kind}|${line.points.length}|${line.points[0]?.join()}|${line.points.at(-1)?.join()}`;

export class Lines {
  private lines: readonly MapLine[] = [];
  private seen = new Map<string, string>();
  private frame = 0;
  private readonly map: MapLibre;

  constructor(map: MapLibre) {
    this.map = map;
  }

  set(lines: readonly MapLine[]): void {
    cancelAnimationFrame(this.frame);
    const before = this.seen;
    this.seen = new Map(lines.map((line) => [line.id, signature(line)]));
    this.lines = lines;
    // Comparing plans goes back and forth: drawing them on every time would be tiring.
    const still =
      lines.some((line) => line.tone) || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fresh = still
      ? []
      : lines.filter((line) => before.get(line.id) !== this.seen.get(line.id));
    if (!fresh.length) return this.settle();

    this.source(LINES)?.setData(
      collection(lines.filter((l) => !fresh.includes(l)).map((l) => feature(l, l.points))),
    );
    const measured = fresh.map((line) => ({ line, lengths: lengthsAlong(line.points) }));
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / DRAW_MS);
      if (t === 1) return this.settle();
      // Fast at first, easing into place.
      const eased = 1 - (1 - t) ** 3;
      this.source(DRAWING)?.setData(
        collection(
          measured.map(({ line, lengths }) =>
            feature(line, startOfLine(line.points, lengths, eased)),
          ),
        ),
      );
      this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
  }

  /** Everything whole, nothing growing. */
  private settle(): void {
    this.source(LINES)?.setData(collection(this.lines.map((line) => feature(line, line.points))));
    this.source(DRAWING)?.setData(collection([]));
  }

  private source(id: string): GeoJSONSource | undefined {
    return this.map.getSource<GeoJSONSource>(id);
  }
}
