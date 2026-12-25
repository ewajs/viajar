import { css, html, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { ANY, isFiltering, LENGTHS, SUITS, type IdeaFilter } from '../core/planner/filter.ts';
import type { Bilingual, Kind } from '../core/places.ts';
import { t } from '../i18n/i18n.ts';
import { shared, ViajarElement } from './base.ts';
import { icon } from './icons.ts';
import { KIND_TEXT } from './texts.ts';

const WITHIN: readonly [number, Bilingual][] = [
  [0.5, { es: 'Hasta 30 min', en: 'Within 30 min' }],
  [1, { es: 'Hasta 1 h', en: 'Within 1 h' }],
  [1.5, { es: 'Hasta 1 h 30', en: 'Within 1 h 30' }],
];
const LENGTH_TEXT: Record<keyof typeof LENGTHS, Bilingual> = {
  short: { es: 'Hasta 2 h', en: 'Up to 2 h' },
  half: { es: 'Medio día', en: 'Half a day' },
  day: { es: 'Todo el día', en: 'All day' },
};
const SUITS_TEXT: Record<(typeof SUITS)[number], Bilingual> = {
  best: { es: 'Imperdibles', en: 'Not to be missed' },
  easy: { es: 'Tranquilo', en: 'Easy' },
  swim: { es: 'Para bañarse', en: 'For a swim' },
  kids: { es: 'Con chicos', en: 'With children' },
  rain: { es: 'Con lluvia', en: 'In the rain' },
};

interface Choice {
  readonly value: string;
  readonly text: string;
}

/**
 * @component How far, what, how long and for whom, and in what order: a row of choices to narrow
 * down what there is to do. Each is the phone's own picker, so it takes no room until it's used.
 *
 * Properties: `value`, the filter; `kinds`, the ones there are to choose from.
 * Fires `filter` (detail: the new one).
 */
@customElement('idea-filters')
export class IdeaFilters extends ViajarElement {
  @property({ attribute: false }) value: IdeaFilter = ANY;
  @property({ attribute: false }) kinds: readonly Kind[] = [];

  static override styles = [
    shared,
    css`
      :host {
        display: flex;
        gap: 8px;
        margin: 10px -16px 0;
        padding: 0 16px 2px;
        overflow-x: auto;
        scrollbar-width: none;
      }
      label {
        position: relative;
        flex: none;
      }
      select {
        appearance: none;
        height: 44px;
        max-width: 11.5rem;
        border: 1px solid var(--color-line);
        border-radius: 999px;
        padding: 0 32px 0 14px;
        background: var(--color-surface);
        color: var(--color-text);
        /* 16px at least: iOS zooms into anything smaller. */
        font: 500 1rem var(--font-ui);
        cursor: pointer;
        text-overflow: ellipsis;
      }
      label .icon {
        position: absolute;
        top: 14px;
        right: 12px;
        color: var(--color-muted);
        pointer-events: none;
      }
      .on select {
        border-color: var(--color-accent-strong);
        background: var(--color-accent-soft);
        color: var(--color-accent-strong);
      }
      .button {
        flex: none;
      }
    `,
  ];

  #set(change: Partial<IdeaFilter>) {
    const detail: IdeaFilter = { ...this.value, ...change };
    this.dispatchEvent(new CustomEvent<IdeaFilter>('filter', { detail }));
  }

  #choice(
    name: string,
    value: string,
    any: string,
    choices: readonly Choice[],
    set: (value: string) => void,
  ) {
    return html`<label class=${value ? 'on' : ''}
      ><select
        aria-label=${name}
        @change=${(e: Event) => set((e.target as HTMLSelectElement).value)}
      >
        <option value="" .selected=${live(!value)}>${any}</option>
        ${choices.map(
          (c) =>
            html`<option value=${c.value} .selected=${live(c.value === value)}>${c.text}</option>`,
        )}</select
      >${icon('open', 16)}</label
    >`;
  }

  override render() {
    const { value, kinds } = this;
    const said = <K extends string>(texts: Record<K, Bilingual>): Choice[] =>
      (Object.keys(texts) as K[]).map((key) => ({ value: key, text: t(texts[key]) }));
    return html`${this.#choice(
      t({ es: 'Cercanía', en: 'How far' }),
      value.within === null ? '' : String(value.within),
      t({ es: 'Cercanía', en: 'How far' }),
      WITHIN.map(([hours, text]) => ({ value: String(hours), text: t(text) })),
      (x) => this.#set({ within: x ? Number(x) : null }),
    )}
    ${this.#choice(
      t({ es: 'Qué es', en: 'What it is' }),
      value.kind ?? '',
      t({ es: 'Qué es', en: 'What it is' }),
      kinds.map((kind) => ({ value: kind, text: t(KIND_TEXT[kind]) })),
      (x) => this.#set({ kind: (x || null) as Kind | null }),
    )}
    ${this.#choice(
      t({ es: 'Cuánto lleva', en: 'How long' }),
      value.length ?? '',
      t({ es: 'Cuánto lleva', en: 'How long' }),
      said(LENGTH_TEXT),
      (x) => this.#set({ length: (x || null) as IdeaFilter['length'] }),
    )}
    ${this.#choice(
      t({ es: 'Ideal para', en: 'Good for' }),
      value.suits ?? '',
      t({ es: 'Ideal para', en: 'Good for' }),
      said(SUITS_TEXT),
      (x) => this.#set({ suits: (x || null) as IdeaFilter['suits'] }),
    )}
    ${this.#choice(
      t({ es: 'Ordenar', en: 'Sort' }),
      value.sort === 'near' ? 'near' : '',
      t({ es: 'Recomendados', en: 'Recommended' }),
      [{ value: 'near', text: t({ es: 'Más cerca', en: 'Nearest' }) }],
      (x) => this.#set({ sort: x === 'near' ? 'near' : 'best' }),
    )}
    ${
      isFiltering(value)
        ? html`<button class="button quiet" @click=${() => this.#set({ ...ANY, sort: value.sort })}>
            ${icon('close', 16)}${t({ es: 'Sacar filtros', en: 'Clear' })}
          </button>`
        : nothing
    }`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'idea-filters': IdeaFilters;
  }
}
