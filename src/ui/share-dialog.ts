import { css, html, nothing } from 'lit';
import { customElement, query, state } from 'lit/decorators.js';
import { hasNotebook } from '../core/notebook.ts';
import type { Trip } from '../core/trip.ts';
import { t } from '../i18n/i18n.ts';
import { placeIn, shared, ViajarElement } from './base.ts';
import { day } from './format.ts';
import { icon } from './icons.ts';
import { googleMapsLeg, googleMapsLink, stretchesOf, wazeTo } from './navigation.ts';
import { closeOutside, dialogStyles } from './settings-dialog.ts';

/** The trip they plan together, a copy (only the plan, or bookings and costs too), or no more. */
export type Sharing = 'together' | 'plan' | 'all' | 'stop';

/**
 * @component Taking a trip elsewhere: planning it with someone, sending them a copy, or its roads,
 * for Google Maps or Waze. Bookings and prices stay out of a copy unless asked, every time, so
 * nobody sends a booking code without meaning to. `open(trip)` shows it.
 *
 * Fires `share` (detail: the trip and `how`).
 */
@customElement('share-dialog')
export class ShareDialog extends ViajarElement {
  @query('dialog') private dialog!: HTMLDialogElement;
  @state() private tripId: string | null = null;
  @state() private all = false;
  /** Getting it up there, or why it couldn't be. */
  @state() private starting: 'no' | 'yes' | 'failed' = 'no';

  static override styles = [
    shared,
    dialogStyles(),
    css`
      .box {
        display: grid;
        gap: 14px;
        padding-top: 20px;
      }
      section {
        display: grid;
        gap: 10px;
      }
      section + section {
        border-top: 1px solid var(--color-line);
        padding-top: 14px;
      }
      h3 {
        margin: 0;
      }
      .state {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      li {
        display: flex;
        align-items: center;
        gap: 8px;
        border-top: 1px solid var(--color-line);
        padding: 8px 0;
      }
      li .chip {
        color: var(--color-accent-strong);
        font-weight: 600;
        text-decoration: none;
      }
      label {
        display: flex;
        align-items: center;
        gap: 12px;
        min-height: 48px;
      }
      input {
        width: 22px;
        height: 22px;
        accent-color: var(--color-accent-strong);
      }
    `,
  ];

  async open(trip: Trip) {
    this.tripId = trip.id;
    this.all = false;
    this.starting = 'no';
    await this.updateComplete;
    this.dialog.showModal();
  }

