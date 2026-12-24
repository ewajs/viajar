import { css, html, nothing, type TemplateResult } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { addDays } from '../core/dates.ts';
import {
  addVia,
  fixPlan,
  removeStop,
  removeVisit,
  setNights,
  swapStop,
} from '../core/planner/edit.ts';
import {
  daysOf,
  issuesOf,
  legsOf,
  totalsOf,
  type Day,
  type Issue,
  type Leg,
} from '../core/planner/read.ts';
import { placesOf } from '../core/notebook.ts';
import { roadDay, type RoadDay } from '../core/planner/road-day.ts';
import { outingOf } from '../core/planner/days.ts';
import { bestPosition, stopIdeas, swapIdeas, wayIdeas } from '../core/planner/suggest.ts';
import { fitOf, sleepable, tripMonth, type Fit } from '../core/planner/world.ts';
import { isDarkNight } from '../core/sky.ts';
import type { Plan, Stop, Trip } from '../core/trip.ts';
import { t } from '../i18n/i18n.ts';
import { placeIn, shared, ViajarElement } from './base.ts';
import {
  clock,
  count,
  day,
  dayNumber,
  hours,
  km,
  list,
  monthName,
  nights,
  number,
  range,
  weekday,
} from './format.ts';
import { icon, type IconName } from './icons.ts';
import { contactLink } from './note-form.ts';
import { thumb, why } from './parts.ts';
import { matches } from './search.ts';
import { googleMapsLeg, wazeTo } from './navigation.ts';
import './reorder-list.ts';

interface Idea {
  readonly id: string;
  readonly fit: Fit;
  /** What it costs: "1 h 20 más". */
  readonly cost: string;
}

/**
 * @component The trip as one line from home to home: drives, stops, and each stop's days with
 * their day trips. Everything can be changed in place, and every suggestion says why.
 *
 * Fires `google-maps` to open the route there, and `calendar` to save the days as a file.
 */
@customElement('itinerary-view')
export class ItineraryView extends ViajarElement {
  /** Which list of ideas is open: `trip-2`, `way-0`, `swap-1`, `stop`. One at a time. */
  @state() private ideas: string | null = null;
  /** The drive or stop that's unfolded: `leg-0`, `stop-2`. One at a time keeps it short. */
  @state() private open: string | null = null;
  @state() private stopText = '';
  @state() private reordering = false;

