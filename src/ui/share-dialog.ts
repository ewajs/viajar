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

/**
 * @component Taking a trip elsewhere: its link, for someone else, or its roads, for Google Maps
 * or Waze. Bookings and prices stay out of the link unless asked, every time, so nobody sends a
 * booking code without meaning to. `open(trip)` shows it.
 *
 * Fires `share` (detail: the trip and `all`, whether everything goes).
 */
@customElement('share-dialog')
export class ShareDialog extends ViajarElement {
  @query('dialog') private dialog!: HTMLDialogElement;
  @state() private trip: Trip | null = null;
  @state() private all = false;

  static override styles = [
    shared,
    dialogStyles(),
    css`
      .box {
        display: grid;
        gap: 14px;
        padding-top: 20px;
      }
      .drives {
        display: grid;
        gap: 10px;
        border-top: 1px solid var(--color-line);
        padding-top: 14px;
      }
      .drives h3 {
        margin: 0;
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
    this.trip = trip;
    this.all = false;
    await this.updateComplete;
    this.dialog.showModal();
  }

  override render() {
    const { trip } = this;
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
              <button
                class="button primary wide"
                @click=${() => {
                  this.dialog.close();
                  this.dispatchEvent(new CustomEvent('share', { detail: { trip, all: this.all } }));
                }}
              >
                ${icon('share', 18)}${t({ es: 'Mandar el link', en: 'Send the link' })}
              </button>
              ${this.#drives(trip)}
            </div>`
          : nothing
      }
    </dialog>`;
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
    return html`<div class="drives">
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
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'share-dialog': ShareDialog;
  }
}
