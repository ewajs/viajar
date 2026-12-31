import { css, html, nothing } from 'lit';
import { customElement, query, state } from 'lit/decorators.js';
import { t } from '../i18n/i18n.ts';
import { shared, ViajarElement } from './base.ts';
import { icon } from './icons.ts';
import { closeOutside, dialogStyles } from './settings-dialog.ts';

/**
 * @component A place as Google Maps tells it: photos, opinions, hours. `open(id, ours)` shows it;
 * `ours` says whether it's one we have a page for.
 */
@customElement('google-dialog')
export class GoogleDialog extends ViajarElement {
  @query('dialog') private dialog!: HTMLDialogElement;
  @query('.theirs') private card!: HTMLElement;
  @state() private is: 'looking' | 'shown' | 'failed' = 'looking';
  @state() private ours = false;

  static override styles = [
    shared,
    dialogStyles(),
    css`
      gmp-place-details {
        width: 100%;
      }
    `,
  ];

  async open(id: string, ours: boolean) {
    const { google } = this.ctx;
    if (!google) return;
    this.ours = ours;
    this.is = 'looking';
    await this.updateComplete;
    this.card.replaceChildren();
    if (!this.dialog.open) this.dialog.showModal();
    this.is = await google.show(this.card, id).then(
      () => 'shown' as const,
      () => 'failed' as const,
    );
  }

  override render() {
    return html`<dialog @click=${closeOutside} aria-labelledby="title">
      <div class="box">
        <header>
          <h2 id="title">${t({ es: 'En Google Maps', en: 'On Google Maps' })}</h2>
          <button
            class="icon-button"
            aria-label=${t({ es: 'Cerrar', en: 'Close' })}
            @click=${() => this.dialog.close()}
          >
            ${icon('close')}
          </button>
        </header>
        ${
          this.is === 'shown'
            ? this.ours
              ? nothing
              : html`<p class="small muted">
                  ${t({ es: 'Todavía no tenemos una página de este lugar.', en: 'We don’t have a page for this place yet.' })}
                </p>`
            : html`<p class="muted" role="status">
                ${
                  this.is === 'looking'
                    ? t({ es: 'Un momento…', en: 'One moment…' })
                    : t({
                        es: 'Google Maps no responde. Probá más tarde.',
                        en: 'Google Maps isn’t answering. Try later.',
                      })
                }
              </p>`
        }
        <div class="theirs"></div>
      </div>
    </dialog>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'google-dialog': GoogleDialog;
  }
}
