import { css, html, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { addDays, monthOf, nightsBetween } from '../core/dates.ts';
import { addTrip } from '../core/planner/edit.ts';
import { outingOf } from '../core/planner/days.ts';
import { daysOf, legsOf, type Day } from '../core/planner/read.ts';
import { roadDay } from '../core/planner/road-day.ts';
import { placesOf } from '../core/notebook.ts';
import { FORECAST_DAYS, rainPlan, swapDays, warningsOf } from '../core/weather-advice.ts';
import type { Trip } from '../core/trip.ts';
import { t } from '../i18n/i18n.ts';
import { placeIn, shared, ViajarElement } from './base.ts';
import { clock, count, day as dayText, hours, km, list, monthName } from './format.ts';
import { fuelNotes, fuelStyles } from './fuel-notes.ts';
import { icon } from './icons.ts';
import { googleMapsLeg, wazeTo } from './navigation.ts';
import { contactLink } from './note-form.ts';
import { thumb } from './parts.ts';
import { SKY_ICON, warningText, weatherStyles } from './weather-bits.ts';

/**
 * @component One day of the trip, and all it needs: where to, the weather, when to leave, fuel,
 * tonight's booking, and what to do if it rains. Opens on today; before the trip, on what's left
 * to get ready. Works without signal, with the last forecast it had.
 */
@customElement('today-view')
export class TodayView extends ViajarElement {
  /** The day that's looked at; `null` is today, or the first one before the trip. */
  @state() private date: string | null = null;

  static override styles = [
    shared,
    fuelStyles,
    weatherStyles,
    css`
      :host {
        padding: 4px 16px 28px;
      }
      .pick {
        margin-top: 8px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        text-align: center;
      }
      .pick .icon-button {
        border: 0;
        background: none;
      }
      section {
        margin-top: 12px;
        padding: 14px;
      }
      section h3 {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-bottom: 8px;
      }
      section h3 .icon {
        color: var(--color-accent-strong);
      }
      .main {
        border-color: var(--color-sun);
      }
      .main h2 {
        margin-bottom: 4px;
        font-size: 1.35rem;
      }
      li {
        display: flex;
        gap: 10px;
        padding: 6px 0;
        font-size: 0.95rem;
      }
      li > .icon {
        margin-top: 2px;
        color: var(--color-accent-strong);
      }
      .careful {
        border-color: transparent;
        background: var(--color-warn-soft);
      }
      .careful .icon {
        color: var(--color-warn);
      }
      .weather {
        display: grid;
        gap: 10px;
      }
      .weather > div {
        display: flex;
        align-items: center;
        gap: 12px;
      }
      .weather .icon {
        color: var(--color-accent-strong);
      }
      .weather b {
        font: 700 1.1rem var(--font-display);
      }
      .actions {
        display: flex;
        gap: 8px;
        margin-top: 10px;
      }
      .actions > * {
        flex: 1;
      }
      .place {
        display: flex;
        align-items: center;
        gap: 12px;
        width: 100%;
        min-height: 48px;
        border: 0;
        padding: 6px 0;
        background: none;
        text-align: left;
      }
      .place .thumb {
        width: 52px;
        height: 44px;
      }
      .text {
        white-space: pre-line;
      }
    `,
  ];

  override render() {
    const { ctx } = this;
    const trip = ctx.trip!;
    const days = daysOf(trip.query, trip.plan);
    const [first, last] = [days[0], days.at(-1)];
    if (!first || !last)
      return html`<p class="muted" style="padding:20px 0">
        ${t({
          es: 'Cuando el viaje tenga paradas, acá vas a ver cada día.',
          en: 'Once the trip has stops, you’ll see each day here.',
        })}
      </p>`;
    const during = ctx.today >= first.date && ctx.today <= last.date;
    const wanted = this.date ?? (during ? ctx.today : first.date);
    const index = Math.max(
      0,
      days.findIndex((d) => d.date === wanted),
    );
    const day = days[index]!;
    const { date } = day;
    const to = (i: number) => this.#to(days[i]!.date);
    return html`
      ${ctx.today < first.date ? this.#before(trip, first.date) : nothing}
      <div class="pick">
        <button
          class="icon-button"
          ?disabled=${index === 0}
          aria-label=${t({ es: 'El día anterior', en: 'The day before' })}
          @click=${() => to(index - 1)}
        >
          ${icon('back')}
        </button>
        <p>
          <b
            >${date === ctx.today ? t({ es: 'Hoy, ', en: 'Today, ' }) : date === addDays(ctx.today, 1) ? t({ es: 'Mañana, ', en: 'Tomorrow, ' }) : ''}${dayText(date)}</b
          ><br /><span class="small muted"
            >${t({ es: `Día ${index + 1} de ${days.length}`, en: `Day ${index + 1} of ${days.length}` })}</span
          >
        </p>
        <button
          class="icon-button"
          ?disabled=${index === days.length - 1}
          aria-label=${t({ es: 'El día siguiente', en: 'The next day' })}
          @click=${() => to(index + 1)}
        >
          ${icon('next')}
        </button>
      </div>
      ${this.#warnings(trip, day)} ${this.#main(trip, day)} ${this.#weather(trip, day)}
      ${this.#rain(trip, day)} ${this.#fuel(day)} ${this.#tonight(trip, day)}
      ${this.#next(days[index + 1])}
    `;
  }

  /** Another day, here and on the map. */
  #to(date: string) {
    this.date = date;
    this.ctx.look({ date });
  }

  #name = (id: string) => t(placeIn(this.ctx, id).name);

  /** Where one goes that day, last the place one sleeps in. */
  #places(trip: Trip, day: Day): string[] {
    if (day.leg === undefined) return [...(day.trip ?? [])].concat(day.trip ? [] : [day.sleep!]);
    const { via, to } = legsOf(this.ctx.world, trip.query, trip.plan)[day.leg]!;
    return [...via, to];
  }

  /** What's left to do before leaving. */
  #before(trip: Trip, start: string) {
    const { ctx } = this;
    const left = nightsBetween(ctx.today, start);
    const { stays } = placesOf(trip.plan);
    const unbooked = stays.filter((id) => !trip.notes[id]?.booked);
    return html`<section class="card main">
      <h2>
        ${
          left === 1
            ? t({ es: 'Salís mañana', en: 'You leave tomorrow' })
            : t({ es: `Faltan ${left} días`, en: `${left} days to go` })
        }
      </h2>
      <ul>
        <li>
          ${icon(unbooked.length ? 'bed' : 'good', 18)}<span
            >${
              unbooked.length
                ? t({
                    es: `Sin reservar: ${list(unbooked.map(this.#name))}.`,
                    en: `Not booked yet: ${list(unbooked.map(this.#name))}.`,
                  })
                : t({
                    es: 'Todo el alojamiento está reservado.',
                    en: 'Everywhere to stay is booked.',
                  })
            }</span
          >
        </li>
        <li>
          ${icon('download', 18)}<span
            >${t({ es: 'Bajá el mapa y las fotos para usarlos sin señal.', en: 'Download the map and photos to use them without signal.' })}
            <button class="fuel-stop" @click=${() => ctx.openSettings()}>
              ${t({ es: 'Ir a Ajustes', en: 'Go to Settings' })}
            </button></span
          >
        </li>
      </ul>
    </section>`;
  }

  #main(trip: Trip, day: Day) {
    const { ctx } = this;
    if (day.leg !== undefined) {
      const leg = legsOf(ctx.world, trip.query, trip.plan)[day.leg]!;
      const { leaveBy, arrival, sunset } = roadDay(
        ctx.world,
        ctx.trip!.query,
        leg,
        day.date,
        ctx.habits,
      );
      const late = sunset !== null && arrival > sunset;
      return html`<section class="card main">
        <h2>${this.#name(leg.from)} → ${this.#name(leg.to)}</h2>
        ${
          leg.via.length
            ? html`<p class="muted">
                ${t({ es: 'Pasando por', en: 'By way of' })} ${list(leg.via.map(this.#name))}
              </p>`
            : nothing
        }
        <p><b>${hours(leg.hours)}</b> <span class="muted">· ${km(leg.km)}</span></p>
        <ul>
          <li>
            ${icon('car', 18)}<span
              >${t({
                es: `Saliendo a las ${clock(ctx.habits.departure)} llegás a eso de las ${clock((Math.round(arrival * 4) / 4) % 24)}, con descansos.`,
                en: `Leaving at ${clock(ctx.habits.departure)} you arrive around ${clock((Math.round(arrival * 4) / 4) % 24)}, rests included.`,
              })}</span
            >
          </li>
          ${
            leaveBy !== null && sunset !== null
              ? html`<li>
                  ${icon(late ? 'warn' : 'clear', 18)}<span
                    >${
                      leaveBy < 5
                        ? t({
                            es: `No llegás con luz: el sol se pone a las ${clock(sunset)}.`,
                            en: `You won’t arrive in daylight: the sun sets at ${clock(sunset)}.`,
                          })
                        : t({
                            es: `Para llegar con luz, salí antes de las ${clock(Math.floor(leaveBy * 4) / 4)}: el sol se pone a las ${clock(sunset)}.`,
                            en: `To arrive in daylight, leave before ${clock(Math.floor(leaveBy * 4) / 4)}: the sun sets at ${clock(sunset)}.`,
                          })
                    }</span
                  >
                </li>`
              : nothing
          }
          ${
            leg.unpavedKm >= 1
              ? html`<li>
                  ${icon('warn', 18)}<span
                    >${t({ es: `${km(leg.unpavedKm)} de ripio.`, en: `${km(leg.unpavedKm)} of gravel.` })}</span
                  >
                </li>`
              : nothing
          }
        </ul>
        <div class="actions">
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
        </div>
      </section>`;
    }
    const outing = day.trip && outingOf(ctx.world, trip.query, day.sleep!, day.trip);
    return html`<section class="card main">
      <h2>
        ${
          day.trip
            ? list(day.trip.map(this.#name))
            : t({
                es: `Día libre en ${this.#name(day.sleep!)}`,
                en: `Free day in ${this.#name(day.sleep!)}`,
              })
        }
      </h2>
      ${
        outing
          ? html`<p class="muted">
              ${t({
                es: `Unas ${hours(outing.totalHours)} en total, ${hours(outing.driveHours)} al volante`,
                en: `About ${hours(outing.totalHours)} in all, ${hours(outing.driveHours)} at the wheel`,
              })}
            </p>`
          : nothing
      }
      ${(day.trip ?? []).map(
        (id) =>
          html`<button class="place" data-place=${id} @click=${() => ctx.showPlace(id)}>
            ${thumb(ctx, id)}<b class="grow"
              >${
                day.trip!.length > 1
                  ? this.#name(id)
                  : t({ es: 'Fotos, acceso y consejos', en: 'Photos, access and tips' })
              }</b
            >${icon('next', 18)}
          </button>`,
      )}
      <div class="actions">
        ${
          day.trip && outing && outing.km >= 1
            ? html`<a
                  class="button"
                  href=${googleMapsLeg(ctx.world, [day.sleep!, ...day.trip])}
                  target="_blank"
                  rel="noopener"
                  >Google Maps</a
                ><a
                  class="button"
                  href=${wazeTo(ctx.world, day.trip[0]!)}
                  target="_blank"
                  rel="noopener"
                  >Waze</a
                >`
            : nothing
        }
        ${
          day.trip
            ? nothing
            : html`<button
                class="button"
                @click=${() =>
                  ctx.go({
                    name: 'days',
                    stop: day.stop!,
                    day: this.#index(trip, day),
                  })}
              >
                ${icon('compass', 18)}${t({ es: 'Elegir qué hacer', en: 'Choose what to do' })}
              </button>`
        }
      </div>
    </section>`;
  }

  /** Which of its stop's full days it is. */
  #index = (trip: Trip, day: Day) =>
    daysOf(trip.query, trip.plan)
      .filter((d) => d.stop === day.stop && d.kind !== 'drive')
      .findIndex((d) => d.date === day.date);

  /** What the weather asks one to mind that day, before anything else. */
  #warnings(trip: Trip, day: Day) {
    const texts = [...new Set(this.#places(trip, day))].flatMap((id) => {
      const forecast = this.ctx.forecast(id, day.date);
      return forecast
        ? warningsOf(forecast).map((w) => warningText(w, forecast, this.#name(id)))
        : [];
    });
    if (!texts.length) return nothing;
    return html`<section class="card careful">
      <ul>
        ${texts.map((text) => html`<li>${icon('warn', 18)}<span>${text}</span></li>`)}
      </ul>
    </section>`;
  }

  #weather(trip: Trip, day: Day) {
    const { ctx } = this;
    const places = [...new Set(this.#places(trip, day))];
    const known = places.flatMap((id) => {
      const forecast = ctx.forecast(id, day.date);
      return forecast ? [{ id, forecast }] : [];
    });
    if (!known.length) {
      const id = places.at(-1)!;
      const usual = ctx.weather.climate(id)?.[monthOf(day.date)];
      const far = day.date > addDays(ctx.today, FORECAST_DAYS - 1);
      return html`<section class="card">
        <h3>${icon('partly', 20)}${t({ es: 'El tiempo', en: 'The weather' })}</h3>
        <p class="small muted">
          ${
            far
              ? t({
                  es: 'El pronóstico aparece cuando falten 16 días.',
                  en: 'The forecast shows up 16 days before.',
                })
              : t({
                  es: 'Todavía sin pronóstico: hace falta señal.',
                  en: 'No forecast yet: it needs a signal.',
                })
          }
          ${
            usual
              ? t({
                  es: `En ${monthName(monthOf(day.date))} suele hacer entre ${Math.round(usual.low)}° y ${Math.round(usual.high)}° en ${this.#name(id)}.`,
                  en: `In ${monthName(monthOf(day.date))} it’s usually between ${Math.round(usual.low)}° and ${Math.round(usual.high)}° in ${this.#name(id)}.`,
                })
              : ''
          }
        </p>
      </section>`;
    }
    const asked = Math.min(...known.map(({ id }) => ctx.forecastAsked(id) ?? Infinity));
    return html`<section class="card">
      <h3>${icon('partly', 20)}${t({ es: 'El tiempo', en: 'The weather' })}</h3>
      <div class="weather">
        ${known.map(
          ({ id, forecast: f }) =>
            html`<div>
              ${icon(SKY_ICON[f.sky], 28)}
              <span class="grow"
                >${this.#name(id)}<br /><span class="small muted"
                  >${t({
                    es: `Lluvia ${Math.round(f.rainChance)} % · ráfagas ${Math.round(f.gusts)} km/h`,
                    en: `Rain ${Math.round(f.rainChance)}% · gusts ${Math.round(f.gusts)} km/h`,
                  })}</span
                ></span
              >
              <b>${Math.round(f.high)}° <span class="muted">${Math.round(f.low)}°</span></b>
            </div>`,
        )}
      </div>
      <p class="small muted" style="margin-top:8px">
        <a href=${ctx.weather.credit.url} target="_blank" rel="noopener"
          >${ctx.weather.credit.text}</a
        >
        ${Number.isFinite(asked) ? `· ${this.#ago(asked)}` : ''}
      </p>
    </section>`;
  }

  /** How old the forecast is: it may be the last one before losing the signal. */
  #ago(asked: number): string {
    const old = Math.floor((Date.now() - asked) / 3_600_000);
    if (old < 1) return t({ es: 'recién consultado', en: 'just checked' });
    return old < 24
      ? t({ es: `consultado hace ${old} h`, en: `checked ${old} h ago` })
      : t({
          es: `consultado hace ${count(Math.floor(old / 24), { es: 'día', en: 'day' }, { es: 'días', en: 'days' })}`,
          en: `checked ${count(Math.floor(old / 24), { es: 'día', en: 'day' }, { es: 'días', en: 'days' })} ago`,
        });
  }

  #rain(trip: Trip, day: Day) {
    const { ctx } = this;
    const { plan, query } = trip;
    if (day.date < ctx.today) return nothing;
    const found = rainPlan(ctx.world, query, plan, day.date, ctx.today, ctx.forecast);
    if (!found) return nothing;
    const { swap, indoors } = found;
    return html`<section class="card careful">
      <h3>${icon('rain', 20)}${t({ es: 'Pinta para lluvia', en: 'It looks like rain' })}</h3>
      ${
        swap
          ? html`<p>
                ${t({
                  es: `El ${dayText(swap.date)} se ve mejor para esta excursión.`,
                  en: `${dayText(swap.date)} looks better for this outing.`,
                })}
              </p>
              <div class="actions">
                <button
                  class="button"
                  @click=${() =>
                    ctx.edit(
                      swapDays(plan, swap.stop, swap.a, swap.b),
                      t({ es: 'Días cambiados', en: 'Days swapped' }),
                    )}
                >
                  ${icon('swap', 18)}${t({ es: 'Cambiar los días', en: 'Swap the days' })}
                </button>
              </div>`
          : nothing
      }
      ${
        indoors.length
          ? html`<p style="margin-top:10px">
                ${
                  swap
                    ? t({
                        es: 'O algo que no depende tanto del sol:',
                        en: 'Or something that needs the sun less:',
                      })
                    : t({
                        es: 'Algo que no depende tanto del sol:',
                        en: 'Something that needs the sun less:',
                      })
                }
              </p>
              ${indoors.map(
                (id) =>
                  html`<div class="row">
                    <button class="place" data-place=${id} @click=${() => ctx.showPlace(id)}>
                      ${thumb(ctx, id)}<b>${this.#name(id)}</b>
                    </button>
                    <button
                      class="button"
                      @click=${() => {
                        const index = this.#index(trip, day);
                        const stop = plan.stops[day.stop!]!;
                        const cleared = { ...stop, trips: stop.trips.with(index, []) };
                        const without = { ...plan, stops: plan.stops.with(day.stop!, cleared) };
                        ctx.edit(
                          addTrip(ctx.world, query, without, day.stop!, id, index),
                          t({
                            es: `Cambiaste por ${this.#name(id)}`,
                            en: `Changed to ${this.#name(id)}`,
                          }),
                        );
                      }}
                    >
                      ${t({ es: 'Cambiar', en: 'Change' })}
                    </button>
                  </div>`,
              )}`
          : nothing
      }
      ${
        !swap && !indoors.length
          ? html`<p>
              ${t({
                es: 'No vemos un día mejor ni algo bajo techo cerca. Llevá piloto y preguntá por el camino antes de salir.',
                en: 'We see no better day, nor anything indoors nearby. Take a raincoat and ask about the road before you go.',
              })}
            </p>`
          : nothing
      }
    </section>`;
  }

  #fuel(day: Day) {
    const fuel = this.ctx.fuel.get(day.date);
    if (!fuel || !(fuel.stops.length || fuel.short.length || fuel.gaps.length)) return nothing;
    return html`<section class="card ${fuel.short.length ? 'careful' : ''}">
      <h3>${icon('fuel', 20)}${t({ es: 'Combustible', en: 'Fuel' })}</h3>
      <ul>
        ${fuelNotes(this.ctx, fuel)}
      </ul>
    </section>`;
  }

  #tonight(trip: Trip, day: Day) {
    const { ctx } = this;
    if (!day.sleep) return nothing;
    const id = day.sleep;
    const note = trip.notes[id];
    const link = note?.contact ? contactLink(note.contact) : null;
    return html`<section class="card">
      <h3>${icon('bed', 20)}${t({ es: 'Esta noche', en: 'Tonight' })}</h3>
      <p>
        <b>${note?.stay ?? this.#name(id)}</b>${note?.stay ? ` · ${this.#name(id)}` : ''}<br />
        ${note?.ref ? html`${t({ es: 'Reserva', en: 'Booking' })}: ${note.ref}<br />` : nothing}
        ${note?.contact && !link ? html`${note.contact}<br />` : nothing}
        ${note?.text ? html`<span class="text">${note.text}</span>` : nothing}
        ${
          note?.booked
            ? nothing
            : html`<span class="small muted"
                >${t({ es: 'Sin marcar como reservado.', en: 'Not marked as booked.' })}</span
              >`
        }
      </p>
      <div class="actions">
        ${
          link
            ? html`<a class="button" href=${link} target="_blank" rel="noopener"
                >${icon('out', 18)}${link.startsWith('tel:') ? t({ es: 'Llamar', en: 'Call' }) : t({ es: 'Abrir el link', en: 'Open the link' })}</a
              >`
            : nothing
        }
        <button class="button" @click=${() => ctx.showPlace(id)}>
          ${icon('edit', 18)}${t({ es: 'Reserva y notas', en: 'Booking and notes' })}
        </button>
      </div>
    </section>`;
  }

  #next(day: Day | undefined) {
    if (!day) return nothing;
    const { ctx } = this;
    const trip = ctx.trip!;
    const to =
      day.leg === undefined ? undefined : legsOf(ctx.world, trip.query, trip.plan)[day.leg]!;
    const what = to
      ? `${this.#name(to.from)} → ${this.#name(to.to)}, ${hours(to.hours)}`
      : day.trip
        ? list(day.trip.map(this.#name))
        : t({ es: 'día libre', en: 'a free day' });
    const fill = ctx.fuel.get(day.date)?.stops.some((s) => s.km < 8);
    return html`<section class="card">
      <button class="place" @click=${() => this.#to(day.date)}>
        <span class="grow"
          ><span class="small muted">${t({ es: 'Al día siguiente', en: 'The next day' })}</span
          ><br /><b>${what}</b>${
            fill
              ? html`<br /><span class="small"
                    >${t({ es: 'Conviene dejar el tanque lleno hoy.', en: 'Better leave the tank full today.' })}</span
                  >`
              : nothing
          }</span
        >
        ${icon('next', 18)}
      </button>
    </section>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'today-view': TodayView;
  }
}
