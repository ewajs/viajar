import { css, html, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { setNights } from '../core/planner/edit.ts';
import { daysOf, type Day } from '../core/planner/read.ts';
import { ownOf, scheduleOf } from '../core/planner/schedule.ts';
import { kindOf } from '../core/places.ts';
import { t } from '../i18n/i18n.ts';
import { placeIn, shared, ViajarElement } from './base.ts';
import { dayNumber, list, nights, rounded, weekday } from './format.ts';
import { icon } from './icons.ts';
import { KIND_TEXT } from './texts.ts';

/**
 * @component The days at a stop in a row, always in sight: what each has, at a glance, and which
 * is being planned. At the end, a night more or less.
 *
 * Properties: `stop`, which of the plan's; `day`, the chosen one, -1 being the one one arrives.
 */
@customElement('day-strip')
export class DayStrip extends ViajarElement {
  @property({ type: Number }) stop = 0;
  @property({ type: Number }) day = 0;

  static override styles = [
    shared,
    css`
      :host {
        display: flex;
        gap: 6px;
        padding: 8px 16px;
        overflow-x: auto;
        scrollbar-width: none;
      }
      [role='tablist'] {
        display: flex;
        gap: 6px;
      }
      [role='tab'] {
        display: grid;
        justify-items: center;
        gap: 1px;
        min-width: 58px;
        min-height: 72px;
        border: 1px solid var(--color-line);
        border-radius: var(--radius);
        padding: 6px 8px;
        background: var(--color-surface);
        color: var(--color-muted);
        font-size: 0.75rem;
        line-height: 1.2;
      }
      [role='tab'] b {
        color: var(--color-text);
        font: 700 1.15rem/1.1 var(--font-display);
      }
      [aria-selected='true'] {
        border-color: var(--color-accent-strong);
        background: var(--color-accent-soft);
        box-shadow: inset 0 0 0 1px var(--color-accent-strong);
      }
      .has {
        display: flex;
        gap: 3px;
        height: 18px;
        align-items: center;
        color: var(--color-accent-strong);
        font-weight: 600;
        white-space: nowrap;
      }
      .free {
        color: var(--color-muted);
        font-weight: 400;
      }
      .nights {
        display: grid;
        gap: 4px;
        align-content: center;
      }
      .nights button {
        width: 44px;
        min-height: 34px;
        border-radius: 10px;
      }
    `,
  ];

  override updated(changed: Map<string, unknown>) {
    if (changed.has('day') || changed.has('stop'))
      this.renderRoot
        .querySelector('[aria-selected="true"]')
        ?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  override render() {
    const { ctx, stop: index } = this;
    const trip = ctx.trip;
    const stop = trip?.plan.stops[index];
    if (!trip || !stop) return nothing;
    const { plan, query } = trip;
    const name = t(placeIn(ctx, stop.id).name);
    const nightsTo = (n: number) => {
      // The chosen day may go with the night.
      if (this.day > n - 2) ctx.go({ name: 'days', stop: index, day: n - 2 });
      ctx.edit(setNights(plan, index, n), `${name}: ${nights(n)}`);
    };
    return html`<div role="tablist" aria-label=${t({ es: 'Días', en: 'Days' })}>
        ${daysOf(query, plan)
          .filter((d) => d.stop === index)
          .map((d) => this.#tab(d))}
      </div>
      <div class="nights">
        <button
          class="icon-button"
          aria-label=${t({ es: 'Una noche más', en: 'One night more' })}
          @click=${() => nightsTo(stop.nights + 1)}
        >
          ${icon('plus', 18)}
        </button>
        <button
          class="icon-button"
          ?disabled=${stop.nights <= 1}
          aria-label=${t({ es: 'Una noche menos', en: 'One night less' })}
          @click=${() => nightsTo(stop.nights - 1)}
        >
          ${icon('minus', 18)}
        </button>
      </div>`;
  }

  #tab(day: Day) {
    const { ctx } = this;
    const { plan, query } = ctx.trip!;
    const ids = day.trip ?? [];
    const own = ownOf(plan, day);
    const { arrival } = scheduleOf(ctx.world, query, plan, day, ctx.habits);
    const what = [...ids.map((id) => t(placeIn(ctx, id).name)), ...own.map((o) => o.text)];
    const free = t({ es: 'libre', en: 'free' });
    const on = day.index - 1 === this.day;
    return html`<button
      role="tab"
      aria-selected=${on}
      aria-label="${weekday(day.date)} ${dayNumber(day.date)}: ${what.length ? list(what) : free}"
      @click=${() => ctx.go({ name: 'days', stop: this.stop, day: day.index - 1 })}
    >
      ${weekday(day.date)}<b>${dayNumber(day.date)}</b>
      <span class="has ${what.length || arrival !== null ? '' : 'free'}"
        >${
          what.length
            ? html`${ids.slice(0, 3).map((id) => icon(KIND_TEXT[kindOf(placeIn(ctx, id))].icon, 15))}${
                own.length ? icon('star', 14) : nothing
              }`
            : arrival !== null
              ? html`${icon('flag', 13)}${rounded(arrival)}`
              : free
        }</span
      >
    </button>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'day-strip': DayStrip;
  }
}
