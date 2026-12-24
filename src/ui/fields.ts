/** Form fields that look and behave alike in the notebook and the budget. */
import { css, html, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { locale } from '../i18n/i18n.ts';

/** "$ 125.000" */
export const money = (value: number): string =>
  new Intl.NumberFormat(locale(), {
    style: 'currency',
    currency: 'ARS',
    currencyDisplay: 'narrowSymbol',
    maximumFractionDigits: 0,
  }).format(value);

/** Digits as they're typed, with or without separators: "125.000" and "$125000" are the same. */
export const parseMoney = (text: string): number => Number(text.replaceAll(/\D/g, '')) || 0;

/** A labelled text field. It saves on leaving it, not on every key. */
export const textField = (
  label: string,
  value: string | undefined,
  save: (text: string) => void,
  more: { placeholder?: string; long?: boolean } = {},
): TemplateResult => {
  const change = (e: Event) => save((e.target as HTMLInputElement).value.trim());
  return html`<label class="field"
    >${label}
    ${
      more.long
        ? html`<textarea
            rows="3"
            placeholder=${more.placeholder ?? ''}
            .value=${live(value ?? '')}
            @change=${change}
          ></textarea>`
        : html`<input
            type="text"
            placeholder=${more.placeholder ?? ''}
            .value=${live(value ?? '')}
            @change=${change}
          />`
    }
  </label>`;
};

/** A field for pesos; empty is "not known yet". */
export const moneyField = (
  label: string | TemplateResult,
  value: number | undefined,
  save: (value: number) => void,
): TemplateResult =>
  html`<label class="field money"
    ><span>${label}</span>
    <input
      type="text"
      inputmode="numeric"
      placeholder="$"
      .value=${live(value ? money(value) : '')}
      @change=${(e: Event) => save(parseMoney((e.target as HTMLInputElement).value))}
  /></label>`;

export const fieldStyles = css`
  .field {
    display: grid;
    gap: 4px;
    font-size: 0.85rem;
    font-weight: 600;
  }
  .field input,
  .field textarea {
    width: 100%;
    min-width: 0;
    min-height: 46px;
    border: 1px solid var(--color-line);
    border-radius: var(--radius-small);
    padding: 10px 12px;
    background: var(--color-surface);
    color: var(--color-text);
    /* 16px at least: iOS zooms into anything smaller. */
    font: 400 1rem/1.4 var(--font-ui);
    resize: vertical;
  }
  .field.money {
    grid-template-columns: 1fr 8.5em;
    align-items: center;
    gap: 12px;
    font-size: 0.95rem;
    font-weight: 400;
  }
  .field.money input {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
`;
