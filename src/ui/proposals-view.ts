import { css, html, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type { Proposal } from '../core/planner/propose.ts';
import { issuesOf, totalsOf } from '../core/planner/read.ts';
import { fitOf, usedIn } from '../core/planner/world.ts';
import type { Level } from '../core/places.ts';
import { t } from '../i18n/i18n.ts';
import { placeIn, shared, ViajarElement, type Screen } from './base.ts';
import { hours, km, list, nights } from './format.ts';
import { icon } from './icons.ts';
import { thumb } from './parts.ts';
import { CROWD_WORD, HIGHLIGHT_TEXT, REASON_TEXT } from './texts.ts';

/**
 * @component The plans found for a query, side by side in the same terms. The one that's open
 * is on the map.
 *
 * Properties: `screen`, the proposals screen being shown.
 * Fires `choose` (detail: the proposal).
 */
@customElement('proposals-view')
export class ProposalsView extends ViajarElement {
  @property({ attribute: false }) screen!: Extract<Screen, { name: 'proposals' }>;

  static override styles = [
    shared,
    css`
      :host {
        padding: 12px 16px 28px;
      }
      .card {
        margin-top: 12px;
        overflow: hidden;
        transition: border-color var(--dur) var(--ease);
      }
      .card.on {
        border-color: var(--color-accent-strong);
        box-shadow: 0 0 0 1px var(--color-accent-strong);
      }
      .head {
        display: grid;
        gap: 6px;
        width: 100%;
        border: 0;
        padding: 14px;
        background: none;
        text-align: left;
      }
      .facts {
        display: grid;
        grid-template-columns: repeat(4, auto);
        justify-content: space-between;
        gap: 4px 10px;
        margin-top: 4px;
      }
      .facts b {
        display: block;
        font: 700 1.05rem var(--font-display);
      }
      .facts span {
        color: var(--color-muted);
        font-size: 0.78rem;
      }
      .body {
        padding: 0 14px 14px;
      }
      li {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 6px 0;
      }
      .thumb {
        width: 52px;
        height: 52px;
      }
      .bed {
        display: grid;
        place-content: center;
        width: 52px;
        color: var(--color-muted);
      }
      .button {
        margin-top: 10px;
      }
      .note {
        display: flex;
        gap: 8px;
        margin-top: 10px;
        color: var(--color-warn);
        font-size: 0.92rem;
      }
      .empty {
        display: grid;
        gap: 12px;
        padding: 24px 0;
      }
    `,
  ];

  override render() {
    const { proposals, query, edit } = this.screen;
    if (!proposals.length)
      return html`<div class="empty">
        <h2>${t({ es: 'No encontramos un viaje así', en: 'We found no trip like that' })}</h2>
        <p class="muted">
          ${t({
            es: 'Con esos días y ese límite no se llega. Probá con más horas por día, más días u otra zona.',
            en: 'Those days and that limit don’t reach. Try more hours a day, more days or another area.',
          })}
        </p>
        <button class="button" @click=${() => this.ctx.go({ name: 'setup', edit, query })}>
          ${icon('back')}${t({ es: 'Cambiar el pedido', en: 'Change the request' })}
        </button>
      </div>`;
    return html`<p class="muted">
        ${t({
          es: 'Todas respetan tus límites. Elegí una y después la cambiás a gusto.',
          en: 'They all keep to your limits. Pick one, then change it as you like.',
        })}
      </p>
      ${this.#missing()} ${proposals.map((p, i) => this.#proposal(p, i))}`;
  }

  /** Favourites that no plan reaches, so nobody has to find out by looking for them. */
  #missing() {
    const { ctx, screen } = this;
    const reached = new Set(screen.proposals.flatMap(({ plan }) => [...usedIn(plan)]));
    const missing = ctx.loved.filter((id) => !reached.has(id) && id !== screen.query.origin);
    if (!missing.length) return nothing;
    const names = list(missing.map((id) => t(placeIn(ctx, id).name)));
    return html`<p class="note">
      ${icon('info', 18)}<span
        >${t({
          es: `No entra en estos viajes: ${names}. Con más días o más horas por día, puede ser.`,
          en: `Not in these trips: ${names}. With more days or more hours a day, maybe.`,
        })}</span
      >
    </p>`;
  }

  #proposal({ plan, highlights }: Proposal, index: number) {
    const { ctx, screen } = this;
    const { query } = screen;
    const totals = totalsOf(ctx.world, query, plan);
    const open = index === screen.shown;
    const bases = plan.stops.filter((s) => !s.overnight);
    const bad = issuesOf(ctx.world, query, plan).some((i) => i.level === 'bad');
    const names = list(bases.map((s) => t(placeIn(ctx, s.id).name)));
    return html`<article class="card ${open ? 'on' : ''}">
      <button
        class="head"
        aria-expanded=${open}
        @click=${() => ctx.go({ ...screen, shown: index })}
      >
        <h2>${names}</h2>
        ${
          highlights.length || bad
            ? html`<span class="chips">
                ${highlights.map((h) => html`<span class="badge">${t(HIGHLIGHT_TEXT[h])}</span>`)}
                ${
                  bad
                    ? html`<span class="badge warn"
                        >${t({ es: 'No cumple todo', en: 'Breaks a limit' })}</span
                      >`
                    : nothing
                }
              </span>`
            : nothing
        }
        <span class="facts">
          <span><b>${hours(totals.hours)}</b>${t({ es: 'de manejo', en: 'driving' })}</span>
          <span><b>${km(totals.km)}</b>${t({ es: 'entre paradas', en: 'between stops' })}</span>
          <span
            ><b>${hours(totals.longestHours)}</b
            >${t({ es: 'el día más largo', en: 'longest day' })}</span
          >
          <span
            ><b>${t(CROWD_WORD[Math.round(totals.crowd) as Level])}</b
            >${t({ es: 'gente', en: 'people' })}</span
          >
        </span>
      </button>
      ${
        open
          ? html`<div class="body">
              <ol>
                ${plan.stops.map((stop) => {
                  const place = placeIn(ctx, stop.id);
                  const { reasons } = fitOf(place, query);
                  const trips = stop.trips.map((id) => t(placeIn(ctx, id).name));
                  return stop.overnight
                    ? html`<li class="muted small">
                        <span class="bed">${icon('bed')}</span>${t({
                          es: `Noche de paso en ${t(place.name)}`,
                          en: `Overnight in ${t(place.name)}`,
                        })}
                      </li>`
                    : html`<li>
                        ${thumb(ctx, stop.id)}
                        <div>
                          <b>${t(place.name)}</b> <span class="muted">· ${nights(stop.nights)}</span
                          ><br />
                          <span class="small muted"
                            >${
                              trips.length
                                ? t({ es: `Cerca: ${list(trips)}`, en: `Nearby: ${list(trips)}` })
                                : list(reasons.map((r) => t(REASON_TEXT[r])))
                            }</span
                          >
                        </div>
                      </li>`;
                })}
              </ol>
              <button
                class="button primary wide"
                @click=${() =>
                  this.dispatchEvent(
                    new CustomEvent<Proposal>('choose', { detail: { plan, highlights } }),
                  )}
              >
                ${icon('check')}${t({ es: 'Elegir este viaje', en: 'Choose this trip' })}
              </button>
            </div>`
          : nothing
      }
    </article>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'proposals-view': ProposalsView;
  }
}
