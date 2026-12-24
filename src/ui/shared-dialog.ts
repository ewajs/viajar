import { css, html, nothing } from 'lit';
import { customElement, query, state } from 'lit/decorators.js';
import { nightsBetween } from '../core/dates.ts';
import type { SharedTrip } from '../core/share.ts';
import { t } from '../i18n/i18n.ts';
import { placeIn, shared, ViajarElement } from './base.ts';
import { nights, range } from './format.ts';
import { icon } from './icons.ts';
import { thumb } from './parts.ts';
import { dialogStyles } from './settings-dialog.ts';

/**
 * @component A trip that arrived in a link: what it is, and whether to keep it. Keeping it adds
 * it to the others. `open(trip)` shows it.
 */
@customElement('shared-dialog')
export class SharedDialog extends ViajarElement {
  @query('dialog') private dialog!: HTMLDialogElement;
  @state() private trip: SharedTrip | null = null;

  static override styles = [
    shared,
    dialogStyles(),
    css`
      li {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 5px 0;
      }
      .thumb {
        width: 48px;
        height: 48px;
      }
      .box {
        display: grid;
        gap: 12px;
        padding-top: 20px;
      }
    `,
  ];

  async open(trip: SharedTrip) {
    this.trip = trip;
    await this.updateComplete;
    this.dialog.showModal();
  }

  override render() {
    const { trip, ctx } = this;
    return html`<dialog aria-labelledby="title">
      ${
        trip
          ? html`<div class="box">
              <div>
                <p class="muted small">
                  ${t({ es: 'Te compartieron un viaje', en: 'Someone shared a trip with you' })}
                </p>
                <h2 id="title">${trip.name}</h2>
                <p class="muted">
                  ${range(trip.query.start, trip.query.end)} ·
                  ${nights(nightsBetween(trip.query.start, trip.query.end))}
                </p>
              </div>
              <ul>
                ${trip.plan.stops
                  .filter((s) => !s.overnight)
                  .map(
                    (s) =>
                      html`<li>
                        ${thumb(ctx, s.id)}<span
                          ><b>${t(placeIn(ctx, s.id).name)}</b><br /><span class="small muted"
                            >${nights(s.nights)}</span
                          ></span
                        >
                      </li>`,
                  )}
              </ul>
              ${
                ctx.state.trips.length
                  ? html`<p class="small muted">
                      ${t({ es: 'Se suma a tus viajes: no toca los que ya tenés.', en: 'It’s added to your trips: yours stay as they are.' })}
                    </p>`
                  : nothing
              }
              <button
                class="button primary wide"
                @click=${() => {
                  this.dialog.close();
                  ctx.addTrip(trip);
                }}
              >
                ${icon('download', 18)}${t({ es: 'Guardar y abrir', en: 'Save and open' })}
              </button>
              <button class="button quiet wide" @click=${() => this.dialog.close()}>
                ${t({ es: 'Ahora no', en: 'Not now' })}
              </button>
            </div>`
          : nothing
      }
    </dialog>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'shared-dialog': SharedDialog;
  }
}
