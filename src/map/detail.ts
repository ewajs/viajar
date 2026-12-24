/**
 * Online detail: streets, towns and exact water from OpenFreeMap, drawn over our base from
 * about zoom 7. It is an extra and behaves like one: it is only asked for when the browser
 * says there's a connection, it is taken out again when tiles stop arriving, and nothing
 * else waits for it. The base never changes because of it until a first tile has arrived.
 */
import type { MapLibreEvent, Map as MapLibre } from 'maplibre-gl';
import {
  ABOVE_DETAIL_NAMES,
  ABOVE_GROUND,
  DETAIL,
  detailGround,
  detailLabels,
  type Look,
} from './style.ts';

/** Says where today's tiles are: their address changes with every weekly build. */
const TILEJSON = 'https://tiles.openfreemap.org/planet';
/** Failed tiles in a row before giving up for a while. */
const TOO_MANY = 4;
/** Wait before trying again, in milliseconds: doubles on each failure, up to the longest. */
const RETRY_FIRST = 30_000;
const RETRY_LONGEST = 600_000;

export class Detail {
  /** Layers are in the map. */
  private added = false;
  /** A tile has arrived since they were added: the base may count on it. */
  private arrived = false;
  private failures = 0;
  private wait = RETRY_FIRST;
  private timer = 0;
  private readonly cancel = new AbortController();

  private readonly map: MapLibre;
  private readonly look: () => Look;
  private readonly onChange: (showing: boolean) => void;

  /**
   * @param look - the colours and fonts of the moment, asked each time layers are added
   * @param onChange - called when detail starts or stops being something to count on
   */
  constructor(map: MapLibre, look: () => Look, onChange: (showing: boolean) => void) {
    this.map = map;
    this.look = look;
    this.onChange = onChange;
    const { signal } = this.cancel;
    addEventListener('online', () => void this.add(), { signal });
    addEventListener('offline', () => this.remove(), { signal });
    map.on('sourcedata', this.onData);
    map.on('error', this.onError);
    void this.add();
  }

  /** Whether its layers are in the map, to repaint them with the rest. */
  get showing(): boolean {
    return this.added;
  }

  destroy(): void {
    this.cancel.abort();
    clearTimeout(this.timer);
    this.map.off('sourcedata', this.onData);
    this.map.off('error', this.onError);
  }

  private async add(): Promise<void> {
    clearTimeout(this.timer);
    if (this.added || !navigator.onLine || this.cancel.signal.aborted) return;
    try {
      const response = await fetch(TILEJSON, {
        signal: AbortSignal.any([this.cancel.signal, AbortSignal.timeout(8000)]),
      });
      const { tiles, maxzoom } = (await response.json()) as { tiles: string[]; maxzoom?: number };
      if (!response.ok || !tiles.length) throw new Error('no tiles');
      if (this.added || this.cancel.signal.aborted) return;
      this.map.addSource(DETAIL, { type: 'vector', tiles, maxzoom: maxzoom ?? 14 });
      const look = this.look();
      for (const layer of detailGround(look)) this.map.addLayer(layer, ABOVE_GROUND);
      for (const layer of detailLabels(look)) this.map.addLayer(layer, ABOVE_DETAIL_NAMES);
      this.added = true;
      this.failures = 0;
    } catch {
      this.retryLater();
    }
  }

  private remove(): void {
    if (!this.added) return;
    this.added = false;
    for (const layer of this.map.getStyle().layers)
      if ('source' in layer && layer.source === DETAIL) this.map.removeLayer(layer.id);
    this.map.removeSource(DETAIL);
    if (this.arrived) this.onChange(false);
    this.arrived = false;
  }

  private retryLater(): void {
    if (this.cancel.signal.aborted) return;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.add(), this.wait);
    this.wait = Math.min(this.wait * 2, RETRY_LONGEST);
  }

  private readonly onData = (e: MapLibreEvent & { sourceId?: string; tile?: unknown }): void => {
    if (e.sourceId !== DETAIL || e.tile === undefined || !this.added) return;
    this.failures = 0;
    this.wait = RETRY_FIRST;
    if (!this.arrived) {
      this.arrived = true;
      this.onChange(true);
    }
  };

  private readonly onError = (e: object): void => {
    if (!('sourceId' in e)) return;
    if (e.sourceId !== DETAIL || !this.added) return;
    if (++this.failures < TOO_MANY) return;
    this.remove();
    this.retryLater();
  };
}
