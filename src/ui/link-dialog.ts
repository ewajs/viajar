import { css, html, nothing } from 'lit';
import { customElement, query, state } from 'lit/decorators.js';
import { t } from '../i18n/i18n.ts';
import { shared, ViajarElement } from './base.ts';
import { fieldStyles } from './fields.ts';
import { icon } from './icons.ts';
import { closeOutside, dialogStyles } from './settings-dialog.ts';

/**
 * @component Where a trip's link is pasted. An installed app can't be opened by a link on every
 * phone (never on an iPhone), and it doesn't share its trips with the browser, so this is how a
 * shared trip gets in. `open()` shows it.
 *
 * Fires `open-link` (detail: the text, whatever it is).
 */
@customElement('link-dialog')
export class LinkDialog extends ViajarElement {
  @query('dialog') private dialog!: HTMLDialogElement;
  @query('textarea') private input!: HTMLTextAreaElement;
  @state() private blocked = false;

  static override styles = [
    shared,
    dialogStyles(),
    fieldStyles,
    css`
      .box {
        display: grid;
        gap: 12px;
        padding-top: 20px;
      }
      textarea {
        word-break: break-all;
      }
    `,
  ];

  open() {
    this.input.value = '';
    this.blocked = false;
    this.dialog.showModal();
  }

  async #paste() {
    try {
      this.input.value = await navigator.clipboard.readText();
      this.#submit();
    } catch {
      // Not every browser lets a page read it; pasting by hand always works.
      this.blocked = true;
      this.input.focus();
    }
  }

  #submit() {
    const detail = this.input.value.trim();
    if (!detail) return this.input.focus();
    this.dialog.close();
    this.dispatchEvent(new CustomEvent<string>('open-link', { detail }));
  }

  override render() {
    return html`<dialog @click=${closeOutside} aria-labelledby="title">
      <div class="box">
        <h2 id="title">${t({ es: 'Abrir un viaje compartido', en: 'Open a shared trip' })}</h2>
        <p class="muted small">
          ${t({
            es: 'Copiá el link que te mandaron y pegalo acá. Se suma a tus viajes sin tocar los que ya tenés.',
            en: 'Copy the link you were sent and paste it here. It’s added to your trips and leaves the others alone.',
          })}
        </p>
        <button class="button primary wide" @click=${() => this.#paste()}>
          ${icon('copy', 18)}${t({ es: 'Pegar el link copiado', en: 'Paste the copied link' })}
        </button>
        ${
          this.blocked
            ? html`<p class="small">
                ${t({
                  es: 'El teléfono no nos deja leer lo copiado: mantené apretado el cuadro y elegí Pegar.',
                  en: 'Your phone won’t let us read what you copied: press and hold the box and choose Paste.',
                })}
              </p>`
            : nothing
        }
        <label class="field"
          >${t({ es: 'O pegalo a mano', en: 'Or paste it by hand' })}
          <textarea rows="2" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>
        </label>
        <button class="button wide" @click=${() => this.#submit()}>
          ${t({ es: 'Abrir', en: 'Open' })}
        </button>
      </div>
    </dialog>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'link-dialog': LinkDialog;
  }
}
