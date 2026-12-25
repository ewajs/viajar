import { css, html, nothing } from 'lit';
import { customElement } from 'lit/decorators.js';
import { costsOf, placesOf, type Budget, type Extra } from '../core/notebook.ts';
import { t } from '../i18n/i18n.ts';
import { placeIn, shared, ViajarElement } from './base.ts';
import { fieldStyles, money, moneyField, textField, settle } from './fields.ts';
import { count, day, km, number } from './format.ts';
import { icon } from './icons.ts';

/**
 * @component What the trip costs. The kilometres come from the plan; every price is the
 * traveller's, dated, because any we put would be wrong in a month.
 */
@customElement('budget-view')
export class BudgetView extends ViajarElement {
  static override styles = [
    shared,
    fieldStyles,
    css`
      :host {
        padding: 12px 16px 32px;
      }
      .total {
        display: flex;
        flex-wrap: wrap;
        align-items: end;
        justify-content: space-between;
        gap: 4px 16px;
        padding: 16px;
      }
      .total b {
        display: block;
        font: 800 1.9rem/1.1 var(--font-display);
        font-variant-numeric: tabular-nums;
      }
      .note {
        display: flex;
        gap: 8px;
        margin-top: 10px;
        padding: 0 4px;
        color: var(--color-muted);
        font-size: 0.88rem;
      }
      section {
        margin-top: 12px;
        padding: 12px 16px;
      }
      section h2 {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-bottom: 8px;
        font-size: 1.05rem;
      }
      section h2 span {
        margin-left: auto;
        font-variant-numeric: tabular-nums;
      }
      section .icon {
        color: var(--color-accent-strong);
      }
      .field + .field {
        margin-top: 8px;
      }
      .extra {
        display: grid;
        grid-template-columns: 1fr 8.5em 40px;
        align-items: center;
        gap: 8px;
        margin-bottom: 8px;
      }
      .extra .icon-button {
        width: 40px;
        border: 0;
        background: none;
      }
      .people {
        display: flex;
        align-items: center;
      }
      .people .icon-button {
        border: 0;
        background: none;
      }
      .people b {
        min-width: 1.6em;
        font: 700 1.1rem var(--font-display);
        text-align: center;
      }
    `,
  ];

