import { css, html, LitElement } from 'lit';
import { customElement, property } from 'lit/decorators.js';

export type SheetSize = 'peek' | 'half' | 'full';

/** Pixels per millisecond that count as a flick. */
const FLICK = 0.5;

/**
 * @component On phones, the panel over the map: dragged by its top between three heights. On
 * wide screens it's just a column, and `size` does nothing.
 *
 * Properties: `size`; `locked`, always full and without a handle (screens with no map).
 * Events: `resized` (detail: the new size), after a drag or a tap on the handle.
 * Slots: `head`, which also drags; `foot`, always in sight at the bottom (don't use a sticky
 * element for that: over the map, Chrome stops painting some of it); the default one scrolls.
 */
@customElement('bottom-sheet')
export class BottomSheet extends LitElement {
  @property({ reflect: true }) size: SheetSize = 'half';
  @property({ type: Boolean, reflect: true }) locked = false;
  #drag: { y: number; height: number; at: number; lastY: number; speed: number } | null = null;

  static override styles = css`
    :host {
      display: flex;
      flex-direction: column;
      min-height: 0;
      background: var(--color-bg);
    }
    .head {
      flex: none;
    }
    .handle {
      display: none;
    }
    .scroll {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-height: 0;
      overflow: hidden auto;
      overscroll-behavior: contain;
      /* A scrollbar coming and going doesn't push the content sideways. */
      scrollbar-gutter: stable;
      scrollbar-width: thin;
    }
    ::slotted(*) {
      flex: none;
    }
    /* What asks for it fills the sheet, so its footer stays at the bottom. */
    ::slotted(.under) {
      flex: 1 0 auto;
    }
    @media (max-width: 839.98px) {
      :host {
        position: absolute;
        right: 0;
        bottom: 0;
        left: 0;
        z-index: 5;
        height: 52%;
        border-radius: 20px 20px 0 0;
        box-shadow: 0 -4px 24px rgb(10 30 55 / 0.18);
        transition: height calc(var(--dur) * 1.6) var(--ease);
        overflow: hidden;
      }
      :host([size='peek']) {
        height: 118px;
      }
      :host([size='peek'][footed]) {
        height: 188px;
      }
      :host([size='full']) {
        height: calc(100% - 12px);
      }
      :host([locked]) {
        height: 100%;
        border-radius: 0;
        box-shadow: none;
      }
      :host([dragging]) {
        transition: none;
      }
      :host(:not([locked])) .head {
        touch-action: none;
        cursor: grab;
      }
      :host(:not([locked])) .handle {
        display: grid;
        place-items: center;
        width: 100%;
        height: 24px;
        border: 0;
        padding: 0;
        background: none;
      }
      .handle::before {
        content: '';
        width: 40px;
        height: 5px;
        border-radius: 3px;
        background: var(--color-line);
      }
    }
  `;

  override render() {
    return html`<div
        class="head"
        @pointerdown=${this.#start}
        @pointermove=${this.#move}
        @pointerup=${this.#end}
        @pointercancel=${this.#end}
      >
        <button class="handle" aria-label="↕" @click=${this.#cycle}></button>
        <slot name="head"></slot>
      </div>
      <div class="scroll"><slot></slot></div>
      <slot name="foot" @slotchange=${this.#footed}></slot>`;
  }

  /** How far down its content is, to come back to it later. */
  get scrolled(): number {
    return this.renderRoot.querySelector('.scroll')?.scrollTop ?? 0;
  }

  scrollTo(top: number): void;
  scrollTo(options?: ScrollToOptions): void;
  override scrollTo(to: number | ScrollToOptions = 0) {
    this.renderRoot.querySelector('.scroll')?.scrollTo(typeof to === 'number' ? { top: to } : to);
  }

  /** New content comes in softly instead of all at once. */
  appear() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.renderRoot
      .querySelector('.scroll')
      ?.animate([{ opacity: 0, transform: 'translateY(8px)' }, {}], {
        duration: 200,
        easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)',
      });
  }

  /** Lowered, the sheet leaves room for its footer. */
  #footed = (event: Event) => {
    const { length } = (event.target as HTMLSlotElement).assignedElements();
    this.toggleAttribute('footed', length > 0);
  };

  #start(event: PointerEvent) {
    if (this.locked || getComputedStyle(this).position !== 'absolute') return;
    const { clientY: y } = event;
    this.#drag = { y, height: this.offsetHeight, at: event.timeStamp, lastY: y, speed: 0 };
  }

  #move(event: PointerEvent) {
    const drag = this.#drag;
    if (!drag) return;
    const moved = drag.y - event.clientY;
    if (!this.hasAttribute('dragging')) {
      if (Math.abs(moved) < 6) return;
      // Only now: capturing on press would swallow taps on the tabs.
      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
      this.toggleAttribute('dragging', true);
    }
    const elapsed = event.timeStamp - drag.at;
    if (elapsed > 0) drag.speed = (drag.lastY - event.clientY) / elapsed;
    drag.at = event.timeStamp;
    drag.lastY = event.clientY;
    const most = (this.parentElement ?? this).clientHeight - 12;
    this.style.height = `${Math.max(90, Math.min(most, drag.height + moved))}px`;
  }

  #end() {
    const drag = this.#drag;
    this.#drag = null;
    if (!drag || !this.hasAttribute('dragging')) return;
    const height = this.offsetHeight / (this.parentElement ?? this).clientHeight;
    this.toggleAttribute('dragging', false);
    this.style.height = '';
    const sizes: SheetSize[] = ['peek', 'half', 'full'];
    const nearest = height < 0.34 ? 0 : height < 0.75 ? 1 : 2;
    const now = sizes.indexOf(this.size);
    const next =
      Math.abs(drag.speed) > FLICK
        ? Math.max(0, Math.min(2, now + Math.sign(drag.speed)))
        : nearest;
    this.#resize(sizes[next]!);
  }

  #cycle() {
    this.#resize(this.size === 'half' ? 'full' : 'half');
  }

  #resize(size: SheetSize) {
    this.size = size;
    this.dispatchEvent(new CustomEvent<SheetSize>('resized', { detail: size }));
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'bottom-sheet': BottomSheet;
  }
}
