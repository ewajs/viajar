import { css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { withRests } from '../core/car.ts';
import { nearby, type Nearby, type NearPlace } from '../core/nearby.ts';
import { legsOf } from '../core/planner/read.ts';
import { fitOf } from '../core/planner/world.ts';
import type { LatLng } from '../core/providers.ts';
import { sunOn } from '../core/sky.ts';
import { t } from '../i18n/i18n.ts';
import { placeIn, shared, ViajarElement } from './base.ts';
import { clock, hours, km } from './format.ts';
import { icon } from './icons.ts';
import { googleMapsTo, wazeTo } from './navigation.ts';
import { thumb, why } from './parts.ts';

/** Where the phone is, or why it isn't known yet. */
export type Whereabouts = LatLng | 'looking' | 'denied' | 'unavailable';

/** A stretch without fuel this long is worth saying before it starts, in km. */
const DRY_KM = 80;

/**
 * @component What's ahead on the road: how much is left, the next fuel, towns and sights. With no
 * trip open, or off its roads, what's around.
 *
 * Properties: `at`, where the phone is.
 */
@customElement('near-view')
export class NearView extends ViajarElement {
  @property({ attribute: false }) at: Whereabouts = 'looking';
  /** The drive the traveller says it is; `null` lets us guess. */
  @state() private chosen: number | null = null;

  static override styles = [
    shared,
    css`
      :host {
        padding: 4px 16px 28px;
      }
      .wait {
        display: grid;
        justify-items: center;
        gap: 12px;
        padding: 32px 12px;
        text-align: center;
      }
      .drive {
        display: grid;
        gap: 6px;
        padding: 14px;
      }
      .drive b {
        font: 700 1.3rem var(--font-display);
      }
      select {
        width: 100%;
        height: 44px;
        margin-top: 4px;
        border: 1px solid var(--color-line);
        border-radius: var(--radius-small);
        padding: 0 10px;
        background: var(--color-surface);
        color: var(--color-text);
        font: 500 1rem var(--font-ui);
      }
      .fuel {
        display: flex;
        align-items: center;
        gap: 14px;
        margin-top: 10px;
        padding: 12px 14px;
      }
      .fuel .icon {
        color: var(--color-accent-strong);
      }
      .fuel.dry {
        border-color: transparent;
        background: var(--color-warn-soft);
      }
      .fuel.dry .icon {
        color: var(--color-warn);
      }
      h3 {
        margin: 18px 0 2px;
      }
      li button {
        display: flex;
        align-items: center;
        gap: 12px;
        width: 100%;
        min-height: 48px;
        border: 0;
        border-bottom: 1px solid var(--color-line);
        padding: 8px 0;
        background: none;
        text-align: left;
      }
      li .thumb {
        width: 56px;
        height: 48px;
      }
      li .far {
        flex: none;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      }
      .foot {
        margin-top: 16px;
      }
    `,
  ];

  override render() {
    const { ctx, at } = this;
    const stations = ctx.stations?.filter((s) => ctx.car.fuel === 'liquid' || s.cng) ?? null;
    if (typeof at === 'string') return this.#wait(at);
    const near = nearby(
      ctx.world,
      at,
      stations ?? [],
      ctx.trip,
      ctx.today,
      this.chosen ?? undefined,
    );
    return html`${this.#drive(near)} ${stations ? this.#fuel(near) : nothing}
      ${this.#list(
        near,
        near.towns,
        near.drive
          ? t({ es: 'Próximos pueblos', en: 'Next towns' })
          : t({ es: 'Pueblos cerca', en: 'Towns nearby' }),
        false,
      )}
      ${this.#list(
        near,
        near.sights,
        near.drive
          ? t({ es: 'Para ver más adelante', en: 'To see ahead' })
          : t({ es: 'Para ver cerca', en: 'To see nearby' }),
        true,
      )}
      <p class="small muted foot">
        ${t({
          es: 'Distancias aproximadas. Las estaciones salen de OpenStreetMap: puede faltar alguna, o haber cerrado. Tu posición no se guarda ni se manda; el mapa solo pide la zona que estás viendo.',
          en: 'Distances are approximate. Stations come from OpenStreetMap: one may be missing, or have closed. Your position isn’t stored or sent; the map only asks for the area you’re looking at.',
        })}
      </p>`;
  }

  #wait(why: 'looking' | 'denied' | 'unavailable') {
    const text = {
      looking: t({ es: 'Buscando tu posición…', en: 'Finding where you are…' }),
      denied: t({
        es: 'Viajar no tiene permiso para ver tu ubicación. Dáselo en los ajustes del teléfono o del navegador y volvé a tocar el botón de ubicación en el mapa.',
        en: 'Viajar isn’t allowed to see your location. Allow it in your phone’s or browser’s settings, then tap the location button on the map again.',
      }),
      unavailable: t({
        es: 'No pudimos encontrar tu posición. Probá a cielo abierto.',
        en: 'We couldn’t find where you are. Try under open sky.',
      }),
    }[why];
    return html`<div class="wait" role="status">
      ${icon('locate', 40)}
      <p>${text}</p>
    </div>`;
  }

  #drive({ drive }: Nearby) {
    const { ctx } = this;
    const { trip } = ctx;
    if (!trip) return nothing;
    const name = (id: string) => t(placeIn(ctx, id).name);
    const legs = legsOf(ctx.world, trip.query, trip.plan);
    const pick = html`<label class="small muted"
      >${t({ es: '¿Es otro tramo?', en: 'Another drive?' })}
      <select
        @change=${(e: Event) => {
          const { value } = e.target as HTMLSelectElement;
          this.chosen = value === '' ? null : Number(value);
        }}
      >
        <option value="" .selected=${live(this.chosen === null)}>
          ${t({ es: 'Automático', en: 'Automatic' })}
        </option>
        ${legs.map(
          (leg, i) =>
            html`<option value=${i} .selected=${live(this.chosen === i)}>
              ${name(leg.from)} → ${name(leg.to)}
            </option>`,
        )}
      </select>
    </label>`;
    if (!drive)
      return html`<div class="card drive">
        <p>
          ${t({
            es: 'No estás sobre ninguno de los tramos de tu viaje. Esto es lo que hay alrededor.',
            en: 'You’re not on any of your trip’s drives. This is what’s around you.',
          })}
        </p>
      </div>`;
    const { leg, leftKm, leftHours } = drive;
    // Argentina keeps UTC-3 all year.
    const now = (((Date.now() / 3_600_000 - 3) % 24) + 24) % 24;
    const arrival = now + withRests(leftHours, ctx.habits);
    const sunset = sunOn(ctx.today, placeIn(ctx, leg.to).pos)?.set;
    const dark = sunset !== undefined && arrival > sunset;
    return html`<div class="card drive">
      <p class="small muted">${t({ es: 'Rumbo a', en: 'On the way to' })}</p>
      <h2>${name(leg.to)}</h2>
      <p>
        <b>${hours(leftHours)}</b>
        <span class="muted">· ${t({ es: `faltan ${km(leftKm)}`, en: `${km(leftKm)} to go` })}</span>
      </p>
      <p class="small ${dark ? '' : 'muted'}">
        ${t({ es: `Con descansos, llegás a eso de las ${clock(arrival % 24)}`, en: `With rests, you arrive around ${clock(arrival % 24)}` })}${
          sunset === undefined
            ? '.'
            : dark
              ? t({
                  es: `, ya de noche: el sol se pone a las ${clock(sunset)}.`,
                  en: `, after dark: the sun sets at ${clock(sunset)}.`,
                })
              : t({
                  es: `, con luz: el sol se pone a las ${clock(sunset)}.`,
                  en: `, in daylight: the sun sets at ${clock(sunset)}.`,
                })
        }
      </p>
      <div class="row">
        <a
          class="button grow"
          href=${googleMapsTo(ctx.world, leg.via[0] ?? leg.to)}
          target="_blank"
          rel="noopener"
          >Google Maps</a
        >
        <a
          class="button grow"
          href=${wazeTo(ctx.world, leg.via[0] ?? leg.to)}
          target="_blank"
          rel="noopener"
          >Waze</a
        >
      </div>
      ${legs.length > 1 ? pick : nothing}
    </div>`;
  }

  #fuel({ drive, fuel }: Nearby) {
    const { ctx } = this;
    const [first, second] = fuel;
    if (first === undefined)
      return drive && drive.leftKm > 5
        ? html`<p class="card fuel dry">
            ${icon('fuel', 26)}<span
              >${t({
                es: `No conocemos más estaciones hasta el final del tramo: ${km(drive.leftKm)}.`,
                en: `We know of no more stations until the end of the drive: ${km(drive.leftKm)}.`,
              })}</span
            >
          </p>`
        : nothing;
    // From the next station to the one after, or to the end of the drive.
    const [next, after] = [first.km, second?.km];
    const gap = drive ? (after ?? drive.leftKm) - next : 0;
    const dry = next > DRY_KM || gap > DRY_KM;
    return html`<div class="card fuel ${dry ? 'dry' : ''}">
      ${icon('fuel', 26)}<span
        ><b
          >${
            ctx.car.fuel === 'cng'
              ? t({ es: `GNC a ${km(next)}`, en: `CNG in ${km(next)}` })
              : t({ es: `Nafta a ${km(next)}`, en: `Fuel in ${km(next)}` })
          }${first.station.brand ? ` · ${first.station.brand}` : ''}</b
        ><br /><span class="small"
          >${
            gap > DRY_KM
              ? t({
                  es: `Cargá ahí: después no hay por ${km(gap)}.`,
                  en: `Fill up there: then there’s none for ${km(gap)}.`,
                })
              : drive && after !== undefined
                ? t({ es: `La siguiente, a ${km(after)}.`, en: `The one after, in ${km(after)}.` })
                : ''
          }</span
        ></span
      >
      <button class="button quiet" @click=${() => ctx.showStation(first.station)}>
        ${t({ es: 'Ir', en: 'Go' })}
      </button>
    </div>`;
  }

  #list({ drive }: Nearby, places: readonly NearPlace[], title: string, pictures: boolean) {
    const { ctx } = this;
    if (!places.length) return nothing;
    return html`<h3>${title}</h3>
      <ul>
        ${places.map(
          ({ id, km: far, aside }) =>
            html`<li>
              <button @click=${() => ctx.showPlace(id)}>
                ${pictures ? thumb(ctx, id) : nothing}
                <span class="grow">
                  <b>${t(placeIn(ctx, id).name)}</b>
                  ${
                    drive && aside >= 3
                      ? html`<span class="small muted"
                          >·
                          ${t({ es: `a ${km(aside)} de la ruta`, en: `${km(aside)} off the road` })}</span
                        >`
                      : nothing
                  }
                  ${
                    pictures
                      ? html`<br /><span class="small muted"
                            >${why(fitOf(placeIn(ctx, id), ctx.query))}</span
                          >`
                      : nothing
                  }
                </span>
                <span class="far">${km(far)}</span>
              </button>
            </li>`,
        )}
      </ul>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'near-view': NearView;
  }
}
