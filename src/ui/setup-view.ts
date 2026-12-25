import { css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { nightsBetween } from '../core/dates.ts';
import { suggestedBases } from '../core/planner/propose.ts';
import { sleepable } from '../core/planner/world.ts';
import { REGIONS, type Region } from '../core/places.ts';
import { INTERESTS, type Interest, type TripQuery, type Weight } from '../core/trip.ts';
import { t } from '../i18n/i18n.ts';
import { shared, ViajarElement } from './base.ts';
import './car-form.ts';
import { hours, nights } from './format.ts';
import { icon } from './icons.ts';
import { INTEREST_TEXT } from './texts.ts';

/**
 * @component What the trip has to be, in four short steps: dates, where, tastes and driving.
 * Used to start a trip and to change one. It keeps nothing: every answer goes up at once, so
 * leaving and coming back finds it as it was.
 *
 * Properties: `query`, the answers so far; `edit`, whether a trip already exists; `step`, the one it
 * opens on.
 * Events: `query-change` (detail: the new query); `keep-plan`, to save it without looking for new
 * plans; `start-over`, to forget the answers.
 */
@customElement('setup-view')
export class SetupView extends ViajarElement {
  @property({ attribute: false }) query!: TripQuery;
  @property({ type: Boolean }) edit = false;
  /** Which step it opens on, from 0. */
  @property({ type: Number }) step = 0;
  @state() private more = false;

  static override styles = [
    shared,
    css`
      :host {
        display: flex;
        flex-direction: column;
        padding: 0 16px;
      }
      .steps {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 6px;
        padding-top: 8px;
      }
      .steps button {
        min-height: 44px;
        border: 0;
        border-top: 4px solid var(--color-line);
        border-radius: 2px;
        padding: 4px 0 0;
        background: none;
        color: var(--color-muted);
        font-size: 0.85rem;
        font-weight: 600;
        transition: border-color var(--dur) var(--ease);
      }
      .steps .done {
        border-color: var(--color-accent);
      }
      .steps [aria-selected='true'] {
        border-color: var(--color-accent-strong);
        color: var(--color-text);
      }
      .step {
        flex: 1;
        padding: 12px 0 20px;
      }
      /* Equal columns: a choice never changes its size, so nothing moves around it. */
      .options {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
        gap: 8px;
      }
      .options.three {
        grid-template-columns: repeat(3, 1fr);
      }
      .options.three .chip {
        justify-content: center;
        text-align: center;
      }
      .options .chip {
        justify-content: flex-start;
        border-radius: var(--radius-small);
        min-height: 48px;
        padding: 6px 12px;
        text-align: left;
        white-space: normal;
        line-height: 1.2;
      }
      .options .dots {
        margin-left: auto;
      }
      h2 {
        margin-bottom: 4px;
      }
      h2 + p {
        margin-bottom: 12px;
      }
      h2 + .fields,
      h2 + .options {
        margin-top: 12px;
      }
      .fields {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 12px;
      }
      label.field {
        display: grid;
        gap: 4px;
        font-size: 0.85rem;
        font-weight: 600;
      }
      .full {
        grid-column: 1 / -1;
      }
      input[type='date'],
      select {
        width: 100%;
        min-width: 0;
        height: 48px;
        border: 1px solid var(--color-line);
        border-radius: var(--radius-small);
        padding: 0 12px;
        background: var(--color-surface);
        color: var(--color-text);
        font: 500 1rem var(--font-ui);
      }
      input[type='range'] {
        width: 100%;
        height: 44px;
        margin: 0;
        accent-color: var(--color-accent-strong);
      }
      .value {
        color: var(--color-accent-strong);
        font: 700 1.15rem var(--font-display);
      }
      .dots {
        display: inline-flex;
        gap: 3px;
      }
      .dots i {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: currentColor;
        opacity: 0.25;
      }
      .dots i.on {
        opacity: 1;
      }
      .group + .group {
        margin-top: 18px;
      }
      .group > p {
        margin-bottom: 8px;
        font-weight: 600;
      }
      .group .muted {
        font-weight: 400;
      }
      footer {
        position: sticky;
        bottom: 0;
        display: grid;
        gap: 6px;
        margin: 0 -16px;
        padding: 12px 16px calc(12px + env(safe-area-inset-bottom));
        border-top: 1px solid var(--color-line);
        background: var(--color-surface);
      }
      .error {
        color: var(--color-danger);
        font-size: 0.9rem;
        font-weight: 600;
      }
    `,
  ];

  #set(change: Partial<TripQuery>) {
    const detail: TripQuery = { ...this.query, ...change };
    this.dispatchEvent(new CustomEvent<TripQuery>('query-change', { detail }));
  }

  override render() {
    const { query: draft } = this;
    const total = nightsBetween(draft.start, draft.end);
    const problem =
      !draft.start || !draft.end || total < 1
        ? t({
            es: 'La vuelta tiene que ser después de la ida.',
            en: 'The return has to be after the start.',
          })
        : total > 60
          ? t({ es: 'Hasta 60 noches por viaje.', en: 'Up to 60 nights per trip.' })
          : null;
    const steps = [
      { name: t({ es: 'Cuándo', en: 'When' }), body: () => this.#when(problem ? null : total) },
      { name: t({ es: 'Dónde', en: 'Where' }), body: () => this.#where() },
      { name: t({ es: 'Gustos', en: 'Tastes' }), body: () => this.#tastes() },
      { name: t({ es: 'Manejo', en: 'Driving' }), body: () => this.#driving() },
    ];
    const last = this.step === steps.length - 1;
    const propose = () => this.ctx.propose(draft, this.edit);
    return html`
      <div class="steps" role="tablist">
        ${steps.map(
          ({ name }, i) =>
            html`<button
              role="tab"
              aria-selected=${i === this.step}
              class=${i < this.step ? 'done' : ''}
              @click=${() => (this.step = i)}
            >
              ${name}
            </button>`,
        )}
      </div>
      <div class="step">${steps[this.step]!.body()}</div>
      <footer>
        ${problem ? html`<p class="error" role="alert">${problem}</p>` : nothing}
        <div class="row">
          ${
            this.edit
              ? html`<button
                  class="button grow"
                  ?disabled=${problem !== null}
                  @click=${() => this.dispatchEvent(new Event('keep-plan'))}
                >
                  ${t({ es: 'Guardar', en: 'Save' })}
                </button>`
              : last
                ? nothing
                : html`<button class="button grow" ?disabled=${problem !== null} @click=${propose}>
                    ${t({ es: 'Ver propuestas', en: 'See plans' })}
                  </button>`
          }
          ${
            this.edit || last
              ? html`<button
                  class="button primary grow"
                  ?disabled=${problem !== null}
                  @click=${propose}
                >
                  ${icon('spark')}${
                    this.edit
                      ? t({ es: 'Nuevas propuestas', en: 'New plans' })
                      : t({ es: 'Ver propuestas', en: 'See plans' })
                  }
                </button>`
              : html`<button class="button primary grow" @click=${() => this.step++}>
                  ${t({ es: 'Siguiente', en: 'Next' })}${icon('next')}
                </button>`
          }
        </div>
        ${
          this.edit
            ? nothing
            : html`<button
                class="button quiet wide"
                ?disabled=${problem !== null}
                @click=${() => this.ctx.fromScratch(draft)}
              >
                ${t({ es: 'Prefiero armarlo yo', en: 'I’d rather build it myself' })}
              </button>`
        }
      </footer>
    `;
  }

  #when(total: number | null) {
    const { query: draft, ctx } = this;
    const towns = [...ctx.world.places.values()]
      .filter((p) => sleepable(p) && (p.tags.includes('city') || p.id === draft.origin))
      .sort((x, y) => t(x.name).localeCompare(t(y.name)));
    return html`<section>
      <h2>${t({ es: '¿Cuándo y desde dónde?', en: 'When and from where?' })}</h2>
      <p class="muted small">
        ${total === null ? html`&nbsp;` : `${nights(total)}, ${total + 1} ${t({ es: 'días', en: 'days' })}`}
      </p>
      <div class="fields">
        <label class="field"
          >${t({ es: 'Salida', en: 'Leaving' })}
          <input
            type="date"
            .value=${draft.start}
            @change=${(e: Event) => {
              const start = (e.target as HTMLInputElement).value;
              if (!start) return;
              // Moving the start moves the whole trip.
              const length = Math.max(1, nightsBetween(draft.start, draft.end));
              const end = new Date(Date.parse(`${start}T00:00:00Z`) + length * 86_400_000);
              this.#set({ start, end: end.toISOString().slice(0, 10) });
            }}
        /></label>
        <label class="field"
          >${t({ es: 'Vuelta', en: 'Back' })}
          <input
            type="date"
            .value=${draft.end}
            min=${draft.start}
            @change=${(e: Event) => {
              const end = (e.target as HTMLInputElement).value;
              if (end) this.#set({ end });
            }}
        /></label>
        <label class="field full"
          >${t({ es: 'Salgo y vuelvo a', en: 'Starting from and back to' })}
          <select
            @change=${(e: Event) => this.#set({ origin: (e.target as HTMLSelectElement).value })}
          >
            ${towns.map(
              (p) =>
                html`<option value=${p.id} ?selected=${p.id === draft.origin}>
                  ${t(p.name)}
                </option>`,
            )}
          </select></label
        >
      </div>
      ${
        this.edit
          ? nothing
          : html`<button
              class="button quiet"
              style="margin:12px 0 0 -10px"
              @click=${() => this.dispatchEvent(new Event('start-over'))}
            >
              ${icon('undo', 18)}${t({ es: 'Empezar de cero', en: 'Start afresh' })}
            </button>`
      }
    </section>`;
  }

  #where() {
    const { regions } = this.query;
    const toggle = (region: Region) =>
      this.#set({
        regions: regions.includes(region)
          ? regions.filter((r) => r !== region)
          : [...regions, region],
      });
    return html`<section>
      <h2>${t({ es: '¿Por dónde?', en: 'Where?' })}</h2>
      <p class="muted small">
        ${t({ es: 'Una zona, varias, o dejalo abierto.', en: 'One area, several, or leave it open.' })}
      </p>
      <div class="options">
        <button
          class="chip"
          aria-pressed=${!regions.length}
          @click=${() => this.#set({ regions: [] })}
        >
          ${icon('compass', 18)}${t({ es: 'Donde sea', en: 'Anywhere' })}
        </button>
        ${Object.entries(REGIONS).map(
          ([id, name]) =>
            html`<button
              class="chip"
              aria-pressed=${regions.includes(id as Region)}
              @click=${() => toggle(id as Region)}
            >
              ${t(name)}
            </button>`,
        )}
      </div>
    </section>`;
  }

  #tastes() {
    const { interests, pace } = this.query;
    const words = [
      t({ es: 'no importa', en: 'doesn’t matter' }),
      t({ es: 'me gusta', en: 'I like it' }),
      t({ es: 'importante', en: 'important' }),
      t({ es: 'fundamental', en: 'essential' }),
    ];
    const next = (interest: Interest) =>
      this.#set({
        interests: { ...interests, [interest]: (((interests[interest] ?? 0) + 1) % 4) as Weight },
      });
    return html`<section>
      <h2>${t({ es: '¿Qué querés del viaje?', en: 'What do you want from it?' })}</h2>
      <p class="muted small">
        ${t({
          es: 'Tocá otra vez para darle más peso.',
          en: 'Tap again to make it matter more.',
        })}
      </p>
      <div class="options">
        ${INTERESTS.map((interest) => {
          const weight = interests[interest] ?? 0;
          const { icon: name, ...text } = INTEREST_TEXT[interest];
          return html`<button
            class="chip"
            aria-pressed=${weight > 0}
            aria-label="${t(text)}: ${words[weight]}"
            @click=${() => next(interest)}
          >
            ${icon(name, 18)}${t(text)}
            <span class="dots"
              >${[1, 2, 3].map((n) => html`<i class=${n <= weight ? 'on' : ''}></i>`)}</span
            >
          </button>`;
        })}
      </div>
      <div class="group" style="margin-top:18px">
        <p>${t({ es: 'Ritmo', en: 'Pace' })}</p>
        ${this.#choice('pace', pace, [
          ['calm', { es: 'Tranquilo', en: 'Calm' }],
          ['balanced', { es: 'Intermedio', en: 'Balanced' }],
          ['full', { es: 'A pleno', en: 'Packed' }],
        ])}
      </div>
    </section>`;
  }

  #choice<K extends 'pace' | 'gravel'>(
    key: K,
    value: TripQuery[K],
    options: [TripQuery[K], { es: string; en: string }][],
  ) {
    return html`<div class="options three" role="radiogroup">
      ${options.map(
        ([id, text]) =>
          html`<button
            class="chip"
            role="radio"
            aria-checked=${id === value}
            @click=${() => this.#set({ [key]: id } as Partial<TripQuery>)}
          >
            ${t(text)}
          </button>`,
      )}
    </div>`;
  }

  #driving() {
    const { query: draft } = this;
    const auto = suggestedBases(draft);
    return html`<section>
      <h2>${t({ es: '¿En qué vas?', en: 'What do you drive?' })}</h2>
      <p class="muted small">
        ${t({
          es: 'Con esto te decimos dónde cargar y cuánto vas a gastar. Queda para todos tus viajes.',
          en: 'It tells us where you should fill up and what you’ll spend. It’s kept for all your trips.',
        })}
      </p>
      <car-form .ctx=${this.ctx} .edit=${this.edit}></car-form>
      <h2 style="margin-top:24px">
        ${t({ es: '¿Cuánto querés manejar?', en: 'How much do you want to drive?' })}
      </h2>
      <div class="group">
        <label>
          <span class="row"
            ><span class="grow">${t({ es: 'Como mucho, por día', en: 'At most, per day' })}</span
            ><span class="value">${hours(draft.maxHours)}</span></span
          >
          <input
            type="range"
            min="3"
            max="12"
            step="0.5"
            .value=${String(draft.maxHours)}
            @input=${(e: Event) => this.#set({ maxHours: Number((e.target as HTMLInputElement).value) })}
          />
        </label>
      </div>
      <div class="group">
        <p>${t({ es: 'Ripio', en: 'Gravel roads' })}</p>
        ${this.#choice('gravel', draft.gravel, [
          ['avoid', { es: 'Evitarlo', en: 'Avoid them' }],
          ['some', { es: 'Un poco', en: 'Some' }],
          ['any', { es: 'Sin problema', en: 'No problem' }],
        ])}
      </div>
      <div class="group">
        <p>
          ${t({ es: 'Lugares donde quedarse', en: 'Places to stay in' })}
          <span class="muted small"
            >${t({ es: 'sin contar noches de paso', en: 'not counting nights on the way' })}</span
          >
        </p>
        <div class="chips" role="radiogroup">
          <button
            class="chip"
            role="radio"
            aria-checked=${draft.bases === null}
            @click=${() => this.#set({ bases: null })}
          >
            ${t({ es: `Lo que convenga (${auto})`, en: `Up to you (${auto})` })}
          </button>
          ${[1, 2, 3, 4, 5, 6, 7].map(
            (n) =>
              html`<button
                class="chip"
                role="radio"
                aria-checked=${draft.bases === n}
                @click=${() => this.#set({ bases: n })}
              >
                ${n}
              </button>`,
          )}
        </div>
      </div>
      <div class="group">
        <label>
          <span class="row"
            ><span class="grow"
              >${t({ es: 'Para una excursión, como mucho', en: 'For a day trip, at most' })}</span
            ><span class="value">${hours(draft.tripHours)}</span
            ><span class="small muted">${t({ es: 'de ida', en: 'each way' })}</span></span
          >
          <input
            type="range"
            min="0.5"
            max="5"
            step="0.5"
            .value=${String(draft.tripHours)}
            @input=${(e: Event) =>
              this.#set({ tripHours: Number((e.target as HTMLInputElement).value) })}
          />
        </label>
      </div>
      ${
        this.more || draft.maxKm !== null
          ? html`<div class="group">
              <label>
                <span class="row"
                  ><span class="grow"
                    >${t({ es: 'Kilómetros por día, como mucho', en: 'Kilometres a day, at most' })}</span
                  ><span class="value"
                    >${draft.maxKm === null ? t({ es: 'Sin límite', en: 'No limit' }) : `${draft.maxKm} km`}</span
                  ></span
                >
                <input
                  type="range"
                  min="200"
                  max="1250"
                  step="50"
                  .value=${String(draft.maxKm ?? 1250)}
                  @input=${(e: Event) => {
                    const value = Number((e.target as HTMLInputElement).value);
                    this.#set({ maxKm: value >= 1250 ? null : value });
                  }}
                />
              </label>
            </div>`
          : html`<button class="button quiet" @click=${() => (this.more = true)}>
              ${t({ es: 'Limitar también los kilómetros', en: 'Limit the kilometres too' })}
            </button>`
      }
    </section>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'setup-view': SetupView;
  }
}
