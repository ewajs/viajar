import { css, html, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type { PlaceNote } from '../core/notebook.ts';
import { t } from '../i18n/i18n.ts';
import { shared, ViajarElement } from './base.ts';
import { fieldStyles, moneyField, textField } from './fields.ts';
import { icon } from './icons.ts';

/** What a contact opens when tapped, if it's something one can open. */
export function contactLink(contact: string): string | null {
  if (/^https?:\/\/\S+$/i.test(contact)) return contact;
  const digits = contact.replaceAll(/[^\d+]/g, '');
  // Only when it's nearly all digits: an address has numbers too.
  return /^[\d\s()+.-]{6,}$/.test(contact) && digits.length >= 6 ? `tel:${digits}` : null;
}

/**
 * @component What the traveller writes about one place of the trip: the booking, a note, the
 * cost. Saved as each field is left; works without signal.
 *
 * Properties: `place`, its id; `stay`, whether one sleeps there (otherwise it's a visit).
 */
@customElement('note-form')
export class NoteForm extends ViajarElement {
  @property() place = '';
  @property({ type: Boolean }) stay = false;

  static override styles = [
    shared,
    fieldStyles,
    css`
      .form {
        display: grid;
        gap: 12px;
      }
      .chip {
        justify-self: start;
      }
    `,
  ];

  override render() {
    const { ctx, place, stay } = this;
    const note = ctx.trip?.notes[place] ?? {};
    const save = (change: Partial<PlaceNote>) =>
      ctx.dispatch({ type: 'set-note', place, note: change });
    const link = note.contact ? contactLink(note.contact) : null;
    return html`<div class="form">
      ${
        stay
          ? textField(
              t({ es: 'Dónde me quedo', en: 'Where I’m staying' }),
              note.stay,
              (x) => save({ stay: x }),
              {
                placeholder: t({ es: 'Hostería, cabaña, camping…', en: 'Inn, cabin, campsite…' }),
              },
            )
          : nothing
      }
      <button
        class="chip"
        aria-pressed=${note.booked === true}
        @click=${() => save({ booked: !note.booked })}
      >
        ${icon(note.booked ? 'good' : 'calendar', 18)}${
          note.booked
            ? t({ es: 'Reservado', en: 'Booked' })
            : t({ es: 'Marcar como reservado', en: 'Mark as booked' })
        }
      </button>
      ${textField(t({ es: 'Código o nombre de la reserva', en: 'Booking code or name' }), note.ref, (x) => save({ ref: x }))}
      ${textField(
        t({ es: 'Teléfono, dirección o link', en: 'Phone, address or link' }),
        note.contact,
        (x) => save({ contact: x }),
      )}
      ${
        link
          ? html`<a class="button" href=${link} target="_blank" rel="noopener"
              >${icon('out', 18)}${
                link.startsWith('tel:')
                  ? t({ es: 'Llamar', en: 'Call' })
                  : t({ es: 'Abrir el link', en: 'Open the link' })
              }</a
            >`
          : nothing
      }
      ${moneyField(
        stay
          ? t({ es: 'Costo de toda la estadía', en: 'Cost of the whole stay' })
          : t({ es: 'Entradas, para todos', en: 'Tickets, for everyone' }),
        note.cost,
        (cost) => {
          save({ cost });
          ctx.dispatch({ type: 'set-budget', budget: {}, today: ctx.today });
        },
      )}
      ${textField(t({ es: 'Notas', en: 'Notes' }), note.text, (x) => save({ text: x }), {
        long: true,
      })}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'note-form': NoteForm;
  }
}
