/**
 * Markers, line labels and the base map's names: ordinary HTML laid over the map's canvas.
 * Markers are real buttons with names, and everything is styled with the design tokens
 * (map.css).
 *
 * Three things happen, on different clocks:
 * - On every frame the map moves, the layer as a whole is slid and scaled to follow it
 *   (`follow`): one change for the page to work out, however many markers there are.
 * - When that has gone too far to be exact (elements would look scaled, or new ones should
 *   come into view), each element is moved to its own place (`place`).
 * - When the map stops, and a few times a second while it moves, `layout` (src/core/layout.ts)
 *   decides again which names show and which places shrink to dots (`arrange`).
 */
import type { GeoJSONSource, LngLat, Map as MapLibre } from 'maplibre-gl';
import { layout, type LayoutItem, type Placement } from '../core/layout.ts';
import type { LatLng, MapEvents, MapMarker } from '../core/providers.ts';
import { BLOCKERS } from './style.ts';

/** A line's label: text in a pill at a point. */
export interface Pill {
  readonly id: string;
  readonly pos: LatLng;
  readonly text: string;
  readonly over: boolean;
}

/** A name on the base map: a province, a country, a sea. */
export interface PlaceName {
  readonly text: string;
  readonly kind: keyof typeof NAMES;
  readonly pos: LatLng;
}

/** For each kind of name: the zooms it shows between, and who wins a spot (higher does). */
const NAMES = {
  // Argentina is named only from afar: closer, its provinces are.
  argentina: { from: 0, to: 4.3, rank: 5 },
  country: { from: 0, to: 9, rank: 4 },
  sea: { from: 0, to: 9, rank: 3 },
  province: { from: 4.3, to: 9.5, rank: 2 },
  island: { from: 3.6, to: 10, rank: 1 },
  city: { from: 7, to: 11, rank: 0 },
} as const;

/** Diameter of each kind of marker, in pixels; map.css gets them as `--whole`. */
const SIZE: Record<MapMarker['kind'], number> = {
  stop: 44,
  trip: 30,
  place: 26,
  overnight: 22,
  home: 22,
  fuel: 24,
};
/** A place with no room to be a photo; map.css gets it as `--dot`. */
const DOT = 10;
/** A marker of the trip with no room to be whole: it shrinks to this share of its size. */
const SMALL = 0.68;
/** Among markers that always show, who gets a name first. */
const ORDER: Record<MapMarker['kind'], number> = {
  stop: 4,
  home: 3,
  overnight: 2,
  fuel: 1,
  trip: 1,
  place: 0,
};
/** Elements this far outside the view are hidden. */
const MARGIN = 130;
/**
 * Between two placements the whole layer is slid and scaled as one (`follow`). It is placed
 * again once it has slid this many pixels, or grown or shrunk by this share.
 */
const SLIDE = 80;
const SCALE = 0.04;
/** While the map moves, the least time between two layouts, in milliseconds. */
const LAYOUT_EVERY = 140;
/** A press that travels further than this is the start of a drag, not a tap. */
const TAP_SLOP = 8;

const ICONS = {
  // A bed: head board, mattress, legs.
  overnight:
    '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4v8M2 10h12v2M14 10V8a2 2 0 0 0-2-2H7v4M4.6 8.2a1 1 0 1 0 0-.01"/></svg>',
  fuel: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0v-6.998a2 2 0 0 0-.59-1.42L18 5M14 21V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v16M2 21h13M3 9h11"/></svg>',
  home: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 8 8 3l5.5 5M4 7v6h8V7"/></svg>',
};

interface Entry {
  readonly el: HTMLElement;
  pos: LatLng;
  /** On-screen centre, whole pixels. */
  x: number;
  y: number;
  shown: boolean;
  width: number;
  height: number;
  /** Hidden by the last layout: a pill or a name with no room. */
  crowded?: boolean;
}
interface NameEntry extends Entry {
  readonly from: number;
  readonly to: number;
  readonly rank: number;
}
interface MarkerEntry extends Entry {
  /** The zooms it shows between, as a name's. */
  from: number;
  readonly to: number;
  marker: MapMarker;
  readonly body: HTMLElement;
  readonly label: HTMLElement;
  labelWidth: number;
  labelHeight: number;
  /** What the last layout made of it, as written to the page. */
  state: string;
}

