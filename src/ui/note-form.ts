import { css, html, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type { PlaceNote } from '../core/notebook.ts';
import { t } from '../i18n/i18n.ts';
import { shared, ViajarElement } from './base.ts';
import { fieldStyles, moneyField, textField } from './fields.ts';
import { icon } from './icons.ts';
import { noteActions, spotOf, written } from './written.ts';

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
      .actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .actions:empty {
        display: none;
      }
    `,
  ];

  override render() {
    const { ctx, place, stay } = this;
    const note = ctx.trip?.notes[place] ?? {};
    const map = spotOf(note);
    const save = (change: Partial<PlaceNote>) =>
      ctx.dispatch({ type: 'set-note', place, note: change });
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
        t({
          es: 'Teléfono, dirección o link de Google Maps',
          en: 'Phone, address or Google Maps link',
        }),
        note.contact,
        (x) => save({ contact: x }),
      )}
      ${map ? html`<p>${written(ctx, map)}</p>` : nothing}
      <div class="actions">${noteActions(ctx, note)}</div>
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
