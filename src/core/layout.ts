/**
 * Decides what fits on the map: which markers are drawn whole, which shrink, and which show
 * their name and on what side. Pure: it gets positions and sizes in pixels and knows nothing
 * of the map. The map calls it when the view stops moving, and a few times a second while it
 * moves.
 *
 * It is greedy: the most important item takes its place first, and each one after takes
 * what's left. Whole markers never overlap each other, and a name never covers a marker of
 * the trip, a whole one or another name. A suggestion that doesn't fit is left to the caller
 * to shrink to a dot, which gives way to everything; a marker of the trip that doesn't fit
 * is drawn smaller but keeps its place.
 */

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface LayoutItem {
  /** Where its centre is on screen. */
  readonly x: number;
  readonly y: number;
  /** Its size when drawn whole. */
  readonly body: Size;
  /** Its name's size; absent when it has none to place. */
  readonly label?: Size;
  /** Higher goes first. */
  readonly rank: number;
  /**
   * Part of the trip: placed before every item that isn't, and never out of the way. When
   * there's no room for it whole it takes `small` (or `body` again, without one).
   */
  readonly fixed: boolean;
  /** Its size when it isn't whole; only read for `fixed` items. */
  readonly small?: Size;
  /**
   * Scenery, such as a province's name: placed after everything else, markers' names
   * included, and only where nothing is.
   */
  readonly background?: boolean;
}

/** The part of the screen names must stay in. */
export interface Frame {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** Where a name goes, relative to its marker. */
export type LabelSide = 'below' | 'right' | 'left' | 'above';

export interface Placement {
  /** Drawn whole; when false, the caller shrinks or hides it. */
  readonly whole: boolean;
  /** `null`: no room for the name. */
  readonly label: LabelSide | null;
}

/** The sides a name tries, in order. */
const SIDES: readonly LabelSide[] = ['below', 'right', 'left', 'above'];

type Rect = readonly [left: number, top: number, right: number, bottom: number];

const overlaps = (a: Rect, b: Rect) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

/**
 * The rectangles already given out, kept by the squares of a grid they touch, so that asking
 * whether a spot is free looks only at its neighbours and not at everything on screen.
 */
class Taken {
  private readonly cells = new Map<number, Rect[]>();

  private *cellsOf(rect: Rect): Generator<number> {
    const size = 96;
    for (let cx = Math.floor(rect[0] / size); cx <= Math.floor(rect[2] / size); cx++)
      for (let cy = Math.floor(rect[1] / size); cy <= Math.floor(rect[3] / size); cy++)
        yield cx * 65536 + cy;
  }

  add(rect: Rect): void {
    for (const cell of this.cellsOf(rect)) {
      const list = this.cells.get(cell);
      if (list) list.push(rect);
      else this.cells.set(cell, [rect]);
    }
  }

  free(rect: Rect): boolean {
    for (const cell of this.cellsOf(rect))
      if (this.cells.get(cell)?.some((other) => overlaps(rect, other))) return false;
    return true;
  }
}

function labelRect(item: LayoutItem, body: Size, label: Size, side: LabelSide, gap: number): Rect {
  const halfW = body.width / 2;
  const halfH = body.height / 2;
  switch (side) {
    case 'below':
      return [
        item.x - label.width / 2,
        item.y + halfH + gap,
        item.x + label.width / 2,
        item.y + halfH + gap + label.height,
      ];
    case 'above':
      return [
        item.x - label.width / 2,
        item.y - halfH - gap - label.height,
        item.x + label.width / 2,
        item.y - halfH - gap,
      ];
    case 'right':
      return [
        item.x + halfW + gap,
        item.y - label.height / 2,
        item.x + halfW + gap + label.width,
        item.y + label.height / 2,
      ];
    case 'left':
      return [
        item.x - halfW - gap - label.width,
        item.y - label.height / 2,
        item.x - halfW - gap,
        item.y + label.height / 2,
      ];
  }
}

export interface LayoutOptions {
  /** Names that would stick out of it aren't shown; absent, any place will do. */
  readonly frame?: Frame;
  /** Pixels kept free around a marker of the trip, and between any marker and its name. */
  readonly gap?: number;
  /** Pixels kept free around every other marker: suggestions are better few than touching. */
  readonly spacing?: number;
}

/** Places every item; the answer has one entry for each, in the same order. */
export function layout(items: readonly LayoutItem[], options: LayoutOptions = {}): Placement[] {
  const { frame, gap = 2, spacing = 8 } = options;
  const order = items
    .map((_, index) => index)
    .sort((a, b) => {
      const A = items[a] as LayoutItem;
      const B = items[b] as LayoutItem;
      return Number(B.fixed) - Number(A.fixed) || B.rank - A.rank || a - b;
    });
  const whole: boolean[] = new Array<boolean>(items.length).fill(false);
  const sides: (LabelSide | null)[] = new Array<LabelSide | null>(items.length).fill(null);
  const taken = new Taken();
  const free = (rect: Rect) => taken.free(rect);
  const around = (item: LayoutItem, size: Size, room: number): Rect => {
    const halfW = size.width / 2 + room / 2;
    const halfH = size.height / 2 + room / 2;
    return [item.x - halfW, item.y - halfH, item.x + halfW, item.y + halfH];
  };

  // Markers first, all of them: a name must not take the place of a marker, however minor.
  for (const index of order) {
    const item = items[index] as LayoutItem;
    if (item.background) continue;
    // A suggestion needs more room around it to be whole than it then takes.
    if (free(around(item, item.body, item.fixed ? gap : spacing))) {
      whole[index] = true;
      taken.add(around(item, item.body, gap));
    } else if (item.fixed) taken.add(around(item, item.small ?? item.body, gap));
  }
  // Then names, for the markers that are whole or part of the trip.
  for (const index of order) {
    const item = items[index] as LayoutItem;
    if (!item.label || item.background || !(whole[index] || item.fixed)) continue;
    const body = whole[index] ? item.body : (item.small ?? item.body);
    for (const side of SIDES) {
      const rect = labelRect(item, body, item.label, side, gap);
      const inside =
        !frame ||
        (rect[0] >= frame.left &&
          rect[1] >= frame.top &&
          rect[2] <= frame.right &&
          rect[3] <= frame.bottom);
      if (!inside || !free(rect)) continue;
      sides[index] = side;
      taken.add(rect);
      break;
    }
  }
  // Scenery last, in what's left.
  for (const index of order) {
    const item = items[index] as LayoutItem;
    if (!item.background) continue;
    const rect = around(item, item.body, gap);
    if (!free(rect)) continue;
    whole[index] = true;
    taken.add(rect);
  }
  return items.map((_, index) => ({ whole: whole[index] as boolean, label: sides[index] ?? null }));
}
