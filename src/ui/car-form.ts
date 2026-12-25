import { css, html, nothing, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import {
  CNG_RANGE,
  consumptionOf,
  rangeOf,
  type Car,
  type CarModel,
  type Habits,
} from '../core/car.ts';
import { BRANDS } from '../core/stations.ts';
import { NEW_BUDGET } from '../core/notebook.ts';
import { locale, t } from '../i18n/i18n.ts';
import { shared, ViajarElement } from './base.ts';
import { clock, km, number } from './format.ts';
import { icon } from './icons.ts';

/**
 * @component The car, which decides where to fill up and what the fuel costs, and one's hours at
 * the wheel. It's the same for every trip, so it's kept on the device at once, not in the trip.
 *
 * Property: `edit`, whether it's the open trip that's being changed: its fuel costs follow the car.
 */
@customElement('car-form')
export class CarForm extends ViajarElement {
  @property({ type: Boolean }) edit = false;
  @state() private more = false;

  static override styles = [
    shared,
    css`
      select {
        width: 100%;
        height: 48px;
        border: 1px solid var(--color-line);
        border-radius: var(--radius-small);
        padding: 0 10px;
        background: var(--color-surface);
        color: var(--color-text);
        font: 500 1rem var(--font-ui);
      }
      .slider {
        display: block;
        margin-top: 12px;
      }
      .slider b {
        color: var(--color-accent-strong);
        font: 700 1.15rem var(--font-display);
      }
      .slider input {
        width: 100%;
        height: 40px;
        margin: 0;
        accent-color: var(--color-accent-strong);
      }
      .chips {
        margin-top: 12px;
      }
      .brands {
        margin-top: 12px;
      }
      .chips.tight {
        margin-top: 6px;
      }
      .under {
        justify-content: space-between;
        margin: 4px -10px 0;
      }
    `,
  ];

  #model = (car: Car): CarModel | undefined => this.ctx.cars.find((c) => c.id === car.model);

  #setCar(change: Partial<Car>) {
    const { car, trip, dispatch } = this.ctx;
    const next = { ...car, ...change };
    dispatch({ type: 'set-settings', settings: { car: next } });
    // What someone typed in the costs is theirs; what came from the car changes with it.
    const uses = (c: Car) => consumptionOf(c, this.#model(c)) ?? NEW_BUDGET.consumption;
    if (this.edit && trip?.budget.consumption === uses(car) && uses(next) !== uses(car))
      dispatch({ type: 'set-budget', budget: { consumption: uses(next) } });
  }

  #setHabits(change: Partial<Habits>) {
    const { habits, dispatch } = this.ctx;
    dispatch({ type: 'set-settings', settings: { habits: { ...habits, ...change } } });
  }

  #slider(
    label: string,
    value: number,
    text: string,
    [min, max, step]: readonly [number, number, number],
    set: (value: number) => void,
  ): TemplateResult {
    return html`<label class="slider">
      <span class="row"><span class="grow">${label}</span><b>${text}</b></span>
      <input
        type="range"
        min=${min}
        max=${max}
        step=${step}
        .value=${String(value)}
        @input=${(e: Event) => set(Number((e.target as HTMLInputElement).value))}
      />
    </label>`;
  }

  override render() {
    const { car, cars } = this.ctx;
    const mine = this.#model(car);
    const standard = mine && rangeOf(mine);
    const brands = new Map<string, CarModel[]>();
    for (const c of cars) brands.set(c.brand, [...(brands.get(c.brand) ?? []), c]);
    const cng = car.fuel === 'cng';
    const own = standard !== undefined && !cng && car.range !== standard;
    return html`<select
        aria-label=${t({ es: 'Auto', en: 'Car' })}
        @change=${(e: Event) => {
          const model = cars.find((c) => c.id === (e.target as HTMLSelectElement).value);
          this.#setCar(
            model ? { model: model.id, fuel: 'liquid', range: rangeOf(model) } : { model: null },
          );
        }}
      >
        <option value="" .selected=${!mine}>${t({ es: 'Otro auto', en: 'Another car' })}</option>
        ${[...brands].map(
          ([brand, models]) =>
            html`<optgroup label=${brand}>
              ${models.map(
                (c) =>
                  html`<option value=${c.id} .selected=${c.id === car.model}>
                    ${c.brand} ${c.model} ${c.version}
                  </option>`,
              )}
            </optgroup>`,
        )}
      </select>
      ${this.#slider(
        cng
          ? t({ es: 'Autonomía a GNC', en: 'Range on CNG' })
          : t({ es: 'Autonomía con el tanque lleno', en: 'Range on a full tank' }),
        car.range,
        km(car.range),
        [100, 1400, 10],
        (range) => this.#setCar({ range }),
      )}
      <p class="small muted">
        ${
          mine && !cng
            ? html`${t({
                  es: `Lo estándar son ${km(standard!)}: ${number(mine.tank)} litros, a ${mine.consumption.toLocaleString(locale())} cada 100 km medidos a ${mine.speed} km/h. Con viento, ripio o muy cargado rinde menos.`,
                  en: `Standard is ${km(standard!)}: ${number(mine.tank)} litres, at ${mine.consumption.toLocaleString(locale())} per 100 km measured at ${mine.speed} km/h. Wind, gravel or a heavy load take from it.`,
                })}
                <a href=${mine.source} target="_blank" rel="noopener"
                  >${t({ es: 'De dónde sale', en: 'Where it’s from' })}</a
                >`
            : t({
                es: 'Poné lo que te rinde en ruta, cargado.',
                en: 'Set what you get on the road, loaded.',
              })
        }
      </p>
      <p class="brands">${t({ es: 'Cargo en', en: 'I fill up at' })}</p>
      <div class="chips tight">
        <button
          class="chip"
          aria-pressed=${!car.brands.length}
          @click=${() => this.#setCar({ brands: [] })}
        >
          ${t({ es: 'Cualquiera', en: 'Any' })}
        </button>
        ${BRANDS.map(
          (brand) =>
            html`<button
              class="chip"
              aria-pressed=${car.brands.includes(brand)}
              @click=${() =>
                this.#setCar({
                  brands: car.brands.includes(brand)
                    ? car.brands.filter((b) => b !== brand)
                    : [...car.brands, brand],
                })}
            >
              ${brand}
            </button>`,
        )}
      </div>
      ${
        car.brands.length
          ? html`<p class="small muted" style="margin-top:6px">
              ${t({
                es: 'Si con esas no llegás, te decimos dónde cargar igual. De 3 de cada 10 estaciones no sabemos la marca: no las contamos.',
                en: 'If they aren’t enough we’ll tell you where else to fill up. We don’t know the brand of 3 in 10 stations: those don’t count.',
              })}
            </p>`
          : nothing
      }
      <div class="row under">
        <button
          class="button quiet"
          aria-expanded=${this.more}
          @click=${() => (this.more = !this.more)}
        >
          ${this.more ? t({ es: 'Menos opciones', en: 'Fewer options' }) : t({ es: 'Más opciones', en: 'More options' })}
        </button>
        <!-- Always there, so that nothing moves while the slider does. -->
        <button
          class="button quiet"
          style=${own ? '' : 'visibility:hidden'}
          @click=${() => this.#setCar({ range: standard! })}
        >
          ${icon('undo', 18)}${t({ es: `Volver a ${km(standard ?? 0)}`, en: `Back to ${km(standard ?? 0)}` })}
        </button>
      </div>
      ${this.more ? this.#rest(standard) : nothing}`;
  }

  /** What few change. */
  #rest(standard: number | undefined) {
    const { car, habits } = this.ctx;
    return html`<div class="chips">
        <button
          class="chip"
          aria-pressed=${car.fuel === 'liquid'}
          @click=${() =>
            this.#setCar({ fuel: 'liquid', range: standard ?? Math.max(car.range, 400) })}
        >
          ${t({ es: 'Nafta o diésel', en: 'Petrol or diesel' })}
        </button>
        <button
          class="chip"
          aria-pressed=${car.fuel === 'cng'}
          @click=${() => this.#setCar({ fuel: 'cng', range: CNG_RANGE })}
        >
          GNC
        </button>
      </div>
      ${this.#slider(
        t({ es: 'Cargar cuando queden', en: 'Fill up with this left' }),
        car.reserve,
        km(car.reserve),
        [20, 300, 10],
        (reserve) => this.#setCar({ reserve }),
      )}
      ${this.#slider(
        t({ es: 'Suelo salir a las', en: 'I usually leave at' }),
        habits.departure,
        clock(habits.departure),
        [5, 13, 0.5],
        (departure) => this.#setHabits({ departure }),
      )}
      ${this.#slider(
        t({ es: 'Descanso cada dos horas', en: 'Rest every two hours' }),
        habits.rest,
        `${habits.rest} min`,
        [0, 45, 5],
        (rest) => this.#setHabits({ rest }),
      )}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'car-form': CarForm;
  }
}