  #send(trip: Trip, how: Sharing) {
    this.dialog.close();
    this.dispatchEvent(new CustomEvent('share', { detail: { trip, how } }));
  }

  async #start(trip: Trip) {
    this.starting = 'yes';
    this.starting = (await this.ctx.planTogether(trip)) ? 'no' : 'failed';
  }

  override render() {
    const trip = this.ctx.state.trips.find((x) => x.id === this.tripId);
    return html`<dialog @click=${closeOutside} aria-labelledby="title">
      ${
        trip
          ? html`<div class="box">
              <header>
                <h2 id="title">${trip.name}</h2>
                <button
                  class="icon-button"
                  aria-label=${t({ es: 'Cerrar', en: 'Close' })}
                  @click=${() => this.dialog.close()}
                >
                  ${icon('close')}
                </button>
              </header>
              ${this.#together(trip)} ${this.#copy(trip)} ${this.#drives(trip)}
            </div>`
          : nothing
      }
    </dialog>`;
  }

  /** The same trip on more than one phone. */
  #together(trip: Trip) {
    const heading = html`<h3>${t({ es: 'Planear juntos', en: 'Plan together' })}</h3>`;
    if (!trip.together || this.starting === 'yes')
      return html`<section>
        ${heading}
        <p class="small muted">
          ${t({
            es: 'Todos ven y cambian este mismo viaje, con sus reservas, notas y gastos. Se guarda cifrado: solo lo puede leer quien tenga el link.',
            en: 'Everyone sees and changes this same trip, with its bookings, notes and costs. It’s stored encrypted: only those with the link can read it.',
          })}
        </p>
        <button
          class="button primary wide"
          ?disabled=${this.starting === 'yes'}
          @click=${() => this.#start(trip)}
        >
          ${icon('people', 18)}${
            this.starting === 'yes'
              ? t({ es: 'Un momento…', en: 'One moment…' })
              : t({ es: 'Empezar a planear juntos', en: 'Start planning together' })
          }
        </button>
        <p class="small" role="status">
          ${
            this.starting === 'failed'
              ? t({
                  es: 'No nos pudimos conectar. Probá de nuevo cuando tengas señal.',
                  en: 'We couldn’t connect. Try again when you have signal.',
                })
              : nothing
          }
        </p>
      </section>`;
    const how = this.ctx.synced(trip.id);
    return html`<section>
      ${heading}
      <p class="state small" role="status">
        ${icon(how === 'old' || how === 'waiting' ? 'info' : 'check', 18)}
        <span
          >${
            how === 'old'
              ? t({
                  es: 'Alguien tiene una versión más nueva de Viajar. Cerrá la app y volvé a abrirla para ver sus cambios y mandar los tuyos.',
                  en: 'Someone has a newer version of Viajar. Close the app and open it again to see their changes and send yours.',
                })
              : how === 'waiting'
                ? t({
                    es: 'Sin conexión. Podés seguir: los cambios se juntan cuando vuelva la señal.',
                    en: 'No connection. Carry on: the changes will be put together when there’s signal.',
                  })
                : t({
                    es: 'Listo: lo que cambie cada uno les llega a los demás.',
                    en: 'All set: what each of you changes reaches the others.',
                  })
          }</span
        >
      </p>
      <button class="button primary wide" @click=${() => this.#send(trip, 'together')}>
        ${icon('share', 18)}${t({ es: 'Mandar la invitación', en: 'Send the invitation' })}
      </button>
      <p class="small muted">
        ${t({
          es: 'Quien tenga este link puede cambiar el viaje: mandalo solo a quien viaja con vos.',
          en: 'Anyone with this link can change the trip: only send it to those travelling with you.',
        })}
      </p>
      <button class="button quiet" @click=${() => this.#send(trip, 'stop')}>
        ${t({ es: 'Seguir por mi cuenta', en: 'Carry on by myself' })}
      </button>
    </section>`;
  }

  /** One of their own for whoever gets it. */
  #copy(trip: Trip) {
    return html`<section>
      <h3>${t({ es: 'Mandar una copia', en: 'Send a copy' })}</h3>
      <p class="small muted">
        ${t({
          es: 'Quien la reciba tiene la suya: lo que cambie no toca este viaje.',
          en: 'Whoever gets it has their own: what they change doesn’t touch this trip.',
        })}
      </p>
      ${
        hasNotebook(trip.notes, trip.budget)
          ? html`<label>
              <input
                type="checkbox"
                .checked=${this.all}
                @change=${(e: Event) => (this.all = (e.target as HTMLInputElement).checked)}
              />
              <span
                >${t({ es: 'Incluir mis reservas, notas y gastos', en: 'Include my bookings, notes and costs' })}<br /><span
                  class="small muted"
                  >${t({
                    es: 'Quien tenga el link los va a poder ver.',
                    en: 'Anyone with the link will be able to see them.',
                  })}</span
                ></span
              >
            </label>`
          : nothing
      }
      <button class="button wide" @click=${() => this.#send(trip, this.all ? 'all' : 'plan')}>
        ${icon('copy', 18)}${t({ es: 'Mandar el link', en: 'Send the link' })}
      </button>
    </section>`;
  }

  /** Every drive, day by day, for the car's navigator. */
  #drives(trip: Trip) {
    const { world } = this.ctx;
    const { query, plan } = trip;
    const drives = stretchesOf(world, query, plan);
    if (!drives.length) return nothing;
    const name = (id: string) => t(placeIn(this.ctx, id).name);
    const link = (href: string, app: string, to: string) =>
      html`<a class="chip" href=${href} target="_blank" rel="noopener" aria-label="${app}: ${to}"
        >${app}</a
      >`;
    return html`<section>
      <h3>${t({ es: 'Abrir en el navegador del auto', en: 'Open in your navigator' })}</h3>
      <a
        class="button wide"
        href=${googleMapsLink(world, query, plan)}
        target="_blank"
        rel="noopener"
        >${icon('route', 18)}${t({ es: 'Todo el viaje en Google Maps', en: 'The whole trip in Google Maps' })}</a
      >
      <p class="small muted">
        ${t({
          es: 'Waze lleva a un solo destino por vez, y siempre desde donde estás.',
          en: 'Waze goes to one destination at a time, always from where you are.',
        })}
      </p>
      <ul>
        ${drives.map(
          ({ date, from, to }) =>
            html`<li>
              <span class="grow"
                ><span class="small muted">${day(date)}</span><br />${name(from)} →
                <b>${name(to)}</b></span
              >
              ${link(googleMapsLeg(world, [from, to]), 'Maps', name(to))}
              ${link(wazeTo(world, to), 'Waze', name(to))}
            </li>`,
        )}
      </ul>
    </section>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'share-dialog': ShareDialog;
  }
}