  static override styles = [
    shared,
    css`
      :host {
        padding: 12px 16px 32px;
      }
      .stats {
        display: grid;
        grid-template-columns: repeat(4, auto);
        justify-content: space-between;
        gap: 8px;
        padding: 2px 2px 10px;
      }
      .stats b {
        display: block;
        color: var(--color-text);
        font: 700 1.15rem/1.2 var(--font-display);
      }
      .stats span {
        color: var(--color-muted);
        font-size: 0.78rem;
      }
      .status {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 0 2px;
        color: var(--color-good);
        font-size: 0.92rem;
        font-weight: 600;
      }
      .issues {
        border-radius: var(--radius);
        padding: 12px 14px;
        background: var(--color-warn-soft);
      }
      .issues.bad {
        background: var(--color-danger-soft);
      }
      .issues li {
        display: flex;
        gap: 10px;
        padding: 5px 0;
        font-size: 0.92rem;
      }
      .issues .icon {
        margin-top: 2px;
        color: var(--color-warn);
      }
      .issues.bad li[data-level='bad'] .icon {
        color: var(--color-danger);
      }
      .issues .button {
        margin-top: 8px;
      }
      .note {
        display: flex;
        gap: 10px;
        margin-top: 10px;
        padding: 0 4px;
        color: var(--color-muted);
        font-size: 0.88rem;
      }
      .line {
        position: relative;
        margin-top: 18px;
      }
      /* The road: one line behind every step. */
      .line::before {
        content: '';
        position: absolute;
        top: 22px;
        bottom: 22px;
        left: 20px;
        width: 4px;
        border-radius: 2px;
        background: var(--color-route);
        opacity: 0.35;
      }
      .step {
        position: relative;
        display: grid;
        grid-template-columns: 44px 1fr;
        gap: 10px;
      }
      .mark {
        z-index: 1;
        display: grid;
        place-content: center;
        justify-self: center;
        width: 32px;
        height: 32px;
        margin-top: 6px;
        border-radius: 50%;
        font: 700 1rem var(--font-display);
      }
      .mark.stop {
        background: var(--color-sun);
        color: var(--color-on-sun);
      }
      .mark.home {
        background: var(--color-route);
        color: var(--color-surface);
      }
      .mark.small {
        width: 28px;
        height: 28px;
        margin-top: 8px;
        border: 2px solid var(--color-route);
        background: var(--color-surface);
        color: var(--color-route);
      }
      .end {
        align-self: center;
        padding: 10px 0;
      }
      .leg {
        padding: 2px 0;
      }
      .leg .facts {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px 10px;
        width: 100%;
        min-height: 44px;
        border: 0;
        padding: 0 10px 0 0;
        background: none;
        text-align: left;
        color: var(--color-muted);
        font-size: 0.92rem;
      }
      .leg .facts b {
        color: var(--color-text);
      }
      .leg.over .facts b {
        color: var(--color-danger);
      }
      .leg .mark {
        margin-top: 10px;
        background: var(--color-bg);
        color: var(--color-muted);
        width: 24px;
        height: 24px;
      }
      .text-button {
        white-space: nowrap;
        min-height: 44px;
        border: 0;
        padding: 0;
        background: none;
        color: var(--color-accent-strong);
        font-size: 0.9rem;
        font-weight: 600;
        text-align: left;
      }
      .stop-card {
        overflow: hidden;
      }
      .summary {
        display: block;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .turn {
        display: grid;
        margin-left: auto;
        color: var(--color-muted);
        transition: transform var(--dur) var(--ease);
      }
      [aria-expanded='true'] > .turn {
        transform: rotate(180deg);
      }
      /* Opens by growing from nothing, so what's below slides instead of jumping. */
      .fold {
        display: grid;
        grid-template-rows: 1fr;
        transition:
          grid-template-rows calc(var(--dur) * 1.3) var(--ease),
          opacity var(--dur) var(--ease);
      }
      @starting-style {
        .fold {
          grid-template-rows: 0fr;
          opacity: 0;
        }
      }
      .fold > div {
        min-height: 0;
        overflow: hidden;
      }
      .noted {
        display: flex;
        gap: 10px;
        border-top: 1px solid var(--color-line);
        padding: 10px 14px;
        font-size: 0.92rem;
      }
      .noted .icon {
        margin-top: 2px;
        color: var(--color-accent-strong);
      }
      .noted .text {
        white-space: pre-line;
      }
      .noted a {
        overflow-wrap: anywhere;
      }
      note-form {
        padding: 14px;
        border-top: 1px solid var(--color-line);
      }
      .link {
        color: var(--color-accent-strong);
        font-weight: 600;
      }
      .booked {
        color: var(--color-good);
      }
      .acts {
        display: grid;
        grid-auto-columns: 1fr;
        grid-auto-flow: column;
        border-top: 1px solid var(--color-line);
      }
      .acts .text-button {
        flex-direction: column;
        justify-content: center;
        gap: 3px;
        min-height: 54px;
        font-size: 0.78rem;
      }
      .title {
        display: flex;
        align-items: center;
        gap: 12px;
        width: 100%;
        border: 0;
        padding: 10px;
        background: none;
        text-align: left;
      }
      .title h3 {
        overflow-wrap: anywhere;
      }
      .nights {
        display: flex;
        align-items: center;
        gap: 2px;
        padding: 0 6px 0 14px;
        border-top: 1px solid var(--color-line);
      }
      .nights .icon-button {
        border: 0;
        background: none;
      }
      .nights b {
        min-width: 5.2em;
        text-align: center;
      }
      .days li {
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 48px;
        padding: 0 6px 0 14px;
        border-top: 1px solid var(--color-line);
      }
      .date {
        width: 34px;
        color: var(--color-muted);
        font-size: 0.75rem;
        line-height: 1.15;
        text-align: center;
      }
      .date b {
        display: block;
        color: var(--color-text);
        font: 700 1.05rem var(--font-display);
      }
      .visit {
        flex: 1;
        min-width: 0;
        min-height: 44px;
        border: 0;
        padding: 4px 0;
        background: none;
        text-align: left;
      }
      .visit b {
        font-weight: 600;
      }
      .days .icon-button,
      .via .icon-button {
        border: 0;
        background: none;
        color: var(--color-muted);
      }
      .via {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .overnight {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 4px 0;
      }
      .ideas {
        margin: 4px 0 10px;
        border: 1px solid var(--color-line);
        border-radius: var(--radius);
        padding: 4px 6px 4px 10px;
        background: var(--color-raised);
        animation: open var(--dur) var(--ease);
      }
      .stop-card .ideas {
        margin: 0 10px 10px;
      }
      @keyframes open {
        from {
          opacity: 0;
          transform: translateY(-6px);
        }
      }
      .ideas li {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 6px 0;
      }
      .ideas li + li {
        border-top: 1px solid var(--color-line);
      }
      .ideas .thumb {
        width: 48px;
        height: 48px;
      }
      .ideas p {
        padding: 10px 4px;
      }
      .road li {
        align-items: flex-start;
        font-size: 0.92rem;
      }
      .road .go .button {
        flex: 1;
      }
      .road .icon {
        margin-top: 2px;
        color: var(--color-accent-strong);
      }
      .today {
        margin-bottom: 16px;
        border-color: var(--color-sun);
        padding: 14px;
      }
      .today .ideas {
        margin-bottom: 0;
      }
      .empty {
        padding: 8px 0;
      }
      .empty h2 {
        margin-bottom: 4px;
      }
      .search {
        position: relative;
        margin: 10px 0;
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
      .tools {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 18px;
      }
    `,
  ];

