import { css, html, nothing } from 'lit';
import { customElement, query, state } from 'lit/decorators.js';
import type { Station } from '../core/stations.ts';
import { t } from '../i18n/i18n.ts';
import { shared, ViajarElement } from './base.ts';
import { icon } from './icons.ts';
import { closeOutside, dialogStyles } from './settings-dialog.ts';

/** @component One fuel station, and how to get there. `open(station)` shows it. */
@customElement('station-dialog')
export class StationDialog extends ViajarElement {
  @query('dialog') private dialog!: HTMLDialogElement;
  @state() private station: Station | null = null;

  static override styles = [
    shared,
    dialogStyles(),
    css`
      .box {
        display: grid;
        gap: 12px;
      }
    `,
  ];

  async open(station: Station) {
    this.station = station;
    await this.updateComplete;
    this.dialog.showModal();
  }

  override render() {
    const { station } = this;
    const at = station?.pos.join(',') ?? '';
    return html`<dialog @click=${closeOutside} aria-labelledby="title">
      ${
        station
          ? html`<div class="box">
              <header>
                <h2 id="title">
                  ${station.brand || t({ es: 'Estación de servicio', en: 'Fuel station' })}
                </h2>
                <button
                  class="icon-button"
                  aria-label=${t({ es: 'Cerrar', en: 'Close' })}
                  @click=${() => this.dialog.close()}
                >
                  ${icon('close')}
                </button>
              </header>
              ${
                station.cng
                  ? html`<p>${t({ es: 'También vende GNC.', en: 'It sells CNG too.' })}</p>`
                  : nothing
              }
              <div class="row">
                <a
                  class="button grow"
                  href="https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${at}"
                  target="_blank"
                  rel="noopener"
                  >Google Maps</a
                >
                <a
                  class="button grow"
                  href="https://www.waze.com/ul?ll=${encodeURIComponent(at)}&navigate=yes"
                  target="_blank"
                  rel="noopener"
                  >Waze</a
                >
              </div>
              <p class="small muted">
                ${t({
                  es: 'Datos de OpenStreetMap: puede haber cerrado o cambiado de marca.',
                  en: 'From OpenStreetMap: it may have closed or changed brand.',
                })}
              </p>
            </div>`
          : nothing
      }
    </dialog>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'station-dialog': StationDialog;
  }
}
