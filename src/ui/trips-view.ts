import { css, html, nothing } from 'lit';
import { customElement } from 'lit/decorators.js';
import { nightsBetween } from '../core/dates.ts';
import type { Trip } from '../core/trip.ts';
import { t } from '../i18n/i18n.ts';
import { placeIn, shared, ViajarElement } from './base.ts';
import { list, nights, range } from './format.ts';
import { icon } from './icons.ts';
import { BASE, thumb } from './parts.ts';

/**
 * @component The first screen: the trips saved on this device, and how to start another.
 * Fires `try-example`, `paste-link` and `delete-trip`.
 */
@customElement('trips-view')
export class TripsView extends ViajarElement {
  static override styles = [
    shared,
    css`
      :host {
        padding: 20px 16px 32px;
      }
      .cover {
        position: relative;
        margin: -20px -16px 16px;
      }
      .cover img {
        display: block;
        width: 100%;
        height: min(38vh, 340px);
        object-fit: cover;
      }
      .cover figcaption {
        position: absolute;
        right: 0;
        bottom: 0;
        padding: 3px 10px;
        background: rgb(0 0 0 / 0.5);
        color: #fff;
        font-size: 0.72rem;
      }
      .cover a {
        color: inherit;
      }
      .hero {
        display: grid;
        gap: 12px;
        padding: 8px 4px 20px;
      }
      .hero h1 {
        font-size: 2rem;
        letter-spacing: -0.01em;
      }
      .hero .button {
        justify-self: start;
      }
      li {
        display: flex;
        align-items: center;
        margin-top: 10px;
        overflow: hidden;
      }
      .where {
        padding: 14px 6px 0;
      }
      .open {
        display: flex;
        flex: 1;
        align-items: center;
        gap: 12px;
        min-width: 0;
        border: 0;
        padding: 10px;
        background: none;
        text-align: left;
      }
      .open div {
        min-width: 0;
      }
      .name {
        display: block;
        overflow: hidden;
        font: 700 1.05rem/1.3 var(--font-display);
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .together {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .icon-button {
        border: 0;
        background: none;
        color: var(--color-muted);
      }
    `,
  ];

  override render() {
    const { trips } = this.ctx.state;
    return html`
      ${trips.length ? nothing : this.#cover()}
      <div class="hero">
        <h1>
          ${
            trips.length
              ? t({ es: 'Tus viajes', en: 'Your trips' })
              : t({ es: 'Armá tu viaje en auto', en: 'Plan your road trip' })
          }
        </h1>
        ${
          trips.length
            ? nothing
            : html`<p class="muted">
                ${t({
                  es: 'Decinos cuándo, por dónde y cuánto querés manejar. Te proponemos dónde parar, cuántas noches y qué hacer cerca, y lo ajustás a tu gusto.',
                  en: 'Tell us when, where and how much you want to drive. We’ll suggest where to stop, for how many nights and what to do nearby, and you make it yours.',
                })}
              </p>`
        }
        <div class="chips">
          <button class="button primary" @click=${() => this.ctx.startTrip()}>
            ${icon('plus')}${t({ es: 'Nuevo viaje', en: 'New trip' })}
          </button>
          <button class="button" @click=${() => this.ctx.go({ name: 'explore' })}>
            ${icon('map')}${t({ es: 'Explorar el mapa', en: 'Explore the map' })}
          </button>
          <button class="button" @click=${() => this.dispatchEvent(new Event('paste-link'))}>
            ${icon('download')}${t({ es: 'Abrir un link', en: 'Open a link' })}
          </button>
          ${
            trips.length
              ? nothing
              : html`<button
                  class="button"
                  @click=${() => this.dispatchEvent(new Event('try-example'))}
                >
                  ${t({ es: 'Ver un ejemplo', en: 'See an example' })}
                </button>`
          }
        </div>
      </div>
      <ul>
        ${trips.map((trip) => this.#trip(trip))}
      </ul>
      ${
        trips.length
          ? html`<p class="small muted where">
              ${t({
                es: 'Se guardan solos, y solo en este dispositivo. Borrar los datos del navegador los borra: para tener una copia, mandate el link a vos.',
                en: 'They save themselves, on this device only. Clearing the browser’s data deletes them: to keep a copy, share the link with yourself.',
              })}
              ${
                trips.some((x) => x.together)
                  ? t({
                      es: 'Los que planean juntos están, además, cifrados en nuestro servidor.',
                      en: 'Those you plan together are also on our server, encrypted.',
                    })
                  : nothing
              }
            </p>`
          : nothing
      }
    `;
  }

  /** The best known places have the pictures one recognises; a different one each day. */
  get #coverId(): string | undefined {
    const { ctx } = this;
    const known = [...ctx.popularity]
      .filter(([id]) => ctx.photos[id]?.length && placeIn(ctx, id).role === 'visit')
      .sort((x, y) => x[1] - y[1])
      .slice(0, 20);
    const today = Math.floor(Date.parse(ctx.today) / 86_400_000);
    return known[today % (known.length || 1)]?.[0];
  }

  /** A picture to set the mood on a first visit. */
  #cover() {
    const { ctx } = this;
    const id = this.#coverId;
    const photo = id && ctx.photos[id]?.[0];
    if (!photo) return nothing;
    return html`<figure class="cover">
      <img src="${BASE}photos/${photo.file}" alt="" />
      <figcaption>
        ${t(placeIn(ctx, id).name)} ·
        <a href=${photo.page} target="_blank" rel="noopener">${photo.author}, ${photo.licence}</a>
      </figcaption>
    </figure>`;
  }

  #trip(trip: Trip) {
    const { ctx } = this;
    const bases = trip.plan.stops.filter((s) => !s.overnight);
    const main = bases.toSorted((x, y) => y.nights - x.nights)[0];
    const total = nightsBetween(trip.query.start, trip.query.end);
    return html`<li class="card">
      <button
        class="open"
        @click=${() => {
          ctx.dispatch({ type: 'open-trip', id: trip.id });
          ctx.go({
            name: 'trip',
            tab:
              trip.plan.stops.length && trip.query.start <= ctx.today && ctx.today <= trip.query.end
                ? 'today'
                : 'plan',
          });
        }}
      >
        ${main ? thumb(ctx, main.id) : html`<div class="thumb">${icon('route', 24)}</div>`}
        <div>
          <span class="name">${trip.name}</span>
          <span class="small muted"
            >${range(trip.query.start, trip.query.end)} · ${nights(total)}<br />${
              bases.length
                ? list(bases.map((s) => t(placeIn(ctx, s.id).name)))
                : t({ es: 'Sin paradas todavía', en: 'No stops yet' })
            }</span
          >
          ${
            trip.together
              ? html`<span class="small muted together"
                  >${icon('people', 16)}${t({ es: 'Lo planean juntos', en: 'Planned together' })}</span
                >`
              : nothing
          }
        </div>
      </button>
      <button
        class="icon-button"
        aria-label=${t({ es: `Compartir ${trip.name}`, en: `Share ${trip.name}` })}
        @click=${() => ctx.share(trip)}
      >
        ${icon('share')}
      </button>
      <button
        class="icon-button"
        aria-label=${t({ es: `Borrar ${trip.name}`, en: `Delete ${trip.name}` })}
        @click=${() => this.dispatchEvent(new CustomEvent<Trip>('delete-trip', { detail: trip }))}
      >
        ${icon('trash')}
      </button>
    </li>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'trips-view': TripsView;
  }
}
