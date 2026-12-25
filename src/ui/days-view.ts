import { css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import {
  fillDays,
  fullDays,
  joinIdeas,
  outingOf,
  tripIdeas,
  whyNot,
  type NotOffered,
  type TripIdea,
} from '../core/planner/days.ts';
import { addTrip, removeVisit, setNights } from '../core/planner/edit.ts';
import { daysOf } from '../core/planner/read.ts';
import { fitOf, hoursBetween, usedIn, visitOf } from '../core/planner/world.ts';
import type { Bilingual } from '../core/places.ts';
import type { Stop } from '../core/trip.ts';
import { t } from '../i18n/i18n.ts';
import { placeIn, shared, ViajarElement } from './base.ts';
import { dayNumber, hours, list, nights, weekday } from './format.ts';
import { icon } from './icons.ts';
import { thumb, unmissable, why } from './parts.ts';
import { matches } from './search.ts';

/** Shown at first, and more each time it's asked. */
const PAGE = 6;

const NOT_OFFERED: Record<NotOffered, Bilingual> = {
  days: { es: 'Lleva varios días', en: 'Takes several days' },
  'no-road': { es: 'No conocemos un camino', en: 'We know of no road' },
  far: { es: 'Más lejos de lo que elegiste', en: 'Farther than you chose' },
  'tour-far': { es: 'La excursión sale de lejos', en: 'The tour leaves from far away' },
  long: { es: 'Demasiado para un día', en: 'Too much for a day' },
  gravel: { es: 'Mucho ripio', en: 'A lot of gravel' },
  rough: { es: 'Pide vehículo alto', en: 'Needs a high vehicle' },
  closed: { es: 'Cerrado en esa época', en: 'Closed at that time of year' },
};

interface Row {
  readonly id: string;
  readonly cost: string;
  readonly problem?: string;
  readonly used?: boolean;
  readonly blocked?: boolean;
}

/**
 * @component The days at one stop: what each is for, and what there is around to fill them. A day
 * is chosen above and places are added to it below; a day that has one offers what goes with it.
 * Searching finds any place, and says why it isn't offered.
 *
 * Properties: `stop`, which of the plan's stops; `day`, which day to start on.
 */
@customElement('days-view')
export class DaysView extends ViajarElement {
  @property({ type: Number }) stop = 0;
  @property({ type: Number }) day = 0;
  @state() private chosen = 0;
  @state() private text = '';
  @state() private shown = PAGE;

  static override styles = [
    shared,
    css`
      :host {
        padding: 0 16px 28px;
      }
      .nights {
        display: flex;
        align-items: center;
        gap: 2px;
      }
      .nights .icon-button {
        border: 0;
        background: none;
      }
      .nights b {
        min-width: 5.2em;
        text-align: center;
      }
      .day {
        display: flex;
        align-items: center;
        gap: 12px;
        min-height: 60px;
        margin-top: 8px;
        border: 1px solid var(--color-line);
        border-radius: var(--radius);
        padding: 4px 6px 4px 12px;
        background: var(--color-surface);
      }
      .day.on {
        border-color: var(--color-accent-strong);
        box-shadow: inset 0 0 0 1px var(--color-accent-strong);
      }
      .date {
        flex: none;
        width: 36px;
        color: var(--color-muted);
        font-size: 0.75rem;
        line-height: 1.15;
        text-align: center;
      }
      .date b {
        display: block;
        color: var(--color-text);
        font: 700 1.1rem var(--font-display);
      }
      .what {
        flex: 1;
        min-width: 0;
        min-height: 48px;
        border: 0;
        padding: 4px 0;
        background: none;
        text-align: left;
      }
      .day .icon-button,
      li .icon-button {
        border: 0;
        background: none;
      }
      .places {
        display: grid;
      }
      .places > span {
        display: flex;
        align-items: center;
        justify-content: space-between;
      }
      .search {
        position: relative;
        margin-top: 10px;
      }
      .search input {
        width: 100%;
        height: 46px;
        border: 1px solid var(--color-line);
        border-radius: 999px;
        padding: 0 16px 0 42px;
        background: var(--color-surface);
        color: var(--color-text);
        font: 400 1rem var(--font-ui);
      }
      .search .icon {
        position: absolute;
        top: 13px;
        left: 14px;
        color: var(--color-muted);
      }
      h2 {
        margin-top: 20px;
        font-size: 1.05rem;
      }
      li {
        display: flex;
        align-items: center;
        gap: 12px;
        border-bottom: 1px solid var(--color-line);
        padding: 8px 0;
      }
      .fill {
        margin-top: 10px;
      }
    `,
  ];

  override willUpdate(changed: Map<string, unknown>) {
    if (changed.has('day') || changed.has('stop')) this.chosen = this.day;
  }

  override render() {
    const { ctx } = this;
    const trip = ctx.trip;
    const stop = trip?.plan.stops[this.stop];
    if (!trip || !stop) return nothing;
    const { plan, query } = trip;
    const place = placeIn(ctx, stop.id);
    const count = fullDays(stop);
    const dates = daysOf(query, plan)
      .filter((d) => d.stop === this.stop && d.kind !== 'drive')
      .map((d) => d.date);
    const chosen = Math.min(this.chosen, Math.max(0, count - 1));
    const free = Array.from({ length: count }, (_, i) => i).some((i) => !stop.trips[i]?.length);
    const nightsTo = (n: number) =>
      ctx.edit(setNights(plan, this.stop, n), `${t(place.name)}: ${nights(n)}`);
    return html`
      <div class="nights">
        <span class="grow muted">${t({ es: 'Me quedo', en: 'Staying' })}</span>
        <button
          class="icon-button"
          ?disabled=${stop.nights <= 1}
          aria-label=${t({ es: 'Una noche menos', en: 'One night less' })}
          @click=${() => nightsTo(stop.nights - 1)}
        >
          ${icon('minus')}
        </button>
        <b>${nights(stop.nights)}</b>
        <button
          class="icon-button"
          aria-label=${t({ es: 'Una noche más', en: 'One night more' })}
          @click=${() => nightsTo(stop.nights + 1)}
        >
          ${icon('plus')}
        </button>
      </div>
      ${
        count
          ? dates.map((date, i) => this.#day(stop, i, date, i === chosen))
          : html`<p class="muted">
              ${t({
                es: 'Con una sola noche no queda ningún día entero para pasear. Sumá otra y elegimos qué hacer.',
                en: 'A single night leaves no whole day to look around. Add another and we’ll choose what to do.',
              })}
            </p>`
      }
      ${
        count && free
          ? html`<button
              class="button wide fill"
              @click=${() => {
                const filled = fillDays(
                  ctx.world,
                  query,
                  stop,
                  dates[0]!,
                  usedIn(plan),
                  new Set(trip.loved),
                );
                ctx.edit(
                  { ...plan, stops: plan.stops.with(this.stop, filled) },
                  t({ es: 'Días completados', en: 'Days filled' }),
                );
              }}
            >
              ${icon('spark', 18)}${t({ es: 'Llenar los días libres', en: 'Fill the free days' })}
            </button>`
          : nothing
      }
      ${count ? this.#ideas(stop, chosen, dates[chosen]!) : nothing}
    `;
  }

  #day(stop: Stop, index: number, date: string, on: boolean) {
    const { ctx } = this;
    const { plan, query } = ctx.trip!;
    const ids = stop.trips[index] ?? [];
    const outing = ids.length ? outingOf(ctx.world, query, stop.id, ids) : null;
    const choose = () => {
      this.chosen = index;
      this.text = '';
      this.shown = PAGE;
    };
    return html`<div class="day ${on ? 'on' : ''}">
      <span class="date">${weekday(date)}<b>${dayNumber(date)}</b></span>
      ${
        ids.length
          ? html`<div class="grow places">
              ${ids.map((id) => {
                const name = t(placeIn(ctx, id).name);
                return html`<span
                  ><button class="what" aria-pressed=${on} @click=${choose}><b>${name}</b></button
                  ><button
                    class="icon-button"
                    aria-label=${t({ es: `Sacar ${name}`, en: `Remove ${name}` })}
                    @click=${() =>
                      ctx.edit(
                        removeVisit(plan, id),
                        t({ es: `Sacaste ${name}`, en: `Removed ${name}` }),
                      )}
                  >
                    ${icon('close', 18)}
                  </button></span
                >`;
              })}
              ${
                outing
                  ? html`<span class="small muted" style="padding-bottom:6px"
                      >${t({
                        es: `Unas ${hours(outing.totalHours)} en total, ${hours(outing.driveHours)} al volante`,
                        en: `About ${hours(outing.totalHours)} in all, ${hours(outing.driveHours)} at the wheel`,
                      })}</span
                    >`
                  : nothing
              }
            </div>`
          : html`<button class="what muted" aria-pressed=${on} @click=${choose}>
              ${
                on
                  ? t({ es: 'Libre: elegí abajo qué hacer', en: 'Free: choose below what to do' })
                  : t({ es: 'Día libre', en: 'Free day' })
              }
            </button>`
      }
    </div>`;
  }

  // ---- What there is around

  #ideas(stop: Stop, index: number, date: string) {
    const { ctx } = this;
    const day = stop.trips[index] ?? [];
    const rows = this.text.trim() ? this.#found(stop) : this.#offered(stop, day, date);
    const names = list(day.map((id) => t(placeIn(ctx, id).name)));
    return html`
      <h2>
        ${
          day.length && !this.text.trim()
            ? t({ es: `Para sumar al día de ${names}`, en: `To add to the day in ${names}` })
            : t({
                es: `Para el ${weekday(date)} ${dayNumber(date)}`,
                en: `For ${weekday(date)} ${dayNumber(date)}`,
              })
        }
      </h2>
      <div class="search">
        ${icon('search')}
        <input
          type="search"
          placeholder=${t({ es: 'Buscar cualquier lugar', en: 'Search for any place' })}
          aria-label=${t({ es: 'Buscar cualquier lugar', en: 'Search for any place' })}
          .value=${this.text}
          @input=${(e: Event) => {
            this.text = (e.target as HTMLInputElement).value;
            this.shown = PAGE;
          }}
        />
      </div>
      ${
        rows.length
          ? html`<ul>
              ${rows.slice(0, this.shown).map((row) => this.#row(row, index))}
            </ul>`
          : html`<p class="muted" style="padding:14px 0">
              ${
                this.text.trim()
                  ? t({ es: 'No tenemos ese lugar.', en: 'We don’t have that place.' })
                  : day.length
                    ? t({
                        es: 'Nada más entra cómodo en este día. Buscá un lugar si querés sumarlo igual.',
                        en: 'Nothing else fits well in this day. Search for a place to add it anyway.',
                      })
                    : t({
                        es: `No hay más lugares a ${hours(ctx.query.tripHours)} o menos. Buscá uno, o cambiá esa distancia en el pedido.`,
                        en: `No more places within ${hours(ctx.query.tripHours)}. Search for one, or change that distance in the request.`,
                      })
              }
            </p>`
      }
      ${
        rows.length > this.shown
          ? html`<button class="button wide fill" @click=${() => (this.shown += PAGE * 2)}>
              ${t({ es: `Ver más (${rows.length - this.shown})`, en: `Show more (${rows.length - this.shown})` })}
            </button>`
          : nothing
      }
    `;
  }

  /** What fits: whole days out for a free day, or what goes with what the day has. */
  #offered(stop: Stop, day: readonly string[], date: string): Row[] {
    const { ctx } = this;
    const { plan, query } = ctx.trip!;
    const used = usedIn(plan);
    const shut = (id: string) => {
      const { openDays } = placeIn(ctx, id);
      const on = new Date(`${date}T00:00:00Z`).getUTCDay();
      return openDays && !openDays.includes(on)
        ? { problem: t({ es: 'No abre ese día', en: 'Closed that day' }) }
        : {};
    };
    if (day.length)
      return joinIdeas(ctx.world, query, stop.id, day, used).map((i) => ({
        id: i.id,
        cost:
          i.extraHours < 0.1
            ? t({ es: 'queda de paso', en: 'it’s on the way' })
            : t({
                es: `${hours(i.extraHours)} más de manejo`,
                en: `${hours(i.extraHours)} more driving`,
              }),
        ...shut(i.id),
      }));
    return tripIdeas(ctx.world, query, stop.id, used).map((i) => ({
      id: i.id,
      cost: this.#cost(stop.id, i),
      ...shut(i.id),
    }));
  }

  /** How long it takes to get there and to do it. */
  #cost(base: string, { id, driveHours }: TripIdea): string {
    const { ctx } = this;
    const there = visitOf(ctx.world, ctx.trip!.query, id, base).hours;
    if (driveHours < 0.05)
      return t({ es: `${hours(there)}, sale de acá`, en: `${hours(there)}, from here` });
    return t({
      es: `${hours(driveHours / 2)} de ida, ${hours(there)} ahí`,
      en: `${hours(driveHours / 2)} each way, ${hours(there)} there`,
    });
  }

  /** Any place by name, closest first, with why it isn't offered. */
  #found(stop: Stop): Row[] {
    const { ctx } = this;
    const { plan, query } = ctx.trip!;
    const used = usedIn(plan);
    return [...ctx.world.places.values()]
      .filter(
        (p) =>
          p.id !== stop.id && p.role !== 'stopover' && matches(this.text, p.name.es, p.name.en),
      )
      .map((p) => ({ p, far: hoursBetween(ctx.world, query, stop.id, p.id) }))
      .sort((x, y) => x.far - y.far)
      .map(({ p, far }) => {
        const reason = whyNot(ctx.world, query, stop.id, p.id);
        return {
          id: p.id,
          cost: Number.isFinite(far)
            ? t({ es: `${hours(far)} de ida`, en: `${hours(far)} each way` })
            : '',
          used: used.has(p.id),
          blocked: reason === 'no-road',
          ...(reason && { problem: t(NOT_OFFERED[reason]) }),
        };
      });
  }

  #row({ id, cost, problem, used, blocked }: Row, index: number) {
    const { ctx } = this;
    const { plan, query } = ctx.trip!;
    const name = t(placeIn(ctx, id).name);
    return html`<li data-place=${id}>
      ${thumb(ctx, id)}
      <button class="what" @click=${() => ctx.showPlace(id)}>
        <b>${name}</b> ${placeIn(ctx, id).worth === 3 ? unmissable() : nothing}<br />
        <span class="small muted"
          >${[cost, why(fitOf(placeIn(ctx, id), query))].filter(Boolean).join(' · ')}</span
        >
        ${problem ? html`<br /><span class="badge warn">${problem}</span>` : nothing}
      </button>
      ${
        used
          ? html`<span class="badge">${t({ es: 'En tu viaje', en: 'In your trip' })}</span>`
          : html`<button
              class="icon-button"
              ?disabled=${blocked}
              aria-label=${t({ es: `Sumar ${name}`, en: `Add ${name}` })}
              @click=${() => {
                ctx.edit(
                  addTrip(ctx.world, query, plan, this.stop, id, index),
                  t({ es: `Sumaste ${name}`, en: `Added ${name}` }),
                );
                this.text = '';
                this.shown = PAGE;
              }}
            >
              ${icon('plus')}
            </button>`
      }
    </li>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'days-view': DaysView;
  }
}
