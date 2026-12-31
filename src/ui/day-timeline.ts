import { css, html, nothing, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { addOwn, removeOwn, removeVisit, setHour, setStart } from '../core/planner/edit.ts';
import { legsOf, type Day } from '../core/planner/read.ts';
import { betterStart, dayKey, partOf, scheduleOf, type Slot } from '../core/planner/schedule.ts';
import { visitOf } from '../core/planner/world.ts';
import { kindOf, type PartOfDay } from '../core/places.ts';
import { sunOn } from '../core/sky.ts';
import type { Plan } from '../core/trip.ts';
import { t } from '../i18n/i18n.ts';
import { placeIn, shared, ViajarElement } from './base.ts';
import { clock, hours } from './format.ts';
import { icon, type IconName } from './icons.ts';
import { KIND_TEXT } from './texts.ts';
import { inWords, written } from './written.ts';

const PART_TEXT: Record<PartOfDay, { es: string; en: string }> = {
  morning: { es: 'Mañana', en: 'Morning' },
  afternoon: { es: 'Tarde', en: 'Afternoon' },
  evening: { es: 'Noche', en: 'Evening' },
};

/** "09:05", as a time field wants it, and back to hours. */
const asField = (hour: number): string => clock(hour % 24).padStart(5, '0');
const fromField = (text: string): number | null => {
  const [h, m] = text.split(':').map(Number);
  return h === undefined || m === undefined || Number.isNaN(h + m) ? null : h + m / 60;
};
/** Browsers call every digit, or turn of the wheel, a change: it's saved once they stop, in ms. */
const SETTLED = 700;
/** Our own times are estimates: to the nearest five minutes. */
const about = (hour: number): string => clock((Math.round(hour * 12) / 12) % 24);

/**
 * @component A day in hours: when one leaves, gets to each place, eats and is back. Every time
 * is worked out; the ones that matter can be set, and the rest goes around them.
 *
 * Properties: `day`; `readonly`, only to look at.
 */
@customElement('day-timeline')
export class DayTimeline extends ViajarElement {
  @property({ attribute: false }) day!: Day;
  @property({ type: Boolean }) readonly = false;
  /** The visit whose hour is being set. */
  @state() private setting: string | null = null;
  @state() private adding = false;

  static override styles = [
    shared,
    css`
      h4 {
        margin: 10px 0 2px;
        color: var(--color-muted);
        font: 600 0.74rem var(--font-ui);
        letter-spacing: 0.06em;
        text-transform: uppercase;
      }
      .slot {
        display: grid;
        grid-template-columns: 46px 22px 1fr auto;
        align-items: center;
        gap: 6px;
        min-height: 40px;
      }
      .time {
        font-size: 0.88rem;
        font-variant-numeric: tabular-nums;
        font-weight: 600;
        text-align: right;
      }
      /* Tapping an hour sets it. */
      button.time {
        min-height: 40px;
        border: 0;
        padding: 0;
        background: none;
        text-decoration: underline dotted;
        text-underline-offset: 4px;
      }
      button.time.set {
        color: var(--color-accent-strong);
        text-decoration-style: solid;
      }
      .visit {
        align-items: start;
      }
      .visit > .icon {
        margin-top: 10px;
      }
      .fuel {
        min-height: 30px;
        font-size: 0.88rem;
      }
      .fuel > .icon {
        color: var(--color-warn);
      }
      .slot > .icon {
        justify-self: center;
        color: var(--color-muted);
      }
      .drive {
        min-height: 30px;
        color: var(--color-muted);
        font-size: 0.88rem;
      }
      .drive .time {
        font-weight: 400;
      }
      .visit > .icon,
      .own > .icon,
      .arrive > .icon {
        color: var(--color-accent-strong);
      }
      .what {
        min-width: 0;
        border: 0;
        padding: 6px 0;
        background: none;
        line-height: 1.3;
        text-align: left;
      }
      .late {
        color: var(--color-warn);
        font-weight: 600;
      }
      .slot .icon-button {
        width: 40px;
        border: 0;
        background: none;
        color: var(--color-muted);
      }
      .hour {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
        padding: 4px 0 8px 74px;
      }
      .leaves {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px 8px;
        min-height: 44px;
      }
      input {
        height: 40px;
        border: 1px solid var(--color-line);
        border-radius: var(--radius-small);
        padding: 0 8px;
        background: var(--color-surface);
        color: var(--color-text);
        /* 16px at least: iOS zooms into anything smaller. */
        font: 500 1rem var(--font-ui);
      }
      .better {
        display: grid;
        gap: 6px;
        margin: 6px 0;
        border-radius: var(--radius-small);
        padding: 10px 12px;
        background: var(--color-accent-soft);
        font-size: 0.92rem;
      }
      form {
        display: grid;
        grid-template-columns: 1fr auto auto;
        gap: 8px;
        margin-top: 8px;
      }
      form .full {
        grid-column: 1 / -1;
        width: 100%;
        min-width: 0;
      }
    `,
  ];

  #name = (id: string) => t(placeIn(this.ctx, id).name);

  #edit(plan: Plan, done: string) {
    this.setting = null;
    this.ctx.edit(plan, done);
  }

  #timer = 0;

  /** Saves the hour in a field a moment after the last change to it, and leaves the field alone. */
  #settled = (change: (plan: Plan, at: number) => Plan, done: string) => (event: Event) => {
    const field = event.target as HTMLInputElement;
    clearTimeout(this.#timer);
    this.#timer = window.setTimeout(() => {
      const at = fromField(field.value);
      if (at !== null) this.ctx.edit(change(this.ctx.trip!.plan, at), done);
    }, SETTLED);
  };

  override render() {
    const { ctx, day } = this;
    const trip = ctx.trip!;
    const schedule = scheduleOf(ctx.world, trip.query, trip.plan, day, ctx.habits);
    const { slots, arrival } = schedule;
    this.#driving = slots
      .filter((s) => s.kind === 'drive' && arrival !== null && s.end <= arrival + 0.01)
      .reduce((sum, s) => sum + s.end - s.start, 0);
    let part: PartOfDay | null = null;
    const rows: (TemplateResult | typeof nothing)[] = [];
    const to = [...slots].reverse().find((s) => s.kind === 'drive' && s.end === arrival)?.to;
    slots.forEach((slot, i) => {
      const now = partOf(slot.start);
      if (now !== part) {
        part = now;
        rows.push(html`<h4>${t(PART_TEXT[now])}</h4>`);
      }
      rows.push(this.#slot(slot, slots[i + 1]));
      if (slot.kind === 'drive') rows.push(...this.#fills(slot, slots.slice(0, i)));
      if (to && slot.kind === 'drive' && slot.end === arrival)
        rows.push(this.#arrival(to, arrival));
    });
    return html`${this.readonly || !slots.length ? nothing : this.#leaving(schedule)} ${rows}
    ${this.readonly ? nothing : this.#add()}`;
  }

  /** When the day begins, which moves everything else, and a better hour if there's one. */
  #leaving({ start, chosen }: { start: number; chosen: boolean }) {
    const { ctx, day } = this;
    const { plan, query } = ctx.trip!;
    const key = dayKey(plan, day);
    const better = chosen ? null : betterStart(ctx.world, query, plan, day, ctx.habits);
    const shown = asField(Math.round(start * 12) / 12);
    const saved = t({ es: 'Hora de salida cambiada', en: 'Leaving time changed' });
    return html`<div class="leaves">
        <label
          >${t({ es: 'Salimos a las', en: 'We leave at' })}
          <input
            type="time"
            step="300"
            .value=${shown}
            @change=${this.#settled((now, at) => setStart(now, key, at), saved)}
        /></label>
        ${
          chosen
            ? html`<button
                class="button quiet"
                @click=${() => this.#edit(setStart(plan, key, null), saved)}
              >
                ${t({ es: 'Que lo calcule la app', en: 'Let the app work it out' })}
              </button>`
            : nothing
        }
      </div>
      ${
        better
          ? html`<div class="better">
              <span
                >${t({ es: `Saliendo a las ${about(better.start)}`, en: `Leaving at ${about(better.start)}` })}
                ${
                  better.lunch && better.lunchAt !== null
                    ? t({
                        es: `almuerzan en ${this.#name(better.lunch)} a eso de las ${about(better.lunchAt)} y `,
                        en: `you have lunch in ${this.#name(better.lunch)} around ${about(better.lunchAt)} and `,
                      })
                    : ''
                }${t({
                  es: `llegan a las ${about(better.arrival)}${better.daylight ? ', con luz' : ''}.`,
                  en: `arrive at ${about(better.arrival)}${better.daylight ? ', in daylight' : ''}.`,
                })}</span
              >
              <button
                class="button"
                @click=${() => this.#edit(setStart(plan, key, better.start), saved)}
              >
                ${icon('spark', 18)}${t({ es: `Salir a las ${about(better.start)}`, en: `Leave at ${about(better.start)}` })}
              </button>
            </div>`
          : nothing
      }`;
  }

  #arrival(to: string, at: number) {
    const { ctx, day } = this;
    const sunset = sunOn(day.date, placeIn(ctx, to).pos)?.set;
    const dark = sunset !== undefined && at > sunset;
    return html`<div class="slot arrive">
      <span class="time">${about(at)}</span>${icon('flag', 18)}
      <span
        ><b>${t({ es: `Llegada a ${this.#name(to)}`, en: `Arrival in ${this.#name(to)}` })}</b>${
          dark
            ? html`<br /><span class="small late"
                  >${t({ es: `de noche: el sol se pone a las ${clock(sunset)}`, en: `after dark: the sun sets at ${clock(sunset)}` })}</span
                >`
            : nothing
        }</span
      ><span></span>
    </div>`;
  }

  /** Where to fill up on this stretch of the day's drive, and about when. */
  #fills(slot: Slot, before: readonly Slot[]): TemplateResult[] {
    const { ctx, day } = this;
    const { plan, query } = ctx.trip!;
    const stops = ctx.fuel.get(day.date)?.stops ?? [];
    if (day.leg === undefined || !stops.length) return [];
    const { km } = legsOf(ctx.world, query, plan)[day.leg]!;
    const lasts = (s: Slot) => (s.kind === 'drive' ? s.end - s.start : 0);
    const all = [...before, slot];
    const driven = before.reduce((sum, s) => sum + lasts(s), 0);
    // The whole drive's hours at the wheel, rests and all: those until one arrives.
    const total = this.#driving;
    return stops.flatMap(({ km: at, station, near, other }) => {
      const hour = (at / km) * total;
      if (hour < driven || hour >= driven + lasts(slot) || !all.length) return [];
      return [
        html`<div class="slot fuel">
          <span class="time">${about(slot.start + hour - driven)}</span
          >${icon(other ? 'warn' : 'fuel', 16)}
          <span
            >${t({ es: 'Cargar en', en: 'Fill up at' })}
            <button class="inline" @click=${() => ctx.showStation(station)}>
              ${station.brand || t({ es: 'la estación', en: 'the station' })}${
                near ? t({ es: ` de ${this.#name(near)}`, en: ` in ${this.#name(near)}` }) : ''
              }
            </button></span
          ><span></span>
        </div>`,
      ];
    });
  }

  /** Hours at the wheel until one arrives. */
  #driving = 0;

  #slot(slot: Slot, after: Slot | undefined) {
    switch (slot.kind) {
      case 'drive':
        return html`<div class="slot drive">
          <span class="time">${about(slot.start)}</span>${icon('car', 16)}
          <span
            >${
              after?.kind === 'meal' && !after.place
                ? t({
                    es: `Rumbo a ${this.#name(slot.to!)}`,
                    en: `Towards ${this.#name(slot.to!)}`,
                  })
                : t({ es: `Hasta ${this.#name(slot.to!)}`, en: `To ${this.#name(slot.to!)}` })
            }
            · ${hours(slot.end - slot.start)}</span
          ><span></span>
        </div>`;
      case 'meal':
        return html`<div class="slot">
          <span class="time">${about(slot.start)}</span
          >${icon(slot.meal === 'tea' ? 'cup' : 'food', 18)}
          <span
            >${slot.meal === 'tea' ? t({ es: 'Merienda', en: 'A break' }) : t({ es: 'Almuerzo', en: 'Lunch' })}
            ${
              slot.place
                ? t({ es: `en ${this.#name(slot.place)}`, en: `in ${this.#name(slot.place)}` })
                : t({ es: 'en la ruta', en: 'on the road' })
            }</span
          ><span></span>
        </div>`;
      case 'own':
        return this.#own(slot);
      default:
        return this.#visit(slot);
    }
  }

  #own(slot: Slot) {
    const { ctx } = this;
    const own = slot.own!;
    const words = inWords(ctx, own.text);
    return html`<div class="slot own">
      <span class="time">${clock(slot.start % 24)}</span>${icon('star', 18)}
      <span
        ><b>${written(ctx, own.text)}</b>
        <span class="small muted">· ${hours(own.hours)}</span>${this.#late(slot)}</span
      >
      ${
        this.readonly
          ? html`<span></span>`
          : html`<button
              class="icon-button"
              aria-label=${t({ es: `Sacar ${words}`, en: `Remove ${words}` })}
              @click=${() =>
                this.#edit(
                  removeOwn(ctx.trip!.plan, own),
                  t({ es: `Sacaste ${words}`, en: `Removed ${words}` }),
                )}
            >
              ${icon('close', 16)}
            </button>`
      }
    </div>`;
  }

  #late = (slot: Slot) =>
    slot.late
      ? html`<br /><span class="small late"
            >${t({ es: `Llegan ${hours(slot.late)} tarde`, en: `You’d be ${hours(slot.late)} late` })}</span
          >`
      : nothing;

  #visit(slot: Slot) {
    const { ctx } = this;
    const { plan, query } = ctx.trip!;
    const id = slot.place!;
    const place = placeIn(ctx, id);
    const name = t(place.name);
    const { activity } = visitOf(ctx.world, query, id, this.day.sleep ?? undefined);
    const mark: IconName = KIND_TEXT[kindOf(place)].icon;
    const open = this.setting === id;
    const hour = slot.fixed && !slot.late ? clock(slot.start % 24) : about(slot.start);
    const shown = asField(Math.round(slot.start * 12) / 12);
    const saved = t({ es: 'Horario cambiado', en: 'Time changed' });
    return html`<div class="slot visit" data-place=${id}>
        ${
          this.readonly
            ? html`<span class="time">${hour}</span>`
            : html`<button
                class="time ${slot.fixed ? 'set' : ''}"
                aria-expanded=${open}
                aria-label=${t({ es: `Horario de ${name}: ${hour}`, en: `Time of ${name}: ${hour}` })}
                @click=${() => (this.setting = open ? null : id)}
              >
                ${hour}
              </button>`
        }${icon(mark, 18)}
        <button class="what" @click=${() => ctx.showPlace(id)}>
          <b>${name}</b> <span class="small muted">· ${hours(slot.end - slot.start)}</span>
          ${activity ? html`<br /><span class="small">${t(activity.what)}</span>` : nothing}
          ${
            slot.lunch
              ? html`<br /><span class="small muted"
                    >${t({ es: 'Almuerzo ahí: llevá algo o comé en el lugar', en: 'Lunch there: take something or eat on the spot' })}</span
                  >`
              : nothing
          }${this.#late(slot)}
        </button>
        ${
          this.readonly
            ? html`<span></span>`
            : html`<button
                class="icon-button"
                aria-label=${t({ es: `Sacar ${name}`, en: `Remove ${name}` })}
                @click=${() =>
                  this.#edit(
                    removeVisit(plan, id),
                    t({ es: `Sacaste ${name}`, en: `Removed ${name}` }),
                  )}
              >
                ${icon('close', 16)}
              </button>`
        }
      </div>
      ${
        open
          ? html`<div class="hour">
              <label
                >${t({ es: 'Empieza a las', en: 'It begins at' })}
                <input
                  type="time"
                  step="300"
                  .value=${shown}
                  @change=${this.#settled((now, at) => setHour(now, id, at), saved)}
              /></label>
              ${
                slot.fixed
                  ? html`<button
                      class="button quiet"
                      @click=${() => this.#edit(setHour(plan, id, null), saved)}
                    >
                      ${t({ es: 'Sin hora fija', en: 'No set time' })}
                    </button>`
                  : nothing
              }
            </div>`
          : nothing
      }`;
  }

  /** Something of one's own: a dinner, a booking, a nap. */
  #add() {
    const { ctx, day } = this;
    const { plan } = ctx.trip!;
    if (!this.adding)
      return html`<button
        class="button quiet"
        style="margin-left:-10px"
        @click=${() => (this.adding = true)}
      >
        ${icon('plus', 18)}${t({ es: 'Sumar algo nuestro', en: 'Add something of ours' })}
      </button>`;
    return html`<form
      @submit=${(e: SubmitEvent) => {
        e.preventDefault();
        const data = new FormData(e.target as HTMLFormElement);
        const text = (data.get('text') as string).trim();
        const at = fromField(data.get('at') as string);
        if (!text || at === null) return;
        this.adding = false;
        this.#edit(
          addOwn(plan, { day: dayKey(plan, day), at, hours: Number(data.get('hours')) || 1, text }),
          t({ es: `Sumaste ${inWords(ctx, text)}`, en: `Added ${inWords(ctx, text)}` }),
        );
      }}
    >
      <input
        class="full"
        name="text"
        maxlength="200"
        required
        placeholder=${t({ es: 'Asado, turno en el spa, siesta…', en: 'A barbecue, a spa booking, a nap…' })}
        aria-label=${t({ es: 'Qué', en: 'What' })}
      />
      <input
        type="time"
        name="at"
        value="21:00"
        required
        aria-label=${t({ es: 'A qué hora', en: 'At what time' })}
      />
      <label class="row small"
        ><input
          type="number"
          name="hours"
          value="2"
          min="0.5"
          max="12"
          step="0.5"
          style="width:64px"
          aria-label=${t({ es: 'Cuántas horas', en: 'How many hours' })}
        />h</label
      >
      <button class="button primary">${t({ es: 'Sumar', en: 'Add' })}</button>
    </form>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'day-timeline': DayTimeline;
  }
}
