import { css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { weekdayOf } from '../core/dates.ts';
import { suggestDay } from '../core/planner/arrange.ts';
import {
  arrivalIdeas,
  fillDays,
  joinIdeas,
  tripIdeas,
  whyNot,
  type JoinIdea,
  type NotOffered,
  type TripIdea,
} from '../core/planner/days.ts';
import { ANY, filterIdeas, isFiltering, type IdeaFilter } from '../core/planner/filter.ts';
import type { Day } from '../core/planner/read.ts';
import { scheduleOf } from '../core/planner/schedule.ts';
import { hoursBetween, usedIn, visitOf } from '../core/planner/world.ts';
import { kindOf, type Bilingual } from '../core/places.ts';
import type { Stop } from '../core/trip.ts';
import { t } from '../i18n/i18n.ts';
import { placeIn, shared, ViajarElement } from './base.ts';
import './day-timeline.ts';
import { hours, list, rounded } from './format.ts';
import './idea-filters.ts';
import { icon } from './icons.ts';
import { thumb, unmissable } from './parts.ts';
import { addToDay, dayName, planningDay } from './planning.ts';
import { matches } from './search.ts';
import { BEST_TEXT, KIND_TEXT } from './texts.ts';

/** Shown at first, and more each time it's asked. */
const PAGE = 8;

const NOT_OFFERED: Record<NotOffered, Bilingual> = {
  days: { es: 'Lleva varios días', en: 'Takes several days' },
  'no-road': { es: 'No conocemos un camino', en: 'We know of no road' },
  far: { es: 'Más lejos de lo que elegiste', en: 'Farther than you chose' },
  'tour-far': { es: 'La excursión sale de lejos', en: 'The tour leaves from far away' },
  long: { es: 'Demasiado para un día', en: 'Too much for a day' },
  gravel: { es: 'Mucho ripio', en: 'A lot of gravel' },
  rough: { es: 'Pide vehículo alto', en: 'Needs a high vehicle' },
  closed: { es: 'Cerrado en esa época', en: 'Closed at that time of year' },
  season: { es: 'No es la época', en: 'Not the right time of year' },
};

interface Row {
  readonly id: string;
  /** How far, and how long there. */
  readonly cost: string;
  readonly problem?: string;
  readonly used?: boolean;
  readonly blocked?: boolean;
}

/**
 * @component Planning one day at a stop: what it has, in hours, and what there is around to put in
 * it, the nearest and best first. The days to choose from are in `day-strip`, always in sight.
 * Searching finds any place, and says why it isn't offered.
 *
 * Properties: `stop`, which of the plan's stops; `day`, which of its days, 0 being the first whole
 * one and -1 the one one arrives.
 * Fires `places-shown` (detail: the ids offered) for the map to follow.
 */
@customElement('days-view')
export class DaysView extends ViajarElement {
  @property({ type: Number }) stop = 0;
  @property({ type: Number }) day = 0;
  @state() private text = '';
  @state() private filter: IdeaFilter = ANY;
  @state() private shown = PAGE;
  /** What's been suggested for the day already, so that asking again brings something else. */
  #seen: string[] = [];
  #told: string | null = null;

  static override styles = [
    shared,
    css`
      :host {
        padding: 4px 16px 28px;
      }
      .plan {
        padding: 12px 14px;
      }
      .plan h2 {
        margin: 0;
      }
      .plan .row {
        align-items: flex-start;
      }
      .plan .button {
        flex: none;
        min-height: 40px;
        padding: 0 14px;
      }
      .search {
        position: relative;
        margin-top: 10px;
      }
      .search input {
        width: 100%;
        height: 46px;
        border: 1px solid var(--color-line);
        border-radius: 999px;
        padding: 0 16px 0 42px;
        background: var(--color-surface);
        color: var(--color-text);
        font: 400 1rem var(--font-ui);
      }
      .search .icon {
        position: absolute;
        top: 13px;
        left: 14px;
        color: var(--color-muted);
      }
      h2 {
        margin-top: 22px;
        font-size: 1.1rem;
      }
      h3 {
        margin: 20px 0 0;
        color: var(--color-muted);
        font: 600 0.78rem var(--font-ui);
        letter-spacing: 0.05em;
        text-transform: uppercase;
      }
      li {
        display: grid;
        grid-template-columns: 64px 1fr auto;
        align-items: center;
        gap: 12px;
        border-bottom: 1px solid var(--color-line);
        padding: 10px 0;
      }
      .what {
        min-width: 0;
        border: 0;
        padding: 0;
        background: none;
        line-height: 1.35;
        text-align: left;
      }
      .cost {
        color: var(--color-accent-strong);
        font-size: 0.85rem;
        font-weight: 600;
      }
      .add {
        border-color: var(--color-accent-strong);
        color: var(--color-accent-strong);
      }
      .fill {
        margin-top: 14px;
      }
    `,
  ];

  override willUpdate(changed: Map<string, unknown>) {
    if (!changed.has('day') && !changed.has('stop')) return;
    this.text = '';
    this.shown = PAGE;
    this.#seen = [];
    // The root forgot what was listed when the day changed.
    this.#told = null;
  }

  #tell(ids: readonly string[]) {
    if (this.#told === ids.join()) return;
    this.#told = ids.join();
    queueMicrotask(() =>
      this.dispatchEvent(new CustomEvent<readonly string[]>('places-shown', { detail: ids })),
    );
  }

  override render() {
    const { ctx } = this;
    const stop = ctx.trip?.plan.stops[this.stop];
    const day = planningDay(ctx);
    if (!stop || !day) return nothing;
    return html`${this.#plan(stop, day)} ${this.#ideas(stop, day)}`;
  }

  // ---- The day

  #plan(stop: Stop, day: Day) {
    const { ctx } = this;
    const { plan, query, loved, maybe } = ctx.trip!;
    const { slots, start, end, arrival } = scheduleOf(ctx.world, query, plan, day, ctx.habits);
    const ids = day.trip ?? [];
    const when =
      arrival !== null
        ? t({ es: `Llegan a las ${rounded(arrival)}`, en: `You arrive at ${rounded(arrival)}` })
        : slots.length
          ? t({
              es: `De ${rounded(start)} a ${rounded(end)}`,
              en: `From ${rounded(start)} to ${rounded(end)}`,
            })
          : t({ es: 'Día libre', en: 'A free day' });
    const suggest = () => {
      const wishes = { yes: loved, maybe };
      const ask = (seen: readonly string[]) =>
        suggestDay(ctx.world, query, plan, this.stop, this.day, day.date, wishes, seen);
      // Once everything has been suggested, it starts over.
      let next = ask(this.#seen);
      if (!next && this.#seen.length) {
        this.#seen = [];
        next = ask([]);
      }
      if (!next)
        return ctx.toast(
          t({
            es: 'No tenemos otra idea para este día. Buscá abajo, o cambiá los filtros.',
            en: 'We have no other idea for this day. Look below, or change the filters.',
          }),
        );
      const stays = next.stops[this.stop]!;
      const got = (this.day < 0 ? stays.arrival : stays.trips[this.day]) ?? [];
      this.#seen = [...this.#seen, ...got];
      ctx.edit(next, list(got.map((id) => t(placeIn(ctx, id).name))));
    };
    const free = stop.nights - 1 - stop.trips.filter((d) => d.length).length;
    return html`<section class="card plan">
      <div class="row">
        <div class="grow">
          <h2>${dayName(day)}</h2>
          <p class="small muted">${when}</p>
        </div>
        <button class="button" @click=${suggest}>
          ${icon('spark', 18)}${
            ids.length
              ? t({ es: 'Otra idea', en: 'Another idea' })
              : t({ es: 'Sugerime este día', en: 'Suggest this day' })
          }
        </button>
      </div>
      <day-timeline .ctx=${ctx} .day=${day}></day-timeline>
      ${
        free > 1
          ? html`<button
              class="button quiet"
              style="margin-left:-10px"
              @click=${() =>
                ctx.edit(
                  {
                    ...plan,
                    stops: plan.stops.with(
                      this.stop,
                      fillDays(ctx.world, query, stop, this.#firstFull(day), {
                        used: usedIn(plan),
                        loved: new Set([...loved, ...maybe]),
                      }),
                    ),
                  },
                  t({ es: 'Días completados', en: 'Days filled' }),
                )}
            >
              ${t({ es: `Llenar los ${free} días libres`, en: `Fill the ${free} free days` })}
            </button>`
          : nothing
      }
    </section>`;
  }

  /** The date of the stop's first whole day. */
  #firstFull(day: Day): string {
    const first = new Date(`${day.date}T00:00:00Z`);
    first.setUTCDate(first.getUTCDate() - day.index + 1);
    return first.toISOString().slice(0, 10);
  }

  // ---- What there is around

  #ideas(stop: Stop, day: Day) {
    const { ctx } = this;
    const { plan, query, loved, maybe } = ctx.trip!;
    const { world } = ctx;
    const ids = day.trip ?? [];
    const used = usedIn(plan);
    const all: readonly (TripIdea | JoinIdea)[] = ids.length
      ? day.index === 0
        ? []
        : joinIdeas(world, query, stop.id, ids, used)
      : day.index === 0
        ? arrivalIdeas(world, query, stop.id, used)
        : tripIdeas(world, query, stop.id, used);
    const searching = this.text.trim() !== '';
    const found = filterIdeas(world, query, stop.id, all, this.filter);
    const wish = (id: string) => loved.includes(id) || maybe.includes(id);
    const town = (id: string) => placeIn(ctx, id).role === 'stay';
    const groups: [string, readonly TripIdea[]][] = [
      [t({ es: 'Lo que marcaron', en: 'What you marked' }), found.filter((i) => wish(i.id))],
      [
        t({ es: 'Para hacer', en: 'To do' }),
        found.filter((i) => !wish(i.id) && !town(i.id)).slice(0, this.shown),
      ],
      [
        t({ es: 'Pueblos para pasear', en: 'Towns to stroll' }),
        found.filter((i) => !wish(i.id) && town(i.id)).slice(0, Math.ceil(this.shown / 2)),
      ],
    ];
    const results = searching ? this.#found(stop) : [];
    this.#tell(searching ? results.slice(0, PAGE).map((r) => r.id) : found.map((i) => i.id));
    const shown = groups.reduce((sum, [, ideas]) => sum + ideas.length, 0);
    const names = list(ids.map((id) => t(placeIn(ctx, id).name)));
    return html`
      <h2>
        ${
          ids.length
            ? t({ es: `Va bien con ${names}`, en: `Goes well with ${names}` })
            : day.index === 0
              ? t({ es: 'Para lo que queda del día', en: 'For what’s left of the day' })
              : t({ es: `Para el ${dayName(day)}`, en: `For ${dayName(day)}` })
        }
      </h2>
      <div class="search">
        ${icon('search')}
        <input
          type="search"
          placeholder=${t({ es: 'Buscar cualquier lugar', en: 'Search for any place' })}
          aria-label=${t({ es: 'Buscar cualquier lugar', en: 'Search for any place' })}
          .value=${this.text}
          @input=${(e: Event) => (this.text = (e.target as HTMLInputElement).value)}
        />
      </div>
      ${
        searching
          ? html`${
                results.length
                  ? html`<ul>
                      ${results.slice(0, PAGE * 2).map((row) => this.#row(row))}
                    </ul>`
                  : this.#nothing(
                      t({ es: 'No tenemos ese lugar.', en: 'We don’t have that place.' }),
                    )
              }
              <google-results
                .ctx=${ctx}
                .text=${this.text}
                .near=${placeIn(ctx, stop.id).pos}
              ></google-results>`
          : html`<idea-filters
                .value=${this.filter}
                .kinds=${[...new Set(all.map((i) => kindOf(placeIn(ctx, i.id))))]}
                @filter=${(e: CustomEvent<IdeaFilter>) => {
                  this.filter = e.detail;
                  this.shown = PAGE;
                }}
              ></idea-filters>
              ${groups.map(([title, ideas]) =>
                ideas.length
                  ? html`<h3>${title}</h3>
                      <ul>
                        ${ideas.map((i) => this.#row(this.#offer(stop, day, i)))}
                      </ul>`
                  : nothing,
              )}
              ${shown ? nothing : this.#nothing(this.#why(ids.length > 0, day))}
              ${
                found.length > shown
                  ? html`<button class="button wide fill" @click=${() => (this.shown += PAGE * 2)}>
                      ${t({ es: `Ver más (${found.length - shown})`, en: `Show more (${found.length - shown})` })}
                    </button>`
                  : nothing
              }`
      }
    `;
  }

  #nothing = (text: string) => html`<p class="muted" style="padding:14px 0">${text}</p>`;

  #why(busy: boolean, day: Day): string {
    if (isFiltering(this.filter))
      return t({
        es: 'Nada con esos filtros. Sacá alguno.',
        en: 'Nothing with those filters. Drop one.',
      });
    if (busy)
      return t({
        es: 'Nada más entra cómodo en este día. Buscá un lugar si querés sumarlo igual.',
        en: 'Nothing else fits well in this day. Search for a place to add it anyway.',
      });
    if (day.index === 0)
      return t({
        es: 'No hay nada liviano tan cerca. Es una buena tarde para no hacer nada.',
        en: 'There’s nothing light that near. A good afternoon to do nothing.',
      });
    const far = hours(this.ctx.query.tripHours);
    return t({
      es: `No hay más lugares a ${far} o menos. Buscá uno, o cambiá esa distancia en el pedido.`,
      en: `No more places within ${far}. Search for one, or change that distance in the request.`,
    });
  }

  #offer(stop: Stop, day: Day, idea: TripIdea | JoinIdea): Row {
    const { ctx } = this;
    const { hours: there } = visitOf(ctx.world, ctx.trip!.query, idea.id, stop.id);
    const { openDays } = placeIn(ctx, idea.id);
    const far =
      'extraHours' in idea
        ? idea.extraHours < 0.1
          ? t({ es: 'Queda de paso', en: 'On the way' })
          : t({
              es: `Suma ${hours(idea.extraHours)} de ruta`,
              en: `${hours(idea.extraHours)} more road`,
            })
        : idea.driveHours < 0.05
          ? t({ es: 'Sale de acá', en: 'From here' })
          : t({ es: `A ${hours(idea.driveHours / 2)}`, en: `${hours(idea.driveHours / 2)} away` });
    return {
      id: idea.id,
      cost: `${far} · ${t({ es: `${hours(there)} ahí`, en: `${hours(there)} there` })}`,
      ...(openDays &&
        !openDays.includes(weekdayOf(day.date)) && {
          problem: t({ es: 'No abre ese día', en: 'Closed that day' }),
        }),
    };
  }

  /** Any place by name, closest first, with why it isn't offered. */
  #found(stop: Stop): Row[] {
    const { ctx } = this;
    const { plan, query } = ctx.trip!;
    const used = usedIn(plan);
    return [...ctx.world.places.values()]
      .filter(
        (p) =>
          p.id !== stop.id && p.role !== 'stopover' && matches(this.text, p.name.es, p.name.en),
      )
      .map((p) => ({ p, far: hoursBetween(ctx.world, query, stop.id, p.id) }))
      .sort((x, y) => x.far - y.far)
      .map(({ p, far }) => {
        const reason = whyNot(ctx.world, query, stop.id, p.id);
        return {
          id: p.id,
          cost: Number.isFinite(far) ? t({ es: `A ${hours(far)}`, en: `${hours(far)} away` }) : '',
          used: used.has(p.id),
          blocked: reason === 'no-road',
          ...(reason && { problem: t(NOT_OFFERED[reason]) }),
        };
      });
  }

  #row({ id, cost, problem, used, blocked }: Row) {
    const { ctx } = this;
    const place = placeIn(ctx, id);
    const name = t(place.name);
    const { activity, effort } = visitOf(ctx.world, ctx.trip!.query, id, this.#base());
    const what = activity ? t(activity.what) : t(KIND_TEXT[kindOf(place)]);
    return html`<li data-place=${id}>
      ${thumb(ctx, id)}
      <button class="what" @click=${() => ctx.showPlace(id)}>
        <b>${name}</b> ${place.worth === 3 ? unmissable() : nothing}<br />
        <span class="cost">${cost}</span
        ><span class="small muted"
          >${effort === 3 ? t({ es: ' · exigente', en: ' · hard' }) : ''}${
            activity?.best ? ` · ${t(BEST_TEXT[activity.best])}` : ''
          }</span
        ><br />
        <span class="small muted">${what}</span>
        ${problem ? html`<br /><span class="badge warn">${problem}</span>` : nothing}
      </button>
      ${
        used
          ? html`<span class="badge">${t({ es: 'En tu viaje', en: 'In your trip' })}</span>`
          : html`<button
              class="icon-button add"
              ?disabled=${blocked}
              aria-label=${t({ es: `Sumar ${name}`, en: `Add ${name}` })}
              @click=${() => {
                addToDay(ctx, id);
                this.text = '';
                this.shown = PAGE;
              }}
            >
              ${icon('plus')}
            </button>`
      }
    </li>`;
  }

  #base = () => this.ctx.trip!.plan.stops[this.stop]!.id;
}

declare global {
  interface HTMLElementTagNameMap {
    'days-view': DaysView;
  }
}
