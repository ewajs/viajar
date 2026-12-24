import { css, html, nothing } from 'lit';
import { customElement, query, state } from 'lit/decorators.js';
import type { Trip } from '../core/trip.ts';
import { t } from '../i18n/i18n.ts';
import { shared, ViajarElement } from './base.ts';
import { icon } from './icons.ts';
import { closeOutside, dialogStyles } from './settings-dialog.ts';

/**
 * @component Before sharing a trip with bookings or prices in it: whether those go too. Off
 * every time, so nobody sends a booking code without meaning to. `open(trip)` shows it.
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
              <h2 id="title">${t({ es: `Compartir ${trip.name}`, en: `Share ${trip.name}` })}</h2>
              <label>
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
              </label>
              <button
                class="button primary wide"
                @click=${() => {
                  this.dialog.close();
                  this.dispatchEvent(new CustomEvent('share', { detail: { trip, all: this.all } }));
                }}
              >
                ${icon('share', 18)}${t({ es: 'Compartir', en: 'Share' })}
              </button>
              <button class="button quiet wide" @click=${() => this.dialog.close()}>
                ${t({ es: 'Cancelar', en: 'Cancel' })}
              </button>
            </div>`
          : nothing
      }
    </dialog>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'share-dialog': ShareDialog;
  }
}
