import { css, html } from 'lit';
import { customElement, property, query } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import Sortable from 'sortablejs';
import { fixPlan, moveStop } from '../core/planner/edit.ts';
import { totalsOf } from '../core/planner/read.ts';
import { proposeOrder } from '../core/planner/propose.ts';
import { t } from '../i18n/i18n.ts';
import { placeIn, shared, ViajarElement } from './base.ts';
import { hours } from './format.ts';
import { icon } from './icons.ts';
import { thumb } from './parts.ts';

/**
 * @component The stops alone, to drag into another order, with arrows for keyboards. Beds on
 * the way are worked out again after each move.
 *
 * Properties: `stops`, the bases' ids in order. Fires `done`.
 */
@customElement('reorder-list')
export class ReorderList extends ViajarElement {
  @property({ attribute: false }) stops: readonly string[] = [];
  @query('ol') private listElement!: HTMLOListElement;
  #sortable: Sortable | undefined;
  /** Counts drags: the list is drawn afresh after each, since Sortable moves nodes Lit owns. */
  #round = 0;

  static override styles = [
    shared,
    css`
      :host {
        margin-top: 16px;
      }
      li {
        display: flex;
        align-items: center;
        gap: 10px;
        margin-top: 8px;
        padding: 8px;
      }
      .grip {
        display: grid;
        place-content: center;
        width: 36px;
        height: 48px;
        color: var(--color-muted);
        cursor: grab;
        touch-action: none;
      }
      .ghost {
        opacity: 0.35;
      }
      .icon-button {
        border: 0;
        background: none;
      }
      .thumb {
        width: 48px;
        height: 48px;
      }
      .actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 14px;
      }
    `,
  ];

  override updated() {
    this.#sortable?.destroy();
    this.#sortable = Sortable.create(this.listElement, {
      handle: '.grip',
      ghostClass: 'ghost',
      animation: 160,
      onEnd: ({ oldIndex, newIndex }) => {
        this.#round++;
        if (oldIndex === undefined || newIndex === undefined || oldIndex === newIndex)
          this.requestUpdate();
        else this.#move(this.stops[oldIndex]!, newIndex);
      },
    });
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.#sortable?.destroy();
  }

  #move(id: string, to: number) {
    const { ctx } = this;
    const { query, plan } = ctx.trip!;
    const moved = fixPlan(ctx.world, query, moveStop(ctx.world, query, plan, id, to));
    ctx.edit(moved, t({ es: 'Orden cambiado', en: 'Order changed' }));
  }

  override render() {
    const { ctx, stops } = this;
    const { query, plan } = ctx.trip!;
    const best = proposeOrder(ctx.world, query, plan);
    const saves = totalsOf(ctx.world, query, plan).hours - totalsOf(ctx.world, query, best).hours;
    return html`
      <p class="muted">
        ${t({ es: 'Arrastrá las paradas para cambiar el orden.', en: 'Drag the stops to change their order.' })}
      </p>
      ${keyed(
        this.#round,
        html`<ol>
          ${stops.map((id, i) => {
            const name = t(placeIn(ctx, id).name);
            return html`<li class="card">
              <span class="grip" aria-hidden="true">${icon('grip')}</span>
              ${thumb(ctx, id)}
              <b class="grow">${name}</b>
              <button
                class="icon-button"
                ?disabled=${i === 0}
                aria-label=${t({ es: `Subir ${name}`, en: `Move ${name} up` })}
                @click=${() => this.#move(id, i - 1)}
              >
                ${icon('up', 18)}
              </button>
              <button
                class="icon-button"
                ?disabled=${i === stops.length - 1}
                aria-label=${t({ es: `Bajar ${name}`, en: `Move ${name} down` })}
                @click=${() => this.#move(id, i + 1)}
              >
                ${icon('down', 18)}
              </button>
            </li>`;
          })}
        </ol>`,
      )}
      <div class="actions">
        <button class="button primary" @click=${() => this.dispatchEvent(new Event('done'))}>
          ${icon('check')}${t({ es: 'Listo', en: 'Done' })}
        </button>
        ${
          saves > 0.2
            ? html`<button
                class="button"
                @click=${() => ctx.edit(best, t({ es: 'Orden más corto', en: 'Shortest order' }))}
              >
                ${icon('spark')}${t({
                  es: `Mejor orden: ${hours(saves)} menos`,
                  en: `Best order: ${hours(saves)} less`,
                })}
              </button>`
            : ''
        }
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'reorder-list': ReorderList;
  }
}