export class Overlay {
  private readonly root = document.createElement('div');
  private readonly markers = new Map<string, MarkerEntry>();
  private readonly pills = new Map<string, Entry>();
  private names: NameEntry[] = [];
  /** For measuring names: a canvas to write on, and the lettering of stops and of the rest. */
  private readonly pen = document
    .createElement('canvas')
    .getContext('2d') as CanvasRenderingContext2D;
  private readonly fonts = new Map<
    boolean,
    { font: string; height: number; widest: number; padding: number }
  >();
  /** The map's size in CSS pixels, kept so that no frame has to ask the page for it. */
  private width = 0;
  private height = 0;
  /** The last placement: the zoom, and a point of the map with where it was on screen. */
  private placedZoom = 0;
  private placedAt: LngLat;
  private placedX = 0;
  private placedY = 0;
  private selected: string | null = null;
  private lastLayout = 0;
  private pressed: readonly [number, number] | null = null;

  private readonly map: MapLibre;

  constructor(map: MapLibre, events: Pick<MapEvents, 'onSelect' | 'onPoint'>) {
    this.map = map;
    this.placedAt = map.getCenter();
    this.root.className = 'vm-layer';
    this.root.style.setProperty('--dot', `${DOT}px`);
    this.root.style.setProperty('--small', String(SMALL));
    // Inside the canvas container, so a drag that starts on a marker still moves the map.
    map.getCanvasContainer().append(this.root);
    this.root.addEventListener('pointerdown', (e) => (this.pressed = [e.clientX, e.clientY]), true);
    this.root.addEventListener('click', (e) => {
      const button = (e.target as Element).closest<HTMLElement>('.vm');
      const pressed = this.pressed;
      this.pressed = null;
      // The browser sends a click after a drag too; a keyboard click has no position (0).
      const dragged =
        pressed !== null &&
        e.detail > 0 &&
        Math.hypot(e.clientX - pressed[0], e.clientY - pressed[1]) > TAP_SLOP;
      if (button?.dataset.id !== undefined && !dragged) events.onSelect(button.dataset.id);
    });
    const markerOf = (e: PointerEvent) =>
      e.pointerType === 'mouse' && e.target instanceof Element
        ? this.markers.get(e.target.closest<HTMLElement>('.vm')?.dataset.id ?? '')
        : undefined;
    this.root.addEventListener('pointerover', (e) => {
      const entry = markerOf(e);
      if (entry) events.onPoint(entry.marker.id, entry);
    });
    this.root.addEventListener('pointerout', (e) => {
      const entry = markerOf(e);
      if (entry && !entry.el.contains(e.relatedTarget as Node | null)) events.onPoint(null, entry);
    });
    map.on('move', this.onMove);
    map.on('moveend', this.arrange);
    map.on('resize', this.onResize);
    this.onResize();
  }

  /** Whether an element belongs to a marker: a tap on one is not a tap on the empty map. */
  owns(target: EventTarget | null): boolean {
    return target instanceof Node && this.root.contains(target);
  }

  setMarkers(markers: readonly MapMarker[]): void {
    const gone = new Set(this.markers.keys());
    const fresh: MarkerEntry[] = [];
    for (const marker of markers) {
      gone.delete(marker.id);
      const entry = this.markers.get(marker.id);
      if (entry) this.update(entry, marker, fresh);
      else fresh.push(this.create(marker));
    }
    for (const id of gone) {
      this.markers.get(id)?.el.remove();
      this.markers.delete(id);
    }
    for (const entry of fresh) this.measure(entry);
    // Higher ranks on top, kind by kind.
    [...this.markers.values()]
      .sort((a, b) => a.marker.rank - b.marker.rank)
      .forEach((entry, i) => {
        entry.el.style.zIndex = String(ORDER[entry.marker.kind] * 10_000 + i + 1);
      });
    this.arrange();
  }

  setPills(pills: readonly Pill[]): void {
    for (const entry of this.pills.values()) entry.el.remove();
    this.pills.clear();
    for (const pill of pills) {
      const el = document.createElement('span');
      el.className = 'vm-pill';
      el.textContent = pill.text;
      el.classList.toggle('is-over', pill.over);
      this.root.append(el);
      this.pills.set(pill.id, { el, pos: pill.pos, x: 0, y: 0, shown: false, width: 0, height: 0 });
    }
    for (const entry of this.pills.values()) {
      entry.width = entry.el.offsetWidth;
      entry.height = entry.el.offsetHeight;
    }
    for (const entry of this.pills.values()) entry.el.hidden = true;
    this.arrange();
  }

