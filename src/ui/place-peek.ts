import { css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { hoursBetween } from '../core/planner/world.ts';
import { kindOf } from '../core/places.ts';
import { t } from '../i18n/i18n.ts';
import { placeIn, shared, ViajarElement } from './base.ts';
import { hours } from './format.ts';
import { icon } from './icons.ts';
import { thumb } from './parts.ts';
import { KIND_TEXT } from './texts.ts';

/** How wide the card is, and how far from the marker, in px. */
const WIDTH = 288;
const GAP = 26;

/**
 * @component What a place on the map is, before opening it: beside the marker under the mouse, or
 * at the bottom of the map after a tap, where another tap opens it.
 *
 * Methods: `show(place, at)`, with the marker's position to be beside it; `hide()`.
 * Property: `bottom`, what covers the map from below, in px. Fires `open-place` (detail: the id).
 */
@customElement('place-peek')
export class PlacePeek extends ViajarElement {
  @property({ type: Number }) bottom = 0;
  @state() private shown: { place: string; at?: { x: number; y: number } } | null = null;

  static override styles = [
    shared,
    css`
      :host {
        position: absolute;
        inset: 0;
        z-index: 3;
        overflow: hidden;
        pointer-events: none;
      }
      button {
        position: absolute;
        display: flex;
        align-items: center;
        gap: 12px;
        width: ${WIDTH}px;
        padding: 10px;
        text-align: left;
        box-shadow: var(--shadow);
        animation: appear var(--dur) var(--ease);
      }
      .tapped {
        right: 0;
        left: 0;
        width: min(420px, calc(100% - 24px));
        margin: 0 auto;
        pointer-events: auto;
      }
      .thumb {
        width: 72px;
        height: 72px;
      }
      b {
        font: 700 1rem/1.2 var(--font-display);
      }
      .text {
        display: -webkit-box;
        overflow: hidden;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        font-size: 0.85rem;
        line-height: 1.35;
      }
      @keyframes appear {
        from {
          opacity: 0;
        }
      }
    `,
  ];

  get place(): string | null {
    return this.shown?.place ?? null;
  }

  show(place: string, at?: { x: number; y: number }) {
    this.shown = { place, ...(at && { at }) };
  }

  hide() {
    this.shown = null;
  }

  override render() {
    const { ctx, shown } = this;
    if (!shown) return nothing;
    const place = placeIn(ctx, shown.place);
    const kind = KIND_TEXT[kindOf(place)];
    const { at } = shown;
    // On the side where it fits, and never past the edges.
    const right = at && at.x + GAP + WIDTH < this.clientWidth;
    const left = at && (right ? at.x + GAP : Math.max(8, at.x - GAP - WIDTH));
    const top = at && Math.min(Math.max(8, at.y - 46), this.clientHeight - 110);
    return html`<button
      class="card ${at ? '' : 'tapped'}"
      style=${at ? `left:${left}px;top:${top}px` : `bottom:${this.bottom + 12}px`}
      tabindex=${at ? -1 : 0}
      @click=${() =>
        this.dispatchEvent(new CustomEvent<string>('open-place', { detail: shown.place }))}
    >
      ${thumb(ctx, shown.place)}
      <span class="grow">
        <b>${t(place.name)}</b><br />
        <span class="small muted">${t(kind)}${this.#from(shown.place)}</span>
        <span class="text"
          >${place.plans?.[0] ? t(place.plans[0].what) : place.about ? t(place.about) : ''}</span
        >
      </span>
      ${at ? nothing : icon('next')}
    </button>`;
  }

  /** How far it is from the open stop, or the nearest one. */
  #from(id: string): string {
    const { ctx } = this;
    const { trip, focus } = ctx;
    if (!trip || trip.plan.stops.some((s) => s.id === id)) return '';
    const stops = trip.plan.stops.filter((s) => !s.overnight);
    const open = focus && 'stop' in focus ? trip.plan.stops[focus.stop] : undefined;
    const [near] = (open ? [open] : stops)
      .map((s) => ({ s, hours: hoursBetween(ctx.world, trip.query, s.id, id) }))
      .sort((x, y) => x.hours - y.hours);
    if (!near || near.hours > 4) return '';
    const base = t(placeIn(ctx, near.s.id).name);
    return t({
      es: ` · a ${hours(near.hours)} de ${base}`,
      en: ` · ${hours(near.hours)} from ${base}`,
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'place-peek': PlacePeek;
  }
}