  #set(budget: Partial<Budget>, priced = true) {
    const { ctx } = this;
    ctx.dispatch({ type: 'set-budget', budget, ...(priced && { today: ctx.today }) });
  }

  override render() {
    const { ctx } = this;
    const trip = ctx.trip!;
    const { budget, notes, plan, query } = trip;
    const costs = costsOf(ctx.world, query, plan, notes, budget);
    const places = placesOf(plan);
    const noted = (ids: readonly string[]) =>
      ids.map((id) =>
        moneyField(t(placeIn(ctx, id).name), notes[id]?.cost, (cost) => {
          ctx.dispatch({ type: 'set-note', place: id, note: { cost } });
          this.#set({});
        }),
      );
    const missing = [
      ...(costs.fuelMissing ? [t({ es: 'el precio de la nafta', en: 'the price of fuel' })] : []),
      ...(costs.staysMissing
        ? [
            count(
              costs.staysMissing,
              { es: 'alojamiento', en: 'place to stay' },
              { es: 'alojamientos', en: 'places to stay' },
            ),
          ]
        : []),
    ];
    return html`
      <div class="card total">
        <p>
          <span class="small muted">${t({ es: 'En total', en: 'In all' })}</span
          ><b>${money(costs.total)}</b>
        </p>
        <p class="muted">
          ${
            budget.people > 1
              ? html`${money(costs.perPerson)} ${t({ es: 'por persona', en: 'per person' })}`
              : nothing
          }
        </p>
      </div>
      ${
        missing.length
          ? html`<p class="note">
              ${icon('info', 18)}<span
                >${t({ es: 'Falta', en: 'Missing' })}:
                ${missing.join(t({ es: ' y ', en: ' and ' }))}.</span
              >
            </p>`
          : nothing
      }
      ${
        budget.updated
          ? html`<p class="note">
              ${icon('calendar', 18)}<span
                >${t({
                  es: `Precios tuyos, cargados por última vez el ${day(budget.updated)}.`,
                  en: `Your own prices, last changed on ${day(budget.updated)}.`,
                })}</span
              >
            </p>`
          : nothing
      }

      <section class="card">
        <h2>
          ${icon('fuel')}${t({ es: 'Nafta y peajes', en: 'Fuel and tolls' })}<span
            >${money(costs.fuel + costs.tolls)}</span
          >
        </h2>
        <p class="small muted" style="margin-bottom:10px">
          ${t({
            es: `${km(costs.km)} con las excursiones: unos ${number(costs.litres)} litros`,
            en: `${km(costs.km)} with the day trips: about ${number(costs.litres)} litres`,
          })}
        </p>
        ${moneyField(t({ es: 'Precio por litro', en: 'Price per litre' }), budget.fuelPrice, (fuelPrice) => this.#set({ fuelPrice }))}
        <label class="field money"
          ><span
            >${t({ es: 'Consumo, en litros cada 100 km', en: 'Consumption, litres per 100 km' })}</span
          >
          <input
            type="text"
            inputmode="decimal"
            .value=${String(budget.consumption).replace('.', t({ es: ',', en: '.' }))}
            @change=${(e: Event) => {
              const consumption = Number((e.target as HTMLInputElement).value.replace(',', '.'));
              const kept = consumption || budget.consumption;
              settle(e, String(kept).replace('.', t({ es: ',', en: '.' })));
              this.#set({ consumption: kept }, false);
            }}
        /></label>
        ${moneyField(t({ es: 'Peajes', en: 'Tolls' }), budget.tolls, (tolls) => this.#set({ tolls }))}
      </section>

      <section class="card">
        <h2>
          ${icon('bed')}${t({ es: 'Alojamiento', en: 'Places to stay' })}<span
            >${money(costs.stays)}</span
          >
        </h2>
        ${noted(places.stays)}
      </section>

      ${
        places.visits.length
          ? html`<section class="card">
              <h2>
                ${icon('flag')}${t({ es: 'Entradas y excursiones', en: 'Tickets and tours' })}<span
                  >${money(costs.visits)}</span
                >
              </h2>
              ${noted(places.visits)}
            </section>`
          : nothing
      }

      <section class="card">
        <h2>
          ${icon('wine')}${t({ es: 'Comida y día a día', en: 'Food and every day' })}<span
            >${money(costs.daily)}</span
          >
        </h2>
        ${moneyField(
          t({
            es: `Por día, para todos (${costs.days} días)`,
            en: `Per day, for everyone (${costs.days} days)`,
          }),
          budget.perDay,
          (perDay) => this.#set({ perDay }),
        )}
      </section>

      <section class="card">
        <h2>
          ${icon('plus')}${t({ es: 'Otros gastos', en: 'Other costs' })}<span
            >${money(costs.extras)}</span
          >
        </h2>
        ${budget.extras.map((extra, i) => this.#extra(budget.extras, extra, i))}
        <button
          class="button"
          @click=${() => this.#set({ extras: [...budget.extras, { label: '', amount: 0 }] }, false)}
        >
          ${icon('plus', 18)}${t({ es: 'Sumar un gasto', en: 'Add a cost' })}
        </button>
      </section>

      <section class="card people">
        <span class="grow">${t({ es: 'Entre cuántas personas', en: 'Split between' })}</span>
        <button
          class="icon-button"
          ?disabled=${budget.people <= 1}
          aria-label=${t({ es: 'Una persona menos', en: 'One person less' })}
          @click=${() => this.#set({ people: budget.people - 1 }, false)}
        >
          ${icon('minus')}
        </button>
        <b>${budget.people}</b>
        <button
          class="icon-button"
          aria-label=${t({ es: 'Una persona más', en: 'One person more' })}
          @click=${() => this.#set({ people: budget.people + 1 }, false)}
        >
          ${icon('plus')}
        </button>
      </section>
    `;
  }

  #extra(extras: readonly Extra[], extra: Extra, index: number) {
    const change = (next: Partial<Extra>) =>
      this.#set({ extras: extras.with(index, { ...extra, ...next }) });
    return html`<div class="extra">
      ${textField('', extra.label, (label) => change({ label }), {
        placeholder: t({ es: 'Qué', en: 'What' }),
      })}
      ${moneyField('', extra.amount, (amount) => change({ amount }))}
      <button
        class="icon-button"
        aria-label=${t({ es: `Sacar ${extra.label || 'el gasto'}`, en: `Remove ${extra.label || 'the cost'}` })}
        @click=${() => this.#set({ extras: extras.toSpliced(index, 1) }, false)}
      >
        ${icon('close', 18)}
      </button>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'budget-view': BudgetView;
  }
}
