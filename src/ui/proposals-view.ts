import { css, html, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { planName, type Proposal } from '../core/planner/propose.ts';
import { comparePlans, type Measure } from '../core/planner/compare.ts';
import { issuesOf } from '../core/planner/read.ts';
import { fitOf, usedIn } from '../core/planner/world.ts';
import type { Level } from '../core/places.ts';
import { t } from '../i18n/i18n.ts';
import { placeIn, shared, ViajarElement, type Screen } from './base.ts';
import { hours, km, list, nights } from './format.ts';
import { icon } from './icons.ts';
import { thumb } from './parts.ts';
import { CROWD_WORD, HIGHLIGHT_TEXT, MEASURE_TEXT, REASON_TEXT } from './texts.ts';

/**
 * @component The plans found for a query, compared in columns. All are on the map, each in its
 * color; the one that's looked at stands out there and is told in full here.
 *
 * Properties: `screen`, the proposals screen being shown. The button to choose one is the
 * sheet's footer, in the root.
 */
@customElement('proposals-view')
export class ProposalsView extends ViajarElement {
  @property({ attribute: false }) screen!: Extract<Screen, { name: 'proposals' }>;

  static override styles = [
    shared,
    css`
      :host {
        display: flex;
        flex-direction: column;
        padding: 6px 16px 0;
      }
      table {
        width: 100%;
        margin-top: 10px;
        border-collapse: separate;
        border-spacing: 0;
        table-layout: fixed;
      }
      thead button {
        display: grid;
        align-content: start;
        gap: 6px;
        width: 100%;
        height: 100%;
        min-height: 74px;
        border: 0;
        padding: 8px 6px;
        background: none;
        font: 700 0.86rem/1.2 var(--font-display);
        overflow-wrap: anywhere;
        text-align: center;
      }
      thead i {
        width: 34px;
        height: 6px;
        margin: 0 auto;
        border-radius: 3px;
        background: var(--tone);
      }
      thead th {
        height: 1px;
        padding: 0;
        vertical-align: top;
      }
      thead .on {
        border-radius: 12px 12px 0 0;
      }
      .on {
        background: var(--color-surface);
      }
      tbody:last-child .on {
        border-radius: 0 0 12px 12px;
      }
      .what th {
        padding: 7px 0 0;
        border-top: 1px solid var(--color-line);
        color: var(--color-muted);
        font-size: 0.74rem;
        font-weight: 500;
        text-align: center;
      }
      td {
        padding: 2px 4px 7px;
        font-size: 0.98rem;
        font-weight: 600;
        text-align: center;
      }
      td .icon {
        margin: 0 3px -2px 0;
      }
      .best {
        color: var(--color-good);
      }
      article {
        flex: 1;
        padding: 20px 0 14px;
      }
      article .chips {
        margin: 8px 0;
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
    const { screen } = this;
    const { proposals, query, edit } = screen;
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
    const shown = proposals[screen.shown] ?? proposals[0]!;
    return html`<p class="muted small">
        ${
          proposals.length > 1
            ? t({
                es: 'Todas respetan tus límites. Tocá cada una para verla en el mapa.',
                en: 'They all keep to your limits. Tap each to see it on the map.',
              })
            : t({ es: 'Respeta tus límites.', en: 'It keeps to your limits.' })
        }
      </p>
      ${this.#missing()} ${proposals.length > 1 ? this.#table() : nothing} ${this.#proposal(shown)}`;
  }

  /** The plans in columns: what each is like, and which does best. */
  #table() {
    const { ctx, screen } = this;
    const { proposals, query } = screen;
    const rows = comparePlans(
      ctx.world,
      query,
      proposals.map((p) => p.plan),
      ctx.loved,
    );
    return html`<table>
      <thead>
        <tr>
          ${proposals.map(({ plan }, i) => {
            const names = planName(ctx.world, plan).map((id) => t(placeIn(ctx, id).name));
            return html`<th scope="col" class=${i === screen.shown ? 'on' : ''}>
              <button
                style="--tone:var(--color-plan-${i + 1})"
                aria-pressed=${i === screen.shown}
                @click=${() => ctx.go({ ...screen, shown: i })}
              >
                <i></i>${list(names)}
              </button>
            </th>`;
          })}
        </tr>
      </thead>
      ${rows.map(
        ({ measure, values, best }) =>
          html`<tbody>
            <tr class="what">
              <th colspan=${proposals.length} scope="colgroup">${t(MEASURE_TEXT[measure])}</th>
            </tr>
            <tr>
              ${values.map(
                (value, i) =>
                  html`<td
                    class="${i === screen.shown ? 'on' : ''} ${best.includes(i) ? 'best' : ''}"
                  >
                    ${best.includes(i) ? icon('check', 15) : nothing}${this.#value(measure, value)}
                  </td>`,
              )}
            </tr>
          </tbody>`,
      )}
    </table>`;
  }

  #value(measure: Measure, value: number): string {
    switch (measure) {
      case 'hours':
      case 'longest':
        return hours(value);
      case 'gravel':
        return value < 1 ? t({ es: 'Nada', en: 'None' }) : km(value);
      case 'crowd':
        return t(CROWD_WORD[Math.round(value) as Level]);
      case 'wishes':
        return t({
          es: `${value} de ${this.ctx.loved.length}`,
          en: `${value} of ${this.ctx.loved.length}`,
        });
      default:
        return String(value);
    }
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

  #proposal({ plan, highlights }: Proposal) {
    const { ctx, screen } = this;
    const { query } = screen;
    const bases = plan.stops.filter((s) => !s.overnight);
    const bad = issuesOf(ctx.world, query, plan).some((i) => i.level === 'bad');
    return html`<article>
      <h2>${list(bases.map((s) => t(placeIn(ctx, s.id).name)))}</h2>
      ${
        highlights.length || bad
          ? html`<p class="chips">
              ${highlights.map((h) => html`<span class="badge">${t(HIGHLIGHT_TEXT[h])}</span>`)}
              ${
                bad
                  ? html`<span class="badge warn"
                      >${t({ es: 'No cumple todo', en: 'Breaks a limit' })}</span
                    >`
                  : nothing
              }
            </p>`
          : nothing
      }
      <ol>
        ${plan.stops.map((stop) => {
          const place = placeIn(ctx, stop.id);
          const { reasons } = fitOf(place, query);
          const trips = stop.trips.flat().map((id) => t(placeIn(ctx, id).name));
          return stop.overnight
            ? html`<li class="muted small" data-place=${stop.id}>
                <span class="bed">${icon('bed')}</span>${t({
                  es: `Noche de paso en ${t(place.name)}`,
                  en: `Overnight in ${t(place.name)}`,
                })}
              </li>`
            : html`<li data-place=${stop.id}>
                ${thumb(ctx, stop.id)}
                <div>
                  <b>${t(place.name)}</b> <span class="muted">· ${nights(stop.nights)}</span><br />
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
    </article>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'proposals-view': ProposalsView;
  }
}
