import { css, html, nothing } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import type { LatLng } from '../core/providers.ts';
import { t } from '../i18n/i18n.ts';
import { shared, ViajarElement } from './base.ts';

/** Each search counts against a daily quota: it waits for whoever writes to stop. */
const PAUSE_MS = 900;
const SHORTEST = 3;

/**
 * @component What Google Maps finds for a text, under our own results. Without signal, turned off
 * in the settings, or past the day's quota, there's nothing: ours are always there.
 *
 * Properties: `text`; `near`, where to look first (`null`: the whole country).
 */
@customElement('google-results')
export class GoogleResults extends ViajarElement {
  @property() text = '';
  @property({ attribute: false }) near: LatLng | null = null;
  @state() private found: 'no' | 'looking' | 'yes' = 'no';
  @query('.list') private list?: HTMLElement;
  #timer: number | undefined;
  #asked = '';

  static override styles = [
    shared,
    css`
      :host {
        display: block;
      }
      h3 {
        margin: 18px 0 8px;
      }
      .list:not(:empty) + p {
        display: none;
      }
      gmp-place-search {
        width: 100%;
      }
    `,
  ];

  override disconnectedCallback() {
    super.disconnectedCallback();
    clearTimeout(this.#timer);
  }

  override updated() {
    const text = this.text.trim();
    if (text === this.#asked) return;
    this.#asked = text;
    clearTimeout(this.#timer);
    if (text.length < SHORTEST) {
      this.found = 'no';
      this.list?.replaceChildren();
    } else this.#timer = window.setTimeout(() => void this.#search(text), PAUSE_MS);
  }

  async #search(text: string) {
    const { google } = this.ctx;
    if (!google || !navigator.onLine) return;
    this.found = 'looking';
    await this.updateComplete;
    const count = await google
      .search(this.list!, text, this.near, (id) => this.ctx.showGoogle(id))
      .catch(() => 0);
    if (text === this.#asked) this.found = count ? 'yes' : 'no';
  }

  override render() {
    if (!this.ctx.google) return nothing;
    const { found } = this;
    if (found === 'no') return html`<div class="list" hidden></div>`;
    // Google's own list says when it's looking; until it's here, we do.
    return html`<h3>${t({ es: 'En Google Maps', en: 'On Google Maps' })}</h3>
      <div class="list"></div>
      <p class="small muted" role="status">
        ${found === 'looking' ? t({ es: 'Buscando…', en: 'Searching…' }) : nothing}
      </p>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'google-results': GoogleResults;
  }
}