  override render() {
    const { ctx } = this;
    const trip = ctx.trip!;
    const { plan, query } = trip;
    if (!plan.stops.length) return this.#empty(trip);
    const legs = legsOf(ctx.world, query, plan);
    const days = daysOf(query, plan);
    const origin = t(placeIn(ctx, query.origin).name);
    let position = 0;
    return html`
      ${this.#today(trip, legs, days)} ${this.#stats(trip)} ${this.#issues(trip)}
      ${
        this.reordering
          ? this.#reorder(trip)
          : html`<ol class="line">
                <li class="step">
                  <span class="mark home">${icon('home', 18)}</span>
                  <p class="end">
                    <b>${origin}</b> <span class="muted">· ${day(query.start)}</span>
                  </p>
                </li>
                ${plan.stops.map((stop, i) => [
                  this.#leg(trip, legs[i]!, i),
                  stop.overnight
                    ? this.#overnight(trip, stop, i)
                    : this.#stop(trip, stop, i, ++position, days),
                ])}
                ${this.#leg(trip, legs.at(-1)!, plan.stops.length)}
                <li class="step">
                  <span class="mark home">${icon('home', 18)}</span>
                  <p class="end">
                    <b>${origin}</b> <span class="muted">· ${day(days.at(-1)!.date)}</span>
                  </p>
                </li>
              </ol>
              ${this.#addStop(trip)}
              <div class="tools">
                ${
                  position > 1
                    ? html`<button class="button" @click=${() => (this.reordering = true)}>
                        ${icon('grip')}${t({ es: 'Cambiar el orden', en: 'Change the order' })}
                      </button>`
                    : nothing
                }
                <button class="button" @click=${() => this.dispatchEvent(new Event('google-maps'))}>
                  ${icon('out')}${t({ es: 'Abrir en Google Maps', en: 'Open in Google Maps' })}
                </button>
                <button class="button" @click=${() => this.dispatchEvent(new Event('calendar'))}>
                  ${icon('calendar')}${t({ es: 'Pasar al calendario', en: 'Add to calendar' })}
                </button>
              </div>`
      }
    `;
  }

  /** Built by hand: where to begin, and what comes after. */
  #empty(trip: Trip) {
    return html`<div class="empty">
      <h2>
        ${t({ es: '¿Dónde te querés quedar primero?', en: 'Where do you want to stay first?' })}
      </h2>
      <p class="muted">
        ${t({
          es: 'Elegí un lugar y después vemos qué hacer cada día desde ahí. El orden y las noches de paso los acomodamos nosotros.',
          en: 'Choose a place, then we’ll see what to do each day from there. We take care of the order and the nights on the way.',
        })}
      </p>
      ${this.#stopIdeas(trip)}
      <div class="tools">
        <button class="button" @click=${() => this.ctx.go({ name: 'trip', tab: 'places' })}>
          ${icon('map', 18)}${t({ es: 'Elegir en el mapa', en: 'Choose on the map' })}
        </button>
        <button class="button" @click=${() => this.ctx.propose(trip.query, true)}>
          ${icon('spark', 18)}${t({ es: 'Ver propuestas', en: 'See plans' })}
        </button>
      </div>
    </div>`;
  }

  #stats({ query, plan }: Trip) {
    const totals = totalsOf(this.ctx.world, query, plan);
    return html`<div class="stats">
      <span><b>${totals.nights}</b>${t({ es: 'noches', en: 'nights' })}</span>
      <span><b>${hours(totals.hours)}</b>${t({ es: 'entre paradas', en: 'between stops' })}</span>
      <span
        ><b>${hours(totals.tripHours)}</b>${t({ es: 'en excursiones', en: 'on day trips' })}</span
      >
      <span><b>${km(totals.km + totals.tripKm)}</b>${t({ es: 'en total', en: 'in all' })}</span>
    </div>`;
  }

  // ---- What's wrong

