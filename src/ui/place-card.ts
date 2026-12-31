import { css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { addTrip, addVia, removeStop, removeVisit } from '../core/planner/edit.ts';
import { daysOf, legsOf } from '../core/planner/read.ts';
import { fullDays, joinIdeas, tripIdeas, whyNot } from '../core/planner/days.ts';
import { wayIdeas } from '../core/planner/suggest.ts';
import { hoursBetween, drive, fitOf, tripMonth, usedIn } from '../core/planner/world.ts';
import { isTour, kindOf, PROVINCES, type Place } from '../core/places.ts';
import type { DayForecast, MonthClimate } from '../core/providers.ts';
import type { Stop } from '../core/trip.ts';
import { STRONG_GUSTS } from '../core/weather-advice.ts';
import { language, t } from '../i18n/i18n.ts';
import { placeIn, shared, ViajarElement } from './base.ts';
import { count, day, hours, km, monthName, nights } from './format.ts';
import { icon } from './icons.ts';
import { wazeTo } from './navigation.ts';
import './note-form.ts';
import { addToDay, canAdd, dayName, planningDay } from './planning.ts';
import { SKY_ICON } from './weather-bits.ts';
import { BASE, draftBadge, facts, linked, unmissable, why } from './parts.ts';
import { ACCESS_TEXT, CAR_TEXT, CROWD_TEXT, GOOD_TEXT, KIND_TEXT } from './texts.ts';

/** What's known of the month's rain: the days, or only how it compares with the rest of the year. */
function rainText(rain: MonthClimate['wetDays']): string {
  if (rain === null) return '';
  if (rain === 'more')
    return t({ es: 'Es de los meses que más llueve.', en: 'One of the rainiest months.' });
  if (rain === 'less')
    return t({ es: 'Es de los meses que menos llueve.', en: 'One of the driest months.' });
  const days = Math.round(rain);
  return days
    ? t({
        es: `Llueve unos ${count(days, { es: 'día', en: 'day' }, { es: 'días', en: 'days' })}.`,
        en: `About ${count(days, { es: 'día', en: 'day' }, { es: 'días', en: 'days' })} of rain.`,
      })
    : t({ es: 'Casi no llueve.', en: 'Hardly any rain.' });
}

/**
 * @component All about one place: pictures, why it fits, what to do, how it is that month, how
 * to get there, and how to put it in the trip.
 *
 * Properties: `place`, its id.
 */
@customElement('place-card')
export class PlaceCard extends ViajarElement {
  @property() place = '';
  /** How many things to do from here are listed. */
  @state() private around = 6;
  @state() private forecast: readonly DayForecast[] | 'loading' | 'failed' = 'loading';

  static override styles = [
    shared,
    css`
      :host {
        padding-bottom: 32px;
      }
      .photos {
        display: flex;
        overflow-x: auto;
        scroll-snap-type: x mandatory;
        scrollbar-width: none;
      }
      figure {
        position: relative;
        flex: 0 0 100%;
        scroll-snap-align: start;
      }
      figure img {
        display: block;
        width: 100%;
        aspect-ratio: 3 / 2;
        max-height: 300px;
        object-fit: cover;
        background: var(--color-accent-soft);
      }
      figcaption {
        position: absolute;
        right: 0;
        bottom: 0;
        max-width: 100%;
        overflow: hidden;
        padding: 3px 8px;
        background: rgb(0 0 0 / 0.55);
        color: #fff;
        font-size: 0.7rem;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      figcaption a {
        color: inherit;
      }
      .body {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 16px;
        padding: 16px 16px 0;
      }
      .why {
        color: var(--color-accent-strong);
        font-weight: 600;
      }
      .actions {
        display: grid;
        gap: 8px;
      }
      .facts {
        display: grid;
        gap: 10px;
      }
      .facts li {
        display: flex;
        gap: 10px;
      }
      .facts .icon {
        margin-top: 2px;
        color: var(--color-accent-strong);
      }
      ul.todo li {
        position: relative;
        padding: 3px 0 3px 18px;
      }
      ul.todo li::before {
        content: '';
        position: absolute;
        top: 0.8em;
        left: 2px;
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: var(--color-sun);
      }
      .plans {
        display: grid;
        gap: 8px;
      }
      .plans li {
        border-left: 3px solid var(--color-sun);
        padding: 2px 0 2px 12px;
      }
      .plans p:first-child {
        font-weight: 600;
      }
      .good {
        margin-top: 10px;
      }
      .around button:not(.quiet) {
        display: flex;
        align-items: center;
        gap: 12px;
        width: 100%;
        min-height: 44px;
        border: 0;
        border-bottom: 1px solid var(--color-line);
        padding: 4px 0;
        background: none;
        text-align: left;
      }
      .around .icon {
        color: var(--color-accent-strong);
      }
      h3 {
        margin-bottom: 6px;
      }
      .tip {
        border-radius: var(--radius);
        padding: 12px 14px;
        background: var(--color-warn-soft);
        font-size: 0.94rem;
      }
      .tip + .tip {
        margin-top: 8px;
      }
      .months {
        display: grid;
        grid-template-columns: repeat(12, 1fr);
        align-items: end;
        gap: 4px;
        height: 74px;
      }
      .months span {
        display: grid;
        align-content: end;
        gap: 3px;
        height: 100%;
        color: var(--color-muted);
        font-size: 0.72rem;
        text-align: center;
        text-transform: uppercase;
      }
      .months i {
        display: block;
        border-radius: 4px 4px 2px 2px;
        background: var(--color-accent-soft);
      }
      .months .now {
        color: var(--color-text);
        font-weight: 700;
      }
      .months .now i {
        background: var(--color-accent);
      }
      .forecast {
        display: flex;
        gap: 6px;
        margin: 0 -16px;
        padding: 0 16px;
        overflow-x: auto;
        scrollbar-width: none;
      }
      .forecast li {
        display: grid;
        flex: 0 0 72px;
        justify-items: center;
        gap: 3px;
        border: 1px solid var(--color-line);
        border-radius: var(--radius-small);
        padding: 8px 4px;
        font-size: 0.78rem;
        text-align: center;
      }
      .gusts {
        display: inline-flex;
        gap: 2px;
        color: var(--color-warn);
        font-weight: 600;
      }
      .forecast .on {
        border-color: var(--color-accent-strong);
        background: var(--color-accent-soft);
      }
      .sources a {
        display: block;
        padding: 5px 0;
        overflow-wrap: anywhere;
      }
      summary {
        min-height: 44px;
        align-content: center;
        color: var(--color-accent-strong);
        font-weight: 600;
        cursor: pointer;
      }
    `,
  ];

  override updated(changed: Map<string, unknown>) {
    if (!changed.has('place')) return;
    void this.#loadForecast(this.place);
    this.around = 6;
  }

  async #loadForecast(id: string) {
    this.forecast = 'loading';
    let next: readonly DayForecast[] | 'failed';
    try {
      next = (await this.ctx.weather.forecast(placeIn(this.ctx, id).pos)).days;
    } catch {
      next = 'failed';
    }
    if (this.place === id) this.forecast = next;
  }

  override render() {
    const { ctx } = this;
    const place = placeIn(ctx, this.place);
    const photos = ctx.photos[place.id] ?? [];
    return html`
      ${
        photos.length
          ? html`<div class="photos">
              ${photos.map(
                (p) =>
                  html`<figure>
                    <img src="${BASE}photos/${p.file}" alt=${t(place.name)} />
                    <figcaption>
                      <a href=${p.page} target="_blank" rel="noopener">${p.author}</a> ·
                      <a href=${p.licenceUrl || p.page} target="_blank" rel="noopener"
                        >${p.licence}</a
                      >
                    </figcaption>
                  </figure>`,
              )}
            </div>`
          : nothing
      }
      <div class="body">
        <div>
          <h1>${t(place.name)}</h1>
          <p class="muted">
            ${place.role === 'stopover' ? '' : `${t(KIND_TEXT[kindOf(place)])} · `}${PROVINCES[place.province].name}
            ${draftBadge(place.draft)}
          </p>
        </div>
        ${
          place.role !== 'stopover'
            ? html`<p class="why">
                ${place.worth === 3 ? unmissable() : nothing} ${why(fitOf(place, ctx.query))}
              </p>`
            : nothing
        }
        ${place.about ? html`<p>${linked(ctx, t(place.about))}</p>` : nothing} ${this.#plans(place)}
        ${ctx.trip ? this.#actions(place) : this.#explore(place)} ${this.#notes(place)}
        ${
          place.todo
            ? html`<div>
                <h3>
                  ${
                    place.plans
                      ? t({ es: 'Para tener en cuenta', en: 'To do there' })
                      : t({ es: 'Para hacer', en: 'What to do' })
                  }
                </h3>
                <ul class="todo">
                  ${place.todo[language()].map((x) => html`<li>${linked(ctx, x)}</li>`)}
                </ul>
              </div>`
            : nothing
        }
        ${this.#around(place)} ${this.#warnings(place)} ${this.#facts(place)} ${this.#crowds(place)}
        ${this.#forecastRow(place)}
        ${
          place.sources?.length
            ? html`<details class="sources">
                <summary>${t({ es: 'Fuentes', en: 'Sources' })}</summary>
                ${place.sources.map(
                  (s) =>
                    html`<a class="small" href=${s.url} target="_blank" rel="noopener"
                      >${s.title}</a
                    >`,
                )}
              </details>`
            : nothing
        }
      </div>
    `;
  }

  /** What one does there: each a line, and what it asks for. */
  #plans(place: Place) {
    const { ctx } = this;
    if (!place.plans) return nothing;
    return html`<div>
      <h3>${t({ es: 'Qué hacer', en: 'What to do' })}</h3>
      <ul class="plans">
        ${place.plans.map(
          (plan) =>
            html`<li>
              <p>${t(plan.what)}</p>
              <p class="small muted">
                ${facts(plan)}${plan.guide ? t({ es: ' · con guía', en: ' · with a guide' }) : ''}
              </p>
              ${
                plan.from
                  ? html`<p class="small">
                      ${t({ es: 'Sale de', en: 'Starts at' })}
                      <button
                        class="inline"
                        data-place=${plan.from}
                        @click=${() => ctx.showPlace(plan.from!)}
                      >
                        ${t(placeIn(ctx, plan.from).name)}
                      </button>
                    </p>`
                  : nothing
              }
            </li>`,
        )}
      </ul>
      ${
        place.good?.length
          ? html`<p class="chips good">
              ${place.good.map((g) => html`<span class="badge">${t(GOOD_TEXT[g])}</span>`)}
            </p>`
          : nothing
      }
    </div>`;
  }

  /** For a place to stay in: what there is to do from it, best first. */
  #around(place: Place) {
    const { ctx } = this;
    if (place.role !== 'stay') return nothing;
    const ideas = tripIdeas(ctx.world, ctx.query, place.id);
    if (!ideas.length) return nothing;
    return html`<div>
      <h3>${t({ es: 'Para hacer desde acá', en: 'What to do from here' })}</h3>
      <ul class="around">
        ${ideas.slice(0, this.around).map(
          (i) =>
            html`<li data-place=${i.id}>
              <button @click=${() => ctx.showPlace(i.id)}>
                ${icon(KIND_TEXT[kindOf(placeIn(ctx, i.id))].icon, 20)}
                <span class="grow">${t(placeIn(ctx, i.id).name)}</span>
                <span class="small muted"
                  >${
                    i.driveHours < 0.05
                      ? t({ es: 'acá mismo', en: 'right here' })
                      : hours(i.driveHours / 2)
                  }</span
                >
                ${icon('next', 16)}
              </button>
            </li>`,
        )}
      </ul>
      ${
        ideas.length > this.around
          ? html`<button class="button quiet" @click=${() => (this.around += 12)}>
              ${t({ es: `Ver más (${ideas.length - this.around})`, en: `Show more (${ideas.length - this.around})` })}
            </button>`
          : nothing
      }
    </div>`;
  }

  /** The traveller's own notes, for places that are in the trip. */
  #notes(place: Place) {
    const { ctx } = this;
    if (!ctx.trip || !usedIn(ctx.trip.plan).has(place.id)) return nothing;
    const stay = ctx.trip.plan.stops.some((s) => s.id === place.id);
    return html`<details class="mine" ?open=${ctx.trip.notes[place.id] !== undefined}>
      <summary>
        ${stay ? t({ es: 'Mi reserva y notas', en: 'My booking and notes' }) : t({ es: 'Mis entradas y notas', en: 'My tickets and notes' })}
      </summary>
      <note-form .ctx=${ctx} .place=${place.id} ?stay=${stay}></note-form>
    </details>`;
  }

  #warnings(place: Place) {
    if (!place.tip && !place.notes?.length) return nothing;
    return html`<div>
      ${place.tip ? html`<p class="tip">${linked(this.ctx, t(place.tip))}</p>` : nothing}
      ${place.notes?.map(
        (n) =>
          html`<p class="tip">
            ${t(n)}
            <span class="small muted"
              >${
                n.url
                  ? html`<a href=${n.url} target="_blank" rel="noopener"
                      >${t({ es: `Al ${day(n.checked)}`, en: `As of ${day(n.checked)}` })}</a
                    >`
                  : t({ es: `Al ${day(n.checked)}`, en: `As of ${day(n.checked)}` })
              }</span
            >
          </p>`,
      )}
    </div>`;
  }

  #facts(place: Place) {
    const { ctx } = this;
    const query = ctx.trip?.query;
    const month = query ? tripMonth(query) : Number(ctx.today.slice(5, 7)) - 1;
    const climate = ctx.weather.climate(place.id)?.[month];
    const way = query ? drive(ctx.world, query, [query.origin, place.id]) : null;
    const theirs = ctx.google ? ctx.googleId(place.id) : undefined;
    return html`<ul class="facts">
      ${
        climate
          ? html`<li>
              ${icon('clear')}<span
                >${t({
                  es: `En ${monthName(month)}, en promedio: ${Math.round(climate.high)}° de máxima y ${Math.round(climate.low)}° de mínima.`,
                  en: `In ${monthName(month)}, on average: highs of ${Math.round(climate.high)}° and lows of ${Math.round(climate.low)}°.`,
                })}
                ${rainText(climate.wetDays)}</span
              >
            </li>`
          : nothing
      }
      <li>${icon('route')}<span>${t(ACCESS_TEXT[place.access])}</span></li>
      ${isTour(place) ? nothing : html`<li>${icon('car')}<span>${t(CAR_TEXT[place.car])}</span></li>`}
      ${
        way && way.km
          ? html`<li>
              ${icon('home')}<span
                >${t({
                  es: `A ${hours(way.hours)} de ${t(placeIn(ctx, query!.origin).name)} (${km(way.km)})`,
                  en: `${hours(way.hours)} from ${t(placeIn(ctx, query!.origin).name)} (${km(way.km)})`,
                })}</span
              >
            </li>`
          : nothing
      }
      ${
        place.nights
          ? html`<li>
              ${icon('bed')}<span
                >${t({ es: `Sugerimos ${nights(place.nights)}`, en: `We suggest ${nights(place.nights)}` })}</span
              >
            </li>`
          : nothing
      }
      <li>
        ${icon('pin')}<a
          href="https://www.google.com/maps/search/?api=1&query=${place.pos.join(',')}"
          target="_blank"
          rel="noopener"
          >${t({ es: 'Ver en Google Maps', en: 'See on Google Maps' })}</a
        >
        ·
        <a href=${wazeTo(ctx.world, place.id)} target="_blank" rel="noopener"
          >${t({ es: 'Ir con Waze', en: 'Go with Waze' })}</a
        >
      </li>
      ${
        theirs
          ? html`<li>
              ${icon('star')}<button class="inline" @click=${() => ctx.showGoogle(theirs, true)}>
                ${t({ es: 'Opiniones, fotos y horarios en Google', en: 'Reviews, photos and hours on Google' })}
              </button>
            </li>`
          : nothing
      }
    </ul>`;
  }

  #crowds(place: Place) {
    if (place.role === 'stopover') return nothing;
    const { ctx } = this;
    const now = ctx.trip ? tripMonth(ctx.trip.query) : Number(ctx.today.slice(5, 7)) - 1;
    const { occupancy } = place;
    return html`<div>
      <h3>${t({ es: 'Gente a lo largo del año', en: 'Crowds through the year' })}</h3>
      <div class="months" aria-hidden="true">
        ${place.crowd.map(
          (level, m) =>
            html`<span class=${m === now ? 'now' : ''}
              ><i style="height:${level * 10}px"></i>${monthName(m, 'narrow')}</span
            >`,
        )}
      </div>
      <p class="small muted" style="margin-top:6px">
        ${t({
          es: `En ${monthName(now)}: ${t(CROWD_TEXT[place.crowd[now]!]).toLowerCase()}. Es una estimación nuestra.`,
          en: `In ${monthName(now)}: ${t(CROWD_TEXT[place.crowd[now]!]).toLowerCase()}. This is our estimate.`,
        })}
        ${
          occupancy
            ? html`<a href=${occupancy.source.url} target="_blank" rel="noopener"
                >${t({
                  es: `Ocupación en ${monthName(occupancy.month - 1)} de ${occupancy.year}: ${occupancy.percent} %`,
                  en: `Occupancy in ${monthName(occupancy.month - 1)} ${occupancy.year}: ${occupancy.percent}%`,
                })}</a
              >`
            : nothing
        }
      </p>
    </div>`;
  }

  #forecastRow(place: Place) {
    const { ctx, forecast } = this;
    if (forecast === 'loading') return nothing;
    const title = html`<h3>${t({ es: 'Pronóstico', en: 'Forecast' })}</h3>`;
    if (forecast === 'failed')
      return html`<div>
        ${title}
        <p class="small muted">
          ${t({ es: 'Sin conexión: el pronóstico necesita señal.', en: 'Offline: the forecast needs a signal.' })}
        </p>
      </div>`;
    const trip = ctx.trip;
    const there = new Set(
      trip
        ? daysOf(trip.query, trip.plan)
            .filter((d) => d.sleep === place.id || d.trip?.includes(place.id))
            .map((d) => d.date)
        : [],
    );
    return html`<div>
      ${title}
      <ul class="forecast">
        ${forecast.map(
          (d) =>
            html`<li class=${there.has(d.date) ? 'on' : ''}>
              ${day(d.date).split(' ').slice(0, 2).join(' ')} ${icon(SKY_ICON[d.sky], 22)}
              <b>${Math.round(d.high)}° <span class="muted">${Math.round(d.low)}°</span></b>
              <span class="muted">${Math.round(d.rainChance)} %</span>
              ${
                d.gusts >= STRONG_GUSTS
                  ? html`<span class="gusts">${icon('wind', 13)}${Math.round(d.gusts)}</span>`
                  : nothing
              }
            </li>`,
        )}
      </ul>
      <p class="small muted" style="margin-top:6px">
        <a href=${ctx.weather.credit.url} target="_blank" rel="noopener"
          >${ctx.weather.credit.text}</a
        >
      </p>
    </div>`;
  }

  /** A day trip from a base: on a free day, or joined to a day that passes near. */
  #fromBase(place: Place, index: number, stop: Stop, far: number) {
    const { ctx } = this;
    const { plan, query } = ctx.trip!;
    const base = t(placeIn(ctx, stop.id).name);
    const used = usedIn(plan);
    const free = Array.from({ length: fullDays(stop) }, (_, d) => d).some(
      (d) => !stop.trips[d]?.length,
    );
    // The day where it's the least trouble, if it's little.
    const joins = stop.trips
      .flatMap((day, d) => {
        const idea = joinIdeas(ctx.world, query, stop.id, day, used).find((x) => x.id === place.id);
        return idea ? [{ d, day, extra: idea.extraHours }] : [];
      })
      .sort((x, y) => x.extra - y.extra);
    const near = joins.find((j) => j.extra <= 1 || !free);
    const add = (day?: number) =>
      ctx.edit(
        addTrip(ctx.world, query, plan, index, place.id, day),
        t({ es: `Sumaste ${t(place.name)}`, en: `Added ${t(place.name)}` }),
      );
    return html`${
      near
        ? html`<button class="button" @click=${() => add(near.d)}>
            ${icon('plus')}${t({
              es: `El mismo día que ${t(placeIn(ctx, near.day[0]!).name)}`,
              en: `Same day as ${t(placeIn(ctx, near.day[0]!).name)}`,
            })}
          </button>`
        : nothing
    }
    ${
      free || !near
        ? html`<button class="button" @click=${() => add()}>
            ${icon('plus')}${t({ es: `Un día desde ${base}`, en: `A day from ${base}` })}
            <span class="muted small"
              >${far < 0.05 ? t({ es: 'sale de ahí', en: 'from there' }) : hours(far)}</span
            >
          </button>`
        : nothing
    }`;
  }

  #heart(place: Place) {
    const { ctx } = this;
    const loved = ctx.loved.includes(place.id);
    return html`<button
      class="button"
      aria-pressed=${loved}
      @click=${() => ctx.dispatch({ type: 'toggle-loved', place: place.id })}
    >
      ${icon('heart', 18, loved)}${
        loved
          ? t({ es: 'En favoritos', en: 'In favourites' })
          : t({ es: 'Favorito', en: 'Favourite' })
      }
    </button>`;
  }

  /** With no trip open: keep it for later, or start one with it. */
  #explore(place: Place) {
    const { ctx } = this;
    if (place.role === 'stopover') return nothing;
    return html`<div class="chips">
      <button
        class="button primary"
        @click=${() => {
          if (!ctx.loved.includes(place.id))
            ctx.dispatch({ type: 'toggle-loved', place: place.id });
          ctx.startTrip();
        }}
      >
        ${icon('spark', 18)}${t({ es: 'Armar un viaje acá', en: 'Plan a trip here' })}
      </button>
      ${this.#heart(place)}
    </div>`;
  }

  // ---- In the trip

  #actions(place: Place) {
    const { ctx } = this;
    const trip = ctx.trip!;
    const { plan, query } = trip;
    const name = t(place.name);
    const added = t({ es: `Sumaste ${name}`, en: `Added ${name}` });
    const heart = this.#heart(place);
    if (place.id === query.origin) return nothing;
    const at = plan.stops.findIndex((s) => s.id === place.id && !s.overnight);
    if (at >= 0)
      return html`<div class="chips">
        <button
          class="button danger"
          @click=${() =>
            ctx.edit(
              removeStop(ctx.world, query, plan, at),
              t({ es: `Sacaste ${name}`, en: `Removed ${name}` }),
            )}
        >
          ${icon('close', 18)}${t({ es: 'Sacar del viaje', en: 'Remove from the trip' })}
        </button>
        ${heart}
      </div>`;
    if (usedIn(plan).has(place.id) && !plan.stops.some((s) => s.id === place.id))
      return html`<div class="chips">
        <button
          class="button danger"
          @click=${() => ctx.edit(removeVisit(plan, place.id), t({ es: `Sacaste ${name}`, en: `Removed ${name}` }))}
        >
          ${icon('close', 18)}${t({ es: 'Sacar del viaje', en: 'Remove from the trip' })}
        </button>
        ${heart}
      </div>`;

    // While a day is being planned, that's the question.
    const planned = planningDay(ctx);
    if (planned && canAdd(ctx, place.id))
      return html`<div class="actions">
        <button
          class="button primary"
          @click=${() => {
            addToDay(ctx, place.id);
            ctx.back();
          }}
        >
          ${icon('plus')}${t({ es: `Sumar al ${dayName(planned)}`, en: `Add to ${dayName(planned)}` })}
        </button>
        <div class="chips">${heart}</div>
      </div>`;

    // From the closest bases, on a free day or along with what goes well with it.
    const bases = plan.stops
      .map((stop, i) => ({
        i,
        stop,
        far: hoursBetween(ctx.world, query, stop.id, place.id),
        reason: whyNot(ctx.world, query, stop.id, place.id),
      }))
      .filter((b) => !b.stop.overnight && Number.isFinite(b.far))
      .sort((x, y) => x.far - y.far)
      .slice(0, 2);
    const ways = legsOf(ctx.world, query, plan)
      .map((leg) => ({
        leg,
        idea: wayIdeas(ctx.world, query, plan, leg).find((x) => x.id === place.id),
      }))
      .filter((w) => w.idea)
      .slice(0, 1);
    return html`<div class="actions">
      ${
        place.role !== 'visit'
          ? html`<button class="button primary" @click=${() => ctx.addStop(place.id)}>
              ${icon('bed')}${t({ es: 'Quedarme acá', en: 'Stay here' })}
            </button>`
          : nothing
      }
      ${bases.filter((b) => !b.reason).map(({ i, stop, far }) => this.#fromBase(place, i, stop, far))}
      ${ways.map(
        ({ leg }) =>
          html`<button
            class="button"
            @click=${() => ctx.edit(addVia(plan, leg.stop, place.id), added)}
          >
            ${icon('plus')}${t({
              es: `De paso a ${t(placeIn(ctx, leg.to).name)}`,
              en: `On the way to ${t(placeIn(ctx, leg.to).name)}`,
            })}
          </button>`,
      )}
      ${
        place.role === 'visit' && bases.every((b) => b.reason) && !ways.length
          ? html`<p class="small muted">
                ${
                  bases[0]
                    ? t({
                        es: `Queda a ${hours(bases[0].far)} de ${t(placeIn(ctx, bases[0].stop.id).name)}, tu parada más cercana: no entra como excursión con lo que pediste.`,
                        en: `It’s ${hours(bases[0].far)} from ${t(placeIn(ctx, bases[0].stop.id).name)}, your closest stop: it doesn’t work as a day trip with what you asked for.`,
                      })
                    : t({
                        es: 'Sumá primero un lugar donde quedarte cerca.',
                        en: 'Add a place to stay nearby first.',
                      })
                }
              </p>
              ${
                bases[0] && bases[0].reason !== 'no-road'
                  ? html`<button
                      class="button"
                      @click=${() =>
                        ctx.edit(addTrip(ctx.world, query, plan, bases[0]!.i, place.id), added)}
                    >
                      ${icon('plus')}${t({ es: 'Sumarlo igual', en: 'Add it anyway' })}
                    </button>`
                  : nothing
              }`
          : nothing
      }
      <div class="chips">${heart}</div>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'place-card': PlaceCard;
  }
}
