import { css, html, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { arrangeDays, nearestStop, pending } from '../core/planner/arrange.ts';
import { tripIdeas, type TripIdea } from '../core/planner/days.ts';
import { daysOf } from '../core/planner/read.ts';
import { visitOf } from '../core/planner/world.ts';
import { kindOf, type Kind } from '../core/places.ts';
import type { Trip } from '../core/trip.ts';
import { t } from '../i18n/i18n.ts';
import { placeIn, shared, ViajarElement } from './base.ts';
import { count, dayNumber, hours, list, nights, weekday } from './format.ts';
import { icon } from './icons.ts';
import { thumb, unmissable } from './parts.ts';
import './places-view.ts';
import { KIND_TEXT } from './texts.ts';

/** How many things to do each stop shows at first. */
const PAGE = 6;

/**
 * @component What there is to do on the trip, stop by stop, to say yes or maybe to; then the days
 * arrange themselves. Any other place of the country is one tap away.
 *
 * Fires `places-shown` (detail: ids, or `null`) for the map to follow.
 */
@customElement('wishes-view')
export class WishesView extends ViajarElement {
  @state() private all = false;
  @state() private kind: Kind | null = null;
  /** How many each stop shows, by its place in the plan. */
  @state() private shown: Readonly<Record<number, number>> = {};
  #told = '';

  static override styles = [
    shared,
    css`
      :host {
        padding: 4px 16px 32px;
      }
      h2 {
        margin-bottom: 4px;
      }
      h3 {
        margin: 22px 0 4px;
      }
      h3 span {
        margin-left: 4px;
      }
      .scroll {
        display: flex;
        gap: 8px;
        margin: 12px -16px 0;
        padding: 0 16px 2px;
        overflow-x: auto;
        scrollbar-width: none;
      }
      .arrange {
        margin-top: 14px;
      }
      .left {
        margin-top: 12px;
        border-radius: var(--radius-small);
        padding: 10px 12px;
        background: var(--color-warn-soft);
        font-size: 0.92rem;
      }
      li {
        display: grid;
        grid-template-columns: 56px 1fr auto;
        align-items: center;
        gap: 12px;
        border-bottom: 1px solid var(--color-line);
        padding: 10px 0;
      }
      .thumb {
        width: 56px;
        height: 56px;
      }
      .what {
        min-width: 0;
        border: 0;
        padding: 0;
        background: none;
        line-height: 1.35;
        text-align: left;
      }
      .marks {
        display: grid;
        gap: 6px;
      }
      .marks button {
        min-width: 74px;
        min-height: 38px;
        justify-content: center;
        padding: 0 10px;
        font-size: 0.85rem;
      }
      .marks [aria-pressed='true'].yes {
        border-color: transparent;
        background: var(--color-sun);
        color: var(--color-on-sun);
      }
    `,
  ];

  #tell(ids: readonly string[]) {
    if (this.#told === ids.join()) return;
    this.#told = ids.join();
    queueMicrotask(() =>
      this.dispatchEvent(new CustomEvent<readonly string[]>('places-shown', { detail: ids })),
    );
  }

  override render() {
    const { ctx } = this;
    const trip = ctx.trip!;
    if (this.all || !trip.plan.stops.length)
      return html`${
          trip.plan.stops.length
            ? html`<button class="button quiet" @click=${() => (this.all = false)}>
                ${icon('back', 18)}${t({ es: 'Lo que hay en el viaje', en: 'What’s on the trip' })}
              </button>`
            : nothing
        }
        <places-view
          style="padding:0"
          .ctx=${ctx}
          @places-shown=${(e: CustomEvent<string[]>) => {
            e.stopPropagation();
            this.#tell(e.detail);
          }}
        ></places-view>`;
    const { query, plan, loved, maybe } = trip;
    const wishes = { yes: loved, maybe };
    // Each under the stop it's nearest to, once.
    const staying = new Set(plan.stops.map((s) => s.id));
    const stops = plan.stops.flatMap((stop, index) => {
      if (stop.overnight) return [];
      const ideas = tripIdeas(ctx.world, query, stop.id, staying).filter(
        (i) => nearestStop(ctx.world, query, plan, i.id) === index,
      );
      return [{ stop, index, ideas }];
    });
    const kinds = [
      ...new Set(stops.flatMap((s) => s.ideas.map((i) => kindOf(placeIn(ctx, i.id))))),
    ];
    const lists = stops.map((s) => ({
      ...s,
      ideas: s.ideas.filter((i) => !this.kind || kindOf(placeIn(ctx, i.id)) === this.kind),
    }));
    this.#tell(lists.flatMap((s) => s.ideas.map((i) => i.id)));
    const here = new Set(stops.flatMap((s) => s.ideas.map((i) => i.id)));
    const wanted = [...loved, ...maybe].filter((id) => here.has(id));
    const left = pending(plan, wishes).filter((id) => here.has(id));
    return html`<h2>${t({ es: '¿Qué les gustaría hacer?', en: 'What would you like to do?' })}</h2>
      <p class="muted small">
        ${t({
          es: 'Marcá lo que sí y lo que quizá. Con eso la app arma los días: lo que queda cerca va junto, y después de un día fuerte viene uno tranquilo.',
          en: 'Say yes or maybe. The app arranges the days with it: what’s close goes together, and after a big day comes an easy one.',
        })}
      </p>
      ${
        wanted.length
          ? html`<button
              class="button primary wide arrange"
              @click=${() =>
                ctx.edit(
                  arrangeDays(ctx.world, query, plan, wishes),
                  t({ es: 'Días armados', en: 'Days arranged' }),
                )}
            >
              ${icon('spark')}${t({
                es: `Armar los días con ${wanted.length === 1 ? 'eso' : `esos ${wanted.length}`}`,
                en: `Arrange the days with ${wanted.length === 1 ? 'it' : `those ${wanted.length}`}`,
              })}
            </button>`
          : nothing
      }
      ${
        left.length
          ? html`<p class="left">
              <b>${t({ es: 'Todavía sin día:', en: 'With no day yet:' })}</b>
              ${list(left.map((id) => t(placeIn(ctx, id).name)))}.
              ${t({
                es: 'Si al armar los días no entran, sumá una noche o sacá algo.',
                en: 'If they don’t fit when the days are arranged, add a night or drop something.',
              })}
            </p>`
          : nothing
      }
      <div class="scroll">
        ${kinds.map((kind) => {
          const { icon: name, ...text } = KIND_TEXT[kind];
          return html`<button
            class="chip"
            aria-pressed=${this.kind === kind}
            @click=${() => (this.kind = this.kind === kind ? null : kind)}
          >
            ${icon(name, 17)}${t(text)}
          </button>`;
        })}
      </div>
      ${lists.map(({ stop, index, ideas }) => {
        const many = this.shown[index] ?? PAGE;
        return html`<h3>
            ${t({ es: `Desde ${t(placeIn(ctx, stop.id).name)}`, en: `From ${t(placeIn(ctx, stop.id).name)}` })}
            <span class="small muted">· ${nights(stop.nights)}</span>
          </h3>
          ${
            ideas.length
              ? html`<ul>
                  ${ideas.slice(0, many).map((i) => this.#idea(trip, stop.id, i))}
                </ul>`
              : html`<p class="small muted">
                  ${
                    this.kind
                      ? t({ es: 'Nada de eso por acá.', en: 'None of that around here.' })
                      : t({
                          es: 'Todavía no tenemos cosas para hacer cerca.',
                          en: 'We don’t have things to do nearby yet.',
                        })
                  }
                </p>`
          }
          ${
            ideas.length > many
              ? html`<button
                  class="button quiet"
                  @click=${() => (this.shown = { ...this.shown, [index]: many + PAGE * 2 })}
                >
                  ${t({ es: `Ver más (${ideas.length - many})`, en: `Show more (${ideas.length - many})` })}
                </button>`
              : nothing
          }`;
      })}
      <button class="button wide" style="margin-top:24px" @click=${() => (this.all = true)}>
        ${icon('search', 18)}${t({ es: 'Buscar en todos los lugares', en: 'Search all places' })}
      </button>`;
  }

  #idea(trip: Trip, base: string, { id, driveHours }: TripIdea) {
    const { ctx } = this;
    const place = placeIn(ctx, id);
    const name = t(place.name);
    const visit = visitOf(ctx.world, trip.query, id, base);
    const day = daysOf(trip.query, trip.plan).find((d) => d.trip?.includes(id));
    const wish = trip.loved.includes(id) ? 'yes' : trip.maybe.includes(id) ? 'maybe' : null;
    const mark = (value: 'yes' | 'maybe', text: string) =>
      html`<button
        class="chip ${value}"
        aria-pressed=${wish === value}
        aria-label="${name}: ${text}"
        @click=${() =>
          ctx.dispatch({ type: 'set-wish', place: id, wish: wish === value ? null : value })}
      >
        ${text}
      </button>`;
    return html`<li data-place=${id}>
      ${thumb(ctx, id)}
      <button class="what" @click=${() => ctx.showPlace(id)}>
        <b>${name}</b> ${place.worth === 3 ? unmissable() : nothing}<br />
        ${visit.activity ? html`<span class="small">${t(visit.activity.what)}</span><br />` : nothing}
        <span class="small muted"
          >${hours(visit.hours)}${
            driveHours < 0.05
              ? t({ es: ', sale de ahí', en: ', from there' })
              : t({ es: `, a ${hours(driveHours / 2)}`, en: `, ${hours(driveHours / 2)} away` })
          }${visit.effort === 3 ? t({ es: ' · exigente', en: ' · hard' }) : ''}</span
        >
        ${day ? html`<span class="badge">${weekday(day.date)} ${dayNumber(day.date)}</span>` : nothing}
      </button>
      <span class="marks"
        >${mark('yes', t({ es: 'Sí', en: 'Yes' }))}${mark('maybe', t({ es: 'Quizá', en: 'Maybe' }))}</span
      >
    </li>`;
  }
}

/** "3 cosas para hacer sin día" */
export const pendingText = (n: number): string =>
  count(
    n,
    { es: 'cosa que querían hacer sin día', en: 'thing you wanted to do has no day' },
    { es: 'cosas que querían hacer sin día', en: 'things you wanted to do have no day' },
  );

declare global {
  interface HTMLElementTagNameMap {
    'wishes-view': WishesView;
  }
}