  setNames(names: readonly PlaceName[]): void {
    for (const entry of this.names) entry.el.remove();
    this.names = names.map((name) => {
      const el = document.createElement('span');
      el.className = `vm-name vm-name-${name.kind}`;
      el.textContent = name.text;
      this.root.append(el);
      return {
        el,
        pos: name.pos,
        x: 0,
        y: 0,
        shown: false,
        width: 0,
        height: 0,
        ...NAMES[name.kind],
      };
    });
    for (const entry of this.names) {
      entry.width = entry.el.offsetWidth;
      entry.height = entry.el.offsetHeight;
    }
    for (const entry of this.names) entry.el.hidden = true;
    this.arrange();
  }

  select(id: string | null): void {
    if (this.selected !== null) this.markers.get(this.selected)?.el.classList.remove('is-selected');
    this.selected = id;
    if (id !== null) this.markers.get(id)?.el.classList.add('is-selected');
    this.arrange();
  }

  /** Only a look: nothing around it moves, as it comes and goes with the mouse. */
  point(id: string | null): void {
    this.root.querySelector('.is-pointed')?.classList.remove('is-pointed');
    if (id !== null) this.markers.get(id)?.el.classList.add('is-pointed');
  }

  destroy(): void {
    this.map.off('move', this.onMove);
    this.map.off('moveend', this.arrange);
    this.map.off('resize', this.onResize);
    this.root.remove();
  }

  private create(marker: MapMarker): MarkerEntry {
    const el = document.createElement('button');
    el.type = 'button';
    el.dataset.id = marker.id;
    el.dataset.label = 'none';
    // A place is a dot until a layout finds it room.
    el.className = 'is-dot';
    const body = document.createElement('span');
    body.className = 'vm-body';
    const label = document.createElement('span');
    label.className = 'vm-label';
    el.append(body, label);
    const entry: MarkerEntry = {
      el,
      marker,
      body,
      label,
      pos: marker.pos,
      x: 0,
      y: 0,
      shown: false,
      width: 0,
      height: 0,
      labelWidth: 0,
      labelHeight: 0,
      state: '',
      from: marker.from ?? 0,
      to: Infinity,
    };
    this.fill(entry);
    // Hidden until `place` finds it in view.
    el.hidden = true;
    this.root.append(el);
    this.markers.set(marker.id, entry);
    return entry;
  }

  private update(entry: MarkerEntry, marker: MapMarker, remeasure: MarkerEntry[]): void {
    const old = entry.marker;
    entry.marker = marker;
    entry.pos = marker.pos;
    entry.from = marker.from ?? 0;
    entry.el.classList.toggle('is-faded', marker.faded ?? false);
    if (
      old.kind !== marker.kind ||
      old.label !== marker.label ||
      old.number !== marker.number ||
      old.photo !== marker.photo ||
      old.icon !== marker.icon ||
      old.look !== marker.look
    ) {
      this.fill(entry);
      remeasure.push(entry);
    }
  }

  /**
   * How much room a marker's name takes, worked out by drawing it on a canvas: asking the
   * page would make it lay everything out, hundreds of times over.
   */
  private measure(entry: MarkerEntry): void {
    const stop = entry.marker.kind === 'stop';
    let font = this.fonts.get(stop);
    if (!font) {
      const sample = document.createElement('span');
      sample.className = 'vm-label';
      const parent = document.createElement('span');
      parent.className = stop ? 'vm vm-stop' : 'vm';
      parent.append(sample);
      this.root.append(parent);
      const style = getComputedStyle(sample);
      font = {
        font: `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`,
        height: Math.ceil(parseFloat(style.lineHeight)),
        widest: parseFloat(style.maxWidth),
        padding: parseFloat(style.paddingLeft) + parseFloat(style.paddingRight),
      };
      parent.remove();
      this.fonts.set(stop, font);
    }
    this.pen.font = font.font;
    const width = this.pen.measureText(entry.marker.label).width + font.padding;
    entry.labelWidth = Math.ceil(Math.min(width, font.widest));
    entry.labelHeight = font.height;
  }

