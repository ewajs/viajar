import { css, html } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import type { Credit } from '../core/providers.ts';
import { THEMES, type Mode, type Settings, type Theme } from '../core/state.ts';
import { language, t } from '../i18n/i18n.ts';
import { shared, ViajarElement } from './base.ts';
import { icon } from './icons.ts';

const THEME_TEXT: Record<Theme, { es: string; en: string }> = {
  argento: { es: 'Argento', en: 'Argento' },
  yerba: { es: 'Yerba', en: 'Yerba' },
  quebrada: { es: 'Quebrada', en: 'Quebrada' },
};

/**
 * @component Look, language, offline copy and credits. `open()` shows it.
 *
 * Properties: `credits`; `version`; `saveOffline`, which stores everything the trip needs and
 * reports progress from 0 to 1.
 */
@customElement('settings-dialog')
export class SettingsDialog extends ViajarElement {
  @property({ attribute: false }) credits: readonly Credit[] = [];
  @property() version = '';
  @property({ attribute: false }) saveOffline!: (progress: (done: number) => void) => Promise<void>;
  @query('dialog') private dialog!: HTMLDialogElement;
  @state() private saving: number | 'done' | 'failed' | null = null;

  static override styles = [
    shared,
    dialogStyles(),
    css`
      .sample {
        display: inline-flex;
        overflow: hidden;
        width: 26px;
        height: 26px;
        border: 1px solid var(--color-line);
        border-radius: 50%;
      }
      .sample i {
        flex: 1;
        background: var(--color-accent);
      }
      .sample i + i {
        background: var(--color-surface);
      }
      .toggle {
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 48px;
      }
      .toggle input {
        width: 22px;
        height: 22px;
        accent-color: var(--color-accent-strong);
      }
      .credits li {
        padding: 4px 0;
      }
    `,
  ];

  open() {
    this.dialog.showModal();
  }

  #set(settings: Partial<Settings>) {
    this.ctx.dispatch({ type: 'set-settings', settings });
  }

  override render() {
    const { settings } = this.ctx.state;
    const modes: [Mode, string][] = [
      ['auto', t({ es: 'Como el sistema', en: 'Same as system' })],
      ['light', t({ es: 'Claro', en: 'Light' })],
      ['dark', t({ es: 'Oscuro', en: 'Dark' })],
    ];
    return html`<dialog @click=${closeOutside} aria-labelledby="title">
      <div class="box">
        <header>
          <h2 id="title">${t({ es: 'Ajustes', en: 'Settings' })}</h2>
          <button
            class="icon-button"
            aria-label=${t({ es: 'Cerrar', en: 'Close' })}
            @click=${() => this.dialog.close()}
          >
            ${icon('close')}
          </button>
        </header>
        <h3>${t({ es: 'Idioma', en: 'Language' })}</h3>
        <div class="chips">
          ${(['es', 'en'] as const).map(
            (id) =>
              html`<button
                class="chip"
                lang=${id}
                aria-pressed=${language() === id}
                @click=${() => this.#set({ language: id })}
              >
                ${id === 'es' ? 'Español' : 'English'}
              </button>`,
          )}
        </div>
        <h3>${t({ es: 'Colores', en: 'Colours' })}</h3>
        <div class="chips">
          ${THEMES.map(
            (id) =>
              html`<button
                class="chip"
                aria-pressed=${settings.theme === id}
                @click=${() => this.#set({ theme: id })}
              >
                <span class="sample" data-theme=${id}><i></i><i></i></span>${t(THEME_TEXT[id])}
              </button>`,
          )}
        </div>
        <div class="chips" style="margin-top:8px">
          ${modes.map(
            ([id, text]) =>
              html`<button
                class="chip"
                aria-pressed=${settings.mode === id}
                @click=${() => this.#set({ mode: id })}
              >
                ${text}
              </button>`,
          )}
        </div>
        <h3>${t({ es: 'Mapa', en: 'Map' })}</h3>
        <label class="toggle">
          <input
            type="checkbox"
            .checked=${settings.stations}
            @change=${(e: Event) => this.#set({ stations: (e.target as HTMLInputElement).checked })}
          />
          ${t({ es: 'Mostrar las estaciones de servicio', en: 'Show fuel stations' })}
        </label>
        <h3>${t({ es: 'Sin señal', en: 'Without signal' })}</h3>
        <p class="small muted">
          ${t({
            es: 'Los lugares, las rutas y los tiempos ya funcionan sin conexión. Esto baja también el mapa y las fotos.',
            en: 'Places, routes and times already work offline. This also downloads the map and photos.',
          })}
        </p>
        <button
          class="button"
          ?disabled=${typeof this.saving === 'number'}
          @click=${this.#download}
        >
          ${icon(this.saving === 'done' ? 'check' : 'download', 18)}${this.#downloadText()}
        </button>
        <h3>${t({ es: 'Créditos', en: 'Credits' })}</h3>
        <ul class="credits small">
          ${this.credits.map(
            (c) => html`<li><a href=${c.url} target="_blank" rel="noopener">${c.text}</a></li>`,
          )}
          <li class="muted">
            ${t({
              es: 'Cada foto dice de quién es y su licencia. Los textos son nuestros; los tiempos, el gusto y la cantidad de gente son estimaciones.',
              en: 'Each photo says whose it is and its licence. The texts are ours; times, fit and crowds are estimates.',
            })}
          </li>
          <li>
            <a href="https://github.com/ewajs/viajar" target="_blank" rel="noopener"
              >Viajar ${this.version}</a
            >
          </li>
        </ul>
      </div>
    </dialog>`;
  }

  #downloadText() {
    if (typeof this.saving === 'number') return `${Math.round(this.saving * 100)} %`;
    if (this.saving === 'done')
      return t({ es: 'Listo para ir sin señal', en: 'Ready to go offline' });
    if (this.saving === 'failed')
      return t({ es: 'Faltó algo. Probar de nuevo', en: 'Something’s missing. Try again' });
    return t({ es: 'Bajar todo', en: 'Download everything' });
  }

  async #download() {
    this.saving = 0;
    try {
      await this.saveOffline((done) => (this.saving = done));
      this.saving = 'done';
    } catch {
      this.saving = 'failed';
    }
  }
}

/** A click on the backdrop closes: it lands on the dialog itself, outside its box. */
export function closeOutside(event: MouseEvent) {
  if (event.target === event.currentTarget) (event.currentTarget as HTMLDialogElement).close();
}

/** How every dialog looks. */
export function dialogStyles() {
  return css`
    dialog {
      width: min(460px, calc(100vw - 24px));
      max-height: calc(100dvh - 48px);
      border: 0;
      border-radius: 20px;
      padding: 0;
      background: var(--color-surface);
      color: var(--color-text);
      box-shadow: var(--shadow);
    }
    dialog::backdrop {
      background: rgb(10 25 45 / 0.45);
    }
    dialog[open] {
      animation: appear var(--dur) var(--ease);
    }
    @keyframes appear {
      from {
        opacity: 0;
        transform: translateY(12px);
      }
    }
    .box {
      padding: 12px 18px 22px;
    }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    header .icon-button {
      margin-right: -10px;
      border: 0;
      background: none;
    }
    .box h3 {
      margin: 20px 0 8px;
    }
    .box p + .button {
      margin-top: 10px;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'settings-dialog': SettingsDialog;
  }
}