  #issues(trip: Trip) {
    const { ctx } = this;
    const all = issuesOf(ctx.world, trip.query, trip.plan);
    const toFix = all.filter((i) => i.level !== 'info');
    const booked = (id: string) => trip.notes[id]?.booked === true;
    const stays = placesOf(trip.plan).stays;
    const done = stays.filter(booked).length;
    const fixed = fixPlan(ctx.world, trip.query, trip.plan);
    const left = toFix.length
      ? issuesOf(ctx.world, trip.query, fixed).filter((i) => i.level !== 'info').length
      : 0;
    return html`
      ${
        toFix.length
          ? html`<div class="issues ${toFix.some((i) => i.level === 'bad') ? 'bad' : ''}">
              <ul>
                ${toFix.map(
                  (i) =>
                    html`<li data-level=${i.level}>
                      ${icon('warn', 18)}<span>${this.#issue(i)}</span>
                    </li>`,
                )}
              </ul>
              ${
                left < toFix.length
                  ? html`<button
                      class="button"
                      @click=${() => ctx.edit(fixed, t({ es: 'Viaje acomodado', en: 'Trip fixed' }))}
                    >
                      ${icon('spark')}${t({ es: 'Acomodar el viaje', en: 'Fix the trip' })}
                    </button>`
                  : nothing
              }
            </div>`
          : html`<p class="status">
              ${icon('good')}${t({
                es: `Ningún día pasa de ${hours(trip.query.maxHours)} al volante`,
                en: `No day goes over ${hours(trip.query.maxHours)} at the wheel`,
              })}
            </p>`
      }
      ${all
        .filter((i) => i.kind === 'book-ahead')
        .map((i) => ({ ...i, places: i.places.filter((id) => !booked(id)) }))
        .filter((i) => i.places.length)
        .map((i) => html`<p class="note">${icon('info', 18)}<span>${this.#issue(i)}</span></p>`)}
      <p class="note">
        ${icon(done === stays.length ? 'good' : 'bed', 18)}<span
          >${t({
            es: `Alojamiento: ${done} de ${stays.length} reservados`,
            en: `Places to stay: ${done} of ${stays.length} booked`,
          })}</span
        >
      </p>
    `;
  }

  #issue(issue: Issue): string {
    const { ctx } = this;
    const { query } = ctx.trip!;
    const name = (id: string) => t(placeIn(ctx, id).name);
    const way = (leg: Leg) => `${name(leg.from)} → ${name(leg.to)}`;
    switch (issue.kind) {
      case 'too-long':
        return t({
          es: `${way(issue.leg)} son ${hours(issue.leg.hours)} y ${km(issue.leg.km)}: pasa tu límite.`,
          en: `${way(issue.leg)} is ${hours(issue.leg.hours)} and ${km(issue.leg.km)}: over your limit.`,
        });
      case 'gravel':
        return t({
          es: `${way(issue.leg)} tiene ${km(issue.leg.unpavedKm)} de ripio y no hay un desvío razonable.`,
          en: `${way(issue.leg)} has ${km(issue.leg.unpavedKm)} of gravel and no reasonable way round.`,
        });
      case 'no-road':
        return t({
          es: `No encontramos camino de ${name(issue.leg.from)} a ${name(issue.leg.to)}.`,
          en: `We found no road from ${name(issue.leg.from)} to ${name(issue.leg.to)}.`,
        });
      case 'long-day':
        return t({
          es: `${way(issue.leg)}: con las visitas en el camino queda un día muy largo.`,
          en: `${way(issue.leg)}: with the visits on the way it’s a very long day.`,
        });
      case 'nights-over':
        return t({
          es: `Hay ${nights(issue.nights)} más que las que dan tus fechas.`,
          en: `There are ${nights(issue.nights)} more than your dates allow.`,
        });
      case 'nights-under':
        return t({
          es: `Te queda${issue.nights === 1 ? '' : 'n'} ${nights(issue.nights)} sin usar.`,
          en: `You have ${nights(issue.nights)} left to use.`,
        });
      case 'too-many-trips':
        return t({
          es: `En ${name(ctx.trip!.plan.stops[issue.stop]!.id)} hay más excursiones que días.`,
          en: `${name(ctx.trip!.plan.stops[issue.stop]!.id)} has more day trips than days.`,
        });
      case 'closed-day':
        return t({
          es: `${name(issue.place)} no abre el ${day(issue.date)}.`,
          en: `${name(issue.place)} isn’t open on ${day(issue.date)}.`,
        });
      case 'long-trip':
        return t({
          es: `El ${day(issue.date)} es un día muy largo: unas ${hours(issue.hours)}.`,
          en: `${day(issue.date)} is a very long day: about ${hours(issue.hours)}.`,
        });
      case 'closed-month':
        return t({
          es: `${name(issue.place)} no se puede visitar en ${monthName(tripMonth(query))}.`,
          en: `${name(issue.place)} can’t be visited in ${monthName(tripMonth(query))}.`,
        });
      case 'trip-gravel':
        return t({
          es: `Para llegar a ${name(issue.place)} hay ${km(issue.km)} de ripio.`,
          en: `Getting to ${name(issue.place)} takes ${km(issue.km)} of gravel.`,
        });
      case 'book-ahead':
        return t({
          es: `Reservá con tiempo en ${list(issue.places.map(name))}: en ${monthName(tripMonth(query))} se llena.`,
          en: `Book early in ${list(issue.places.map(name))}: it fills up in ${monthName(tripMonth(query))}.`,
        });
    }
  }

  // ---- The line

  #unfold(key: string) {
    this.open = this.open === key ? null : key;
    this.ideas = null;
  }

  #leg(trip: Trip, leg: Leg, index: number) {
    const { ctx } = this;
    const key = `leg-${index}`;
    const open = this.open === key;
    const { date } = daysOf(trip.query, trip.plan).find((d) => d.leg === index)!;
    const road = roadDay(ctx.world, trip.query, leg, date);
    const dry = Math.max(0, ...road.gaps.map((g) => g.km));
    return html`<li class="step leg ${leg.over || leg.noRoad ? 'over' : ''}">
      <span class="mark">${icon('car', 16)}</span>
      <div>
        <button
          class="facts"
          aria-expanded=${open}
          ?disabled=${leg.noRoad}
          @click=${() => this.#unfold(key)}
        >
          ${
            leg.noRoad
              ? html`<b>${t({ es: 'Sin camino', en: 'No road' })}</b>`
              : html`<b>${hours(leg.hours)}</b><span>${km(leg.km)}</span>`
          }
          ${
            leg.unpavedKm >= 1
              ? html`<span class="badge warn"
                  >${km(leg.unpavedKm)} ${t({ es: 'ripio', en: 'gravel' })}</span
                >`
              : nothing
          }
          ${dry ? html`<span class="badge warn">${icon('fuel', 13)}${km(dry)}</span>` : nothing}
          <span class="turn">${icon('open', 18)}</span>
        </button>
        ${leg.via.map(
          (id) =>
            html`<div class="via">
              <button class="visit" @click=${() => ctx.showPlace(id)}>
                <span class="muted">${t({ es: 'De paso:', en: 'On the way:' })}</span>
                <b>${t(placeIn(ctx, id).name)}</b>
              </button>
              ${this.#remove(id)}
            </div>`,
        )}
        ${
          open
            ? html`<div class="fold">
                <div>
                  ${this.#road(leg, road)}
                  <p class="small muted">
                    ${t({ es: 'Para parar en el camino', en: 'To see on the way' })}
                  </p>
                  ${this.#ideaList(
                    wayIdeas(ctx.world, trip.query, trip.plan, leg).map((i) => ({
                      ...i,
                      cost:
                        i.extraHours < 0.05
                          ? t({ es: 'sin desvío', en: 'no detour' })
                          : t({
                              es: `${hours(i.extraHours)} más`,
                              en: `${hours(i.extraHours)} more`,
                            }),
                    })),
                    (id) => addVia(trip.plan, leg.stop, id),
                    t({ es: 'No hay nada que valga el desvío.', en: 'Nothing worth the detour.' }),
                  )}
                </div>
              </div>`
            : nothing
        }
      </div>
    </li>`;
  }

  /** What to know before setting off. */
  #road(leg: Leg, { leaveBy, sunset, gaps }: RoadDay) {
    const { ctx } = this;
    const name = (id: string) => t(placeIn(ctx, id).name);
    return html`<ul class="ideas road">
      ${
        leaveBy !== null && sunset !== null
          ? html`<li>
              ${icon('clear', 18)}<span
                >${
                  leaveBy < 6
                    ? t({
                        es: `No llegás con luz: el sol se pone a las ${clock(sunset)}. Partí el tramo o sacá una parada.`,
                        en: `You won’t arrive in daylight: the sun sets at ${clock(sunset)}. Split the drive or drop a stop.`,
                      })
                    : t({
                        es: `Salí antes de las ${clock(leaveBy)} para llegar con luz, con descansos: el sol se pone a las ${clock(sunset)}.`,
                        en: `Leave before ${clock(leaveBy)} to arrive in daylight, rests included: the sun sets at ${clock(sunset)}.`,
                      })
                }</span
              >
            </li>`
          : nothing
      }
      ${gaps.map(
        (g) =>
          html`<li>
            ${icon('fuel', 18)}<span
              >${
                g.near
                  ? t({
                      es: `Llená el tanque en ${name(g.near)}: después hay ${km(g.km)} sin estaciones cerca.`,
                      en: `Fill up in ${name(g.near)}: then there are ${km(g.km)} without stations nearby.`,
                    })
                  : t({
                      es: `Llená el tanque en el kilómetro ${number(g.fromKm)}: después hay ${km(g.km)} sin estaciones cerca.`,
                      en: `Fill up at kilometre ${number(g.fromKm)}: then there are ${km(g.km)} without stations nearby.`,
                    })
              }</span
            >
          </li>`,
      )}
      ${
        leg.unpavedKm >= 1
          ? html`<li>
              ${icon('warn', 18)}<span
                >${t({
                  es: `${km(leg.unpavedKm)} de ripio según OpenStreetMap: preguntá cómo está antes de salir.`,
                  en: `${km(leg.unpavedKm)} of gravel according to OpenStreetMap: ask about its state before you go.`,
                })}</span
              >
            </li>`
          : nothing
      }
      <li class="go">
        <a
          class="button"
          href=${googleMapsLeg(ctx.world, [leg.from, ...leg.via, leg.to])}
          target="_blank"
          rel="noopener"
          >Google Maps</a
        >
        <a
          class="button"
          href=${wazeTo(ctx.world, leg.via[0] ?? leg.to)}
          target="_blank"
          rel="noopener"
          >Waze</a
        >
      </li>
    </ul>`;
  }

  /** During the trip: today, first thing. */
  #today(trip: Trip, legs: readonly Leg[], days: readonly Day[]) {
    const { ctx } = this;
    const today = days.find((d) => d.date === ctx.today);
    if (!today) return nothing;
    const name = (id: string) => t(placeIn(ctx, id).name);
    const leg = today.leg === undefined ? undefined : legs[today.leg]!;
    return html`<section class="card today">
      <p class="small muted">${t({ es: 'Hoy', en: 'Today' })}, ${day(today.date)}</p>
      <h2>
        ${
          leg
            ? `${name(leg.from)} → ${name(leg.to)}`
            : today.trip
              ? list(today.trip.map(name))
              : t({
                  es: `Día libre en ${name(today.sleep!)}`,
                  en: `Free day in ${name(today.sleep!)}`,
                })
        }
      </h2>
      ${
        leg
          ? html`<p><b>${hours(leg.hours)}</b> <span class="muted">· ${km(leg.km)}</span></p>
              ${this.#road(leg, roadDay(ctx.world, trip.query, leg, today.date))}`
          : today.trip
            ? html`<button class="text-button" @click=${() => ctx.showPlace(today.trip![0]!)}>
                ${t({ es: 'Ver el lugar', en: 'See the place' })}
              </button>`
            : nothing
      }
    </section>`;
  }

  #overnight(trip: Trip, stop: Stop, index: number) {
    const { ctx } = this;
    return html`<li class="step">
      <span class="mark small">${icon('bed', 15)}</span>
      <div class="overnight">
        <button class="visit" @click=${() => ctx.showPlace(stop.id)}>
          <span class="muted">${t({ es: 'Noche de paso en', en: 'Overnight in' })}</span>
          <b>${t(placeIn(ctx, stop.id).name)}</b>
        </button>
        <button
          class="button quiet"
          @click=${() => ctx.edit(setNights(trip.plan, index, 2), t({ es: 'Una noche más', en: 'One more night' }))}
        >
          ${t({ es: 'Quedarme más', en: 'Stay longer' })}
        </button>
      </div>
    </li>`;
  }

  #stop(trip: Trip, stop: Stop, index: number, position: number, days: readonly Day[]) {
    const { ctx } = this;
    const { plan, query } = trip;
    const place = placeIn(ctx, stop.id);
    const key = `stop-${index}`;
    const open = this.open === key;
    const mine = days.filter((d) => d.stop === index);
    const arrival = mine[0]!.date;
    const free = mine.filter((d) => d.kind === 'free').length;
    const dark = (query.interests.sky ?? 0) > 0 && mine.filter((d) => isDarkNight(d.date)).length;
    const nightsTo = (n: number) =>
      ctx.edit(setNights(plan, index, n), `${t(place.name)}: ${nights(n)}`);
    const trips = stop.trips.flat().map((id) => t(placeIn(ctx, id).name));
    const summary = [
      ...trips,
      ...(free
        ? [count(free, { es: 'día libre', en: 'free day' }, { es: 'días libres', en: 'free days' })]
        : []),
    ].join(' · ');
    return html`<li class="step">
      <span class="mark stop">${position}</span>
      <div class="card stop-card">
        <button class="title" aria-expanded=${open} @click=${() => this.#unfold(key)}>
          ${thumb(ctx, stop.id)}
          <span class="grow">
            <h3>${t(place.name)}</h3>
            <span class="small muted"
              >${range(arrival, addDays(arrival, stop.nights))} · ${nights(stop.nights)}</span
            >
            ${trip.notes[stop.id]?.booked ? html`<span class="small booked">· ${t({ es: 'reservado', en: 'booked' })}</span>` : nothing}
            ${summary ? html`<span class="small muted summary">${summary}</span>` : nothing}
          </span>
          <span class="turn">${icon('open')}</span>
        </button>
        ${
          open
            ? html`<div class="fold">
                <div>
                  ${this.#stopDetails(trip, stop, index, mine, { dark: dark || 0, nightsTo })}
                </div>
              </div>`
            : nothing
        }
      </div>
    </li>`;
  }

  #stopDetails(
    trip: Trip,
    stop: Stop,
    index: number,
    mine: readonly Day[],
    { dark, nightsTo }: { dark: number; nightsTo: (nights: number) => void },
  ) {
    const { ctx } = this;
    const { plan, query } = trip;
    const place = placeIn(ctx, stop.id);
    return html`<div class="nights">
        <span class="grow small muted"
          >${
            dark
              ? html`${icon('moon', 14)}
                ${count(dark, { es: 'noche oscura', en: 'dark night' }, { es: 'noches oscuras', en: 'dark nights' })}`
              : t({ es: 'Me quedo', en: 'Staying' })
          }</span
        >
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
        mine.length > 1
          ? html`<ul class="days">
              ${mine.slice(1).map((d, i) => this.#day(trip, stop, d, i))}
            </ul>`
          : nothing
      }
      ${this.#noted(trip, stop)}
      <div class="acts">
        <button class="text-button row" @click=${() => ctx.showPlace(place.id)}>
          ${icon('info', 16)}${t({ es: 'Ver', en: 'See' })}
        </button>
        <button
          class="text-button row"
          @click=${() => ctx.go({ name: 'days', stop: index, day: 0 })}
        >
          ${icon('compass', 16)}${t({ es: 'Días', en: 'Days' })}
        </button>
        ${this.#toggle(`note-${index}`, t({ es: 'Reserva', en: 'Booking' }), 'edit')}
        ${this.#toggle(`swap-${index}`, t({ es: 'Cambiar', en: 'Swap' }), 'swap')}
        <button
          class="text-button row danger"
          @click=${() => {
            this.open = null;
            ctx.edit(
              removeStop(ctx.world, query, plan, index),
              t({ es: `Sacaste ${t(place.name)}`, en: `Removed ${t(place.name)}` }),
            );
          }}
        >
          ${icon('close', 16)}${t({ es: 'Sacar', en: 'Remove' })}
        </button>
      </div>
      ${
        this.ideas === `note-${index}`
          ? html`<note-form .ctx=${ctx} .place=${stop.id} stay></note-form>`
          : nothing
      }
      ${
        this.ideas === `swap-${index}`
          ? this.#ideaList(
              swapIdeas(ctx.world, query, plan, index).map((i) => ({
                ...i,
                cost: this.#difference(i.extraHours),
              })),
              (id) => swapStop(ctx.world, query, plan, index, id),
              t({ es: 'Nada parecido queda a mano.', en: 'Nothing similar is within reach.' }),
              'swap',
            )
          : nothing
      } `;
  }

  /** What's written about a stop, at a glance: what one needs at the reception desk. */
  #noted(trip: Trip, stop: Stop) {
    const note = trip.notes[stop.id];
    if (!note) return nothing;
    const link = note.contact ? contactLink(note.contact) : null;
    return html`<div class="noted">
      ${icon(note.booked ? 'good' : 'bed', 18)}
      <div>
        ${note.stay ? html`<b>${note.stay}</b><br />` : nothing}
        ${note.ref ? html`<span>${t({ es: 'Reserva', en: 'Booking' })}: ${note.ref}</span><br />` : nothing}
        ${
          note.contact
            ? link
              ? html`<a href=${link} target="_blank" rel="noopener">${note.contact}</a><br />`
              : html`<span>${note.contact}</span><br />`
            : nothing
        }
        ${note.text ? html`<span class="text">${note.text}</span>` : nothing}
      </div>
    </div>`;
  }

  /** One full day; all of it goes to where its plans are made. */
  #day(trip: Trip, stop: Stop, d: Day, index: number) {
    const { ctx } = this;
    const outing = d.trip && outingOf(ctx.world, trip.query, stop.id, d.trip);
    const tour = d.trip?.length === 1 && placeIn(ctx, d.trip[0]!).tour;
    return html`<li>
      <button class="visit row" @click=${() => ctx.go({ name: 'days', stop: d.stop!, day: index })}>
        <span class="date">${weekday(d.date)}<b>${dayNumber(d.date)}</b></span>
        ${
          d.trip
            ? html`<span class="grow"
                ><b>${list(d.trip.map((id) => t(placeIn(ctx, id).name)))}</b><br /><span
                  class="small muted"
                  >${
                    tour
                      ? t({
                          es: `Excursión de ${hours(tour.hours)}`,
                          en: `${hours(tour.hours)} tour`,
                        })
                      : outing
                        ? t({
                            es: `Unas ${hours(outing.totalHours)}, ${hours(outing.driveHours)} al volante`,
                            en: `About ${hours(outing.totalHours)}, ${hours(outing.driveHours)} at the wheel`,
                          })
                        : ''
                  }</span
                ></span
              >`
            : html`<span class="grow muted">${t({ es: 'Día libre', en: 'Free day' })}</span
                ><span class="small link"
                  >${t({ es: 'Elegir qué hacer', en: 'Choose what to do' })}</span
                >`
        }
        ${icon('next', 18)}
      </button>
    </li>`;
  }

  #remove(id: string) {
    const { ctx } = this;
    const name = t(placeIn(ctx, id).name);
    return html`<button
      class="icon-button"
      aria-label=${t({ es: `Sacar ${name}`, en: `Remove ${name}` })}
      @click=${() =>
        ctx.edit(
          removeVisit(ctx.trip!.plan, id),
          t({ es: `Sacaste ${name}`, en: `Removed ${name}` }),
        )}
    >
      ${icon('close', 18)}
    </button>`;
  }

  #addStop(trip: Trip) {
    return html`<div style="margin-top:8px">
      ${this.#toggle('stop', t({ es: 'Sumar una parada', en: 'Add a stop' }))}
      ${this.ideas === 'stop' ? this.#stopIdeas(trip) : nothing}
    </div>`;
  }

  /** Where else to stay: our ideas, or any town by name. */
  #stopIdeas(trip: Trip) {
    const { ctx } = this;
    const { query, plan } = trip;
    const text = this.stopText.trim();
    const taken = new Set(plan.stops.filter((s) => !s.overnight).map((s) => s.id));
    const found = text
      ? [...ctx.world.places.values()]
          .filter(
            (p) =>
              sleepable(p) &&
              !taken.has(p.id) &&
              p.id !== query.origin &&
              matches(text, p.name.es, p.name.en),
          )
          .slice(0, 12)
          .map((p) => ({
            id: p.id,
            fit: fitOf(p, query),
            extraHours: bestPosition(ctx.world, query, plan, p.id).extraHours,
          }))
          .filter((x) => Number.isFinite(x.extraHours))
      : stopIdeas(ctx.world, query, plan);
    return html`<div class="search">
        ${icon('search')}
        <input
          type="search"
          placeholder=${t({ es: 'Buscar dónde quedarte', en: 'Search for a place to stay' })}
          aria-label=${t({ es: 'Buscar dónde quedarte', en: 'Search for a place to stay' })}
          .value=${this.stopText}
          @input=${(e: Event) => (this.stopText = (e.target as HTMLInputElement).value)}
        />
      </div>
      ${this.#ideaList(
        found.map((i) => ({ ...i, cost: this.#difference(i.extraHours) })),
        (id) => {
          this.stopText = '';
          ctx.addStop(id);
        },
        text
          ? t({
              es: 'No tenemos ese lugar para dormir.',
              en: 'We don’t have that place to sleep in.',
            })
          : t({ es: 'No hay más ideas.', en: 'No more ideas.' }),
      )}`;
  }

  #difference(extra: number): string {
    if (Math.abs(extra) < 0.1) return t({ es: 'mismo manejo', en: 'same driving' });
    return extra > 0
      ? t({ es: `${hours(extra)} más de manejo`, en: `${hours(extra)} more driving` })
      : t({ es: `${hours(-extra)} menos de manejo`, en: `${hours(-extra)} less driving` });
  }

  // ---- Suggestions

  #toggle(key: string, text: string, mark: IconName = 'plus'): TemplateResult {
    const open = this.ideas === key;
    return html`<button
      class="text-button row"
      aria-expanded=${open}
      @click=${() => (this.ideas = open ? null : key)}
    >
      ${icon(open ? 'minus' : mark, 16)}${text}
    </button>`;
  }

  #ideaList(
    ideas: readonly Idea[],
    apply: (id: string) => Plan | undefined | void,
    none: string,
    kind: 'plus' | 'swap' = 'plus',
  ) {
    const { ctx } = this;
    if (!ideas.length) return html`<div class="ideas"><p class="small muted">${none}</p></div>`;
    return html`<ul class="ideas">
      ${ideas.map((idea) => {
        const name = t(placeIn(ctx, idea.id).name);
        return html`<li>
          ${thumb(ctx, idea.id)}
          <button class="visit" @click=${() => ctx.showPlace(idea.id)}>
            <b>${name}</b> <span class="small muted">· ${idea.cost}</span><br />
            <span class="small muted">${why(idea.fit)}</span>
          </button>
          <button
            class="icon-button"
            aria-label=${
              kind === 'swap'
                ? t({ es: `Cambiar por ${name}`, en: `Swap for ${name}` })
                : t({ es: `Sumar ${name}`, en: `Add ${name}` })
            }
            @click=${() => {
              this.ideas = null;
              const next = apply(idea.id);
              if (next) ctx.edit(next, t({ es: `Sumaste ${name}`, en: `Added ${name}` }));
            }}
          >
            ${icon(kind)}
          </button>
        </li>`;
      })}
    </ul>`;
  }

  // ---- Order

  #reorder(trip: Trip) {
    return html`<reorder-list
      .ctx=${this.ctx}
      .stops=${live(trip.plan.stops.filter((s) => !s.overnight).map((s) => s.id))}
      @done=${() => (this.reordering = false)}
    ></reorder-list>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'itinerary-view': ItineraryView;
  }
}