  /** Writes what the marker says into its element. */
  private fill(entry: MarkerEntry): void {
    const { el, body, label, marker } = entry;
    const dot = el.classList.contains('is-dot');
    entry.state = '';
    el.className = `vm vm-${marker.kind}`;
    el.classList.toggle('is-dot', marker.kind === 'place' && dot);
    el.classList.toggle('is-selected', marker.id === this.selected);
    el.classList.toggle('is-faded', marker.faded ?? false);
    if (marker.look) el.dataset.look = marker.look;
    el.style.setProperty('--whole', `${SIZE[marker.kind]}px`);
    el.setAttribute('aria-label', marker.label);
    label.textContent = marker.label;
    entry.width = entry.height = SIZE[marker.kind];

    body.replaceChildren();
    if (marker.kind === 'overnight' || marker.kind === 'home' || marker.kind === 'fuel')
      body.innerHTML = ICONS[marker.kind];
    else if (marker.photo !== undefined) {
      const img = document.createElement('img');
      img.alt = '';
      img.draggable = false;
      img.decoding = 'async';
      // Loaded when the marker first shows whole (`arrange`): a dot needs no picture.
      img.dataset.src = marker.photo;
      img.addEventListener('error', () => img.remove());
      body.append(img);
    } else if (marker.icon)
      body.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${marker.icon}</svg>`;
    if (marker.kind === 'stop' && marker.number !== undefined) {
      const badge = document.createElement('span');
      badge.className = 'vm-badge';
      badge.textContent = String(marker.number);
      body.append(badge);
    }
  }

  private readonly onResize = (): void => {
    const container = this.map.getContainer();
    this.width = container.clientWidth;
    this.height = container.clientHeight;
    this.arrange();
  };

  private readonly onMove = (): void => {
    if (performance.now() - this.lastLayout > LAYOUT_EVERY) this.arrange();
    else this.follow();
  };

  /**
   * Keeps the layer on the map without touching its elements. With north up and no tilt, the
   * way from where things were placed to where they are now is the same for all of them: a
   * scale and a slide, which is exactly what one CSS transform on the layer does.
   */
  private follow(): void {
    const scale = 2 ** (this.map.getZoom() - this.placedZoom);
    const now = this.map.project(this.placedAt);
    const dx = now.x - scale * this.placedX;
    const dy = now.y - scale * this.placedY;
    if (Math.abs(scale - 1) > SCALE || Math.hypot(dx, dy) > SLIDE) return this.place();
    this.root.style.transform = `translate(${dx}px,${dy}px) scale(${scale})`;
  }

  /** Moves every element to where its point is now; hides the ones out of view. */
  private place(): void {
    const { width, height } = this;
    const zoom = this.map.getZoom();
    // From here on `follow` measures against this moment.
    this.placedZoom = zoom;
    this.placedAt = this.map.getCenter();
    ({ x: this.placedX, y: this.placedY } = this.map.project(this.placedAt));
    this.root.style.transform = '';
    const move = (entry: Entry | NameEntry) => {
      const point = this.map.project([entry.pos[1], entry.pos[0]]);
      const inView =
        // What's chosen shows from any distance.
        (!('from' in entry) ||
          entry.el.dataset.id === (this.selected ?? undefined) ||
          (zoom >= entry.from && zoom < entry.to)) &&
        point.x > -MARGIN &&
        point.y > -MARGIN &&
        point.x < width + MARGIN &&
        point.y < height + MARGIN;
      if (inView !== entry.shown) {
        entry.shown = inView;
        entry.el.hidden = !inView;
      }
      if (!inView) return;
      const x = Math.round(point.x);
      const y = Math.round(point.y);
      if (x === entry.x && y === entry.y) return;
      entry.x = x;
      entry.y = y;
      entry.el.style.transform = `translate(${x}px,${y}px)`;
    };
    this.markers.forEach(move);
    this.pills.forEach(move);
    this.names.forEach(move);
  }

  /**
   * Tells the map where markers and their names ended up, so the online detail writes no
   * town's name under them (style.ts, `blockers`). Only once the map is still.
   */
  private block(markers: readonly MarkerEntry[], placed: readonly Placement[]): void {
    if (this.map.isMoving()) return;
    const features = markers.flatMap((entry, i) => {
      const { whole, label } = placed[i] ?? { whole: false, label: null };
      const place = entry.marker.kind === 'place' && entry.marker.id !== this.selected;
      if (!whole && place) return [];
      const size = whole ? entry.width : entry.width * SMALL;
      const reach = size / 2 + 2;
      // The middle of the name, on whichever side it went.
      const dx = label === 'right' || label === 'left' ? reach + entry.labelWidth / 2 : 0;
      const dy = label === 'below' || label === 'above' ? reach + entry.labelHeight / 2 : 0;
      const sign = label === 'left' || label === 'above' ? -1 : 1;
      const at = (x: number, y: number, properties: object) => ({
        type: 'Feature' as const,
        properties,
        geometry: { type: 'Point' as const, coordinates: this.map.unproject([x, y]).toArray() },
      });
      return [
        at(entry.x, entry.y, { size }),
        ...(label
          ? [at(entry.x + sign * dx, entry.y + sign * dy, { name: entry.marker.label })]
          : []),
      ];
    });
    this.map.getSource<GeoJSONSource>(BLOCKERS)?.setData({ type: 'FeatureCollection', features });
  }

  /** Decides again what shows whole and which names fit, and applies it. */
  private readonly arrange = (): void => {
    this.lastLayout = performance.now();
    this.place();
    const markers = [...this.markers.values()].filter((entry) => entry.shown);
    const pills = [...this.pills.values()].filter((entry) => entry.shown);
    const names = this.names.filter((entry) => entry.shown);
    const items: LayoutItem[] = [
      ...markers.map((entry) => {
        const { marker } = entry;
        const selected = marker.id === this.selected;
        const lit = marker.faded ? 0 : 1e10;
        return {
          x: entry.x,
          y: entry.y,
          body: entry,
          label: { width: entry.labelWidth, height: entry.labelHeight },
          // What isn't being looked at names itself last.
          rank: selected ? Infinity : lit + ORDER[marker.kind] * 1e9 + marker.rank,
          fixed: selected || marker.kind !== 'place',
          small: { width: entry.width * SMALL, height: entry.height * SMALL },
        };
      }),
      // A line's label matters more than a suggestion, less than anything of the trip.
      ...pills.map((entry) => ({ x: entry.x, y: entry.y, body: entry, rank: 1e8, fixed: false })),
      ...names.map((entry) => {
        return {
          x: entry.x,
          y: entry.y,
          body: entry,
          rank: entry.rank,
          fixed: false,
          background: true,
        };
      }),
    ];
    const { width, height } = this;
    // Names stay clear of the edges and of the panels (the map's padding).
    const pad = this.map.getPadding();
    const frame = {
      left: (pad.left ?? 0) + 2,
      top: (pad.top ?? 0) + 2,
      right: width - (pad.right ?? 0) - 2,
      bottom: height - (pad.bottom ?? 0) - 2,
    };
    const placed = layout(items, { frame });
    markers.forEach((entry, i) => {
      const { whole, label } = placed[i] ?? { whole: true, label: null };
      const place = entry.marker.kind === 'place' && entry.marker.id !== this.selected;
      const state = `${whole ? 'whole' : place ? 'dot' : 'small'} ${label ?? 'none'}`;
      // Most markers come out as they were: the page is only told about the rest.
      if (state === entry.state) return;
      entry.state = state;
      const { el } = entry;
      el.classList.toggle('is-dot', !whole && place);
      el.classList.toggle('is-small', !whole && !place);
      el.dataset.label = label ?? 'none';
      // Dots are reachable from the lists; they'd be hundreds of stops for the Tab key.
      el.tabIndex = whole || !place ? 0 : -1;
      const img =
        whole || !place ? entry.body.querySelector<HTMLImageElement>('img[data-src]') : null;
      if (img?.dataset.src !== undefined) {
        img.src = img.dataset.src;
        delete img.dataset.src;
      }
    });
    this.block(markers, placed);
    // For dev/perf.ts and the browser's performance panel.
    performance.measure('viajar-map-layout', { start: this.lastLayout });
    [...pills, ...names].forEach((entry, i) => {
      const crowded = !(placed[markers.length + i]?.whole ?? true);
      if (crowded === entry.crowded) return;
      entry.crowded = crowded;
      entry.el.classList.toggle('is-crowded', crowded);
    });
  };
}
