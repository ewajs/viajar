import { css, html, nothing } from 'lit';
import { customElement, query, state } from 'lit/decorators.js';
import { nightsBetween } from '../core/dates.ts';
import type { SharedTrip } from '../core/share.ts';
import type { Trip } from '../core/trip.ts';
import { t } from '../i18n/i18n.ts';
import { placeIn, shared, ViajarElement } from './base.ts';
import { nights, range } from './format.ts';
import { icon } from './icons.ts';
import { thumb } from './parts.ts';
import { dialogStyles } from './settings-dialog.ts';

/** A copy, or with `together`, the way into the trip itself. */
type Incoming = SharedTrip & Pick<Trip, 'together'>;

/** Whether this is the installed app and not a browser's tab. */
const installed = () => matchMedia('(display-mode: standalone)').matches;

/**
 * @component A trip that arrived in a link: what it is, and whether to keep it, or to join in when
 * it's planned together. Either way it's added to the others. `open(trip)` shows it.
 *
 * Fires `copy-link` (detail: the trip), to take it to the installed app.
 */
@customElement('shared-dialog')
export class SharedDialog extends ViajarElement {
  @query('dialog') private dialog!: HTMLDialogElement;
  @state() private trip: Incoming | null = null;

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
      .app {
        display: grid;
        gap: 8px;
        border-top: 1px solid var(--color-line);
        padding-top: 12px;
      }
      .box {
        display: grid;
        gap: 12px;
        padding-top: 20px;
      }
    `,
  ];

  async open(trip: Incoming) {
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
                  ${
                    trip.together
                      ? t({
                          es: 'Te invitaron a planear un viaje',
                          en: 'You’re invited to plan a trip',
                        })
                      : t({ es: 'Te compartieron un viaje', en: 'Someone shared a trip with you' })
                  }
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
                trip.together
                  ? html`<p class="small muted">
                      ${t({
                        es: 'Es el mismo viaje para todos: lo que cambies les llega a los demás, y lo de ellos a vos.',
                        en: 'It’s the same trip for everyone: what you change reaches the others, and theirs reaches you.',
                      })}
                    </p>`
                  : nothing
              }
              ${
                ctx.state.trips.length && !trip.together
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
                ${
                  trip.together
                    ? html`${icon('people', 18)}${t({ es: 'Planear juntos', en: 'Plan together' })}`
                    : html`${icon('download', 18)}${t({ es: 'Guardar y abrir', en: 'Save and open' })}`
                }
              </button>
              ${
                installed()
                  ? nothing
                  : html`<div class="app">
                      <p class="small muted">
                        ${t({
                          es: '¿Tenés Viajar instalada? Copiá el link y, en la app, tocá Abrir un link.',
                          en: 'Is Viajar installed? Copy the link and, in the app, tap Open a link.',
                        })}
                      </p>
                      <button
                        class="button wide"
                        @click=${() =>
                          this.dispatchEvent(
                            new CustomEvent<Incoming>('copy-link', { detail: trip }),
                          )}
                      >
                        ${icon('copy', 18)}${t({ es: 'Copiar el link para la app', en: 'Copy the link for the app' })}
                      </button>
                    </div>`
              }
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
