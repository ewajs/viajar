import { css, html, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { fitOf, hoursBetween, tripMonth, usedIn } from '../core/planner/world.ts';
import { REGIONS, PROVINCES, TAGS, type Place, type Region, type Tag } from '../core/places.ts';
import { t } from '../i18n/i18n.ts';
import { placeIn, shared, ViajarElement } from './base.ts';
import { count } from './format.ts';
import { icon } from './icons.ts';
import { draftBadge, thumb, why } from './parts.ts';
import { matches } from './search.ts';
import { CROWD_TEXT, TAG_TEXT } from './texts.ts';

type Sort = 'fit' | 'popular' | 'quiet' | 'near' | 'name';

/** Drawn at once; the rest as one scrolls. */
const PAGE = 40;
/** Up to this many of ours, Google's are offered under them. */
const FEW = 12;

/**
 * @component Every place, to search, filter and sort. One row of kinds; everything else is
 * behind "Filtros", so the list starts right away.
 *
 * Fires `places-shown` (detail: the ids that pass the filters) for the map to follow.
 */
@customElement('places-view')
export class PlacesView extends ViajarElement {
  @state() private text = '';
  @state() private tags: readonly Tag[] = [];
  @state() private region: Region | '' | null = null;
  @state() private sort: Sort = 'fit';
  @state() private paved = false;
  @state() private calm = false;
  @state() private lovedOnly = false;
  @state() private filtersOpen = false;
  @state() private shown = PAGE;
  #told = '';

  static override styles = [
    shared,
    css`
      :host {
        padding: 12px 16px 32px;
      }
      .search {
        position: relative;
        flex: 1;
        min-width: 0;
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
      .scroll {
        display: flex;
        gap: 8px;
        margin: 10px -16px 0;
        padding: 0 16px 2px;
        overflow-x: auto;
        scrollbar-width: none;
      }
      .filters {
        display: grid;
        gap: 12px;
        margin-top: 12px;
        border: 1px solid var(--color-line);
        border-radius: var(--radius);
        padding: 14px;
        background: var(--color-raised);
      }
      .filters label {
        display: grid;
        gap: 4px;
        font-size: 0.85rem;
        font-weight: 600;
      }
      select {
        height: 44px;
        border: 1px solid var(--color-line);
        border-radius: var(--radius-small);
        padding: 0 10px;
        background: var(--color-surface);
        color: var(--color-text);
        font: 500 1rem var(--font-ui);
      }
      .total {
        margin: 14px 0 2px;
      }
      li {
        display: flex;
        align-items: center;
        border-bottom: 1px solid var(--color-line);
      }
      .open {
        display: flex;
        flex: 1;
        align-items: center;
        gap: 12px;
        min-width: 0;
        border: 0;
        padding: 10px 0;
        background: none;
        text-align: left;
      }
      .thumb {
        width: 84px;
        height: 64px;
      }
      .open > span {
        min-width: 0;
      }
      .open b {
        font: 700 1.02rem/1.25 var(--font-display);
      }
      .icon-button {
        border: 0;
        background: none;
        color: var(--color-muted);
      }
      .icon-button[aria-pressed='true'] {
        color: var(--color-sun);
      }
    `,
  ];

  #found(): Place[] {
    const { ctx } = this;
    const { query, loved } = ctx;
    const month = tripMonth(query);
    // Exploring starts from the whole country; a trip, from its own regions.
    const own = ctx.trip ? query.regions : [];
    const regions = this.region === null ? own : this.region ? [this.region] : [];
    const found = [...ctx.world.places.values()].filter(
      (p) =>
        p.role !== 'stopover' &&
        p.id !== query.origin &&
        // Looking for something by name looks everywhere.
        (this.text || !regions.length || regions.includes(PROVINCES[p.province].region)) &&
        this.tags.every((tag) => p.tags.includes(tag)) &&
        (!this.paved || p.access === 'paved') &&
        (!this.calm || p.crowd[month]! <= 2) &&
        (!this.lovedOnly || loved.includes(p.id)) &&
        matches(this.text, p.name.es, p.name.en, PROVINCES[p.province].name),
    );
    const near = (p: Place) => hoursBetween(ctx.world, query, query.origin, p.id);
    const by: Record<Sort, (p: Place) => number> = {
      fit: (p) => -fitOf(p, query).score,
      popular: (p) => ctx.popularity.get(p.id) ?? Infinity,
      quiet: (p) => p.crowd[month]! - fitOf(p, query).score,
      near,
      name: () => 0,
    };
    const value = new Map(found.map((p) => [p.id, by[this.sort](p)]));
    return found.sort((x, y) => {
      const [a, b] = [value.get(x.id)!, value.get(y.id)!];
      return a === b ? t(x.name).localeCompare(t(y.name)) : a - b;
    });
  }

  override render() {
    const found = this.#found();
    const ids = found.map((p) => p.id);
    if (this.#told !== ids.join()) {
      this.#told = ids.join();
      queueMicrotask(() =>
        this.dispatchEvent(new CustomEvent<string[]>('places-shown', { detail: ids })),
      );
    }
    const extra =
      Number(this.paved) +
      Number(this.calm) +
      Number(this.lovedOnly) +
      Number(this.region !== null);
    return html`
      <div class="row">
        <div class="search">
          ${icon('search')}
          <input
            type="search"
            placeholder=${t({ es: 'Buscar un lugar', en: 'Search for a place' })}
            aria-label=${t({ es: 'Buscar un lugar', en: 'Search for a place' })}
            .value=${this.text}
            @input=${(e: Event) => (this.text = (e.target as HTMLInputElement).value)}
          />
        </div>
        <button
          class="button"
          aria-expanded=${this.filtersOpen}
          @click=${() => (this.filtersOpen = !this.filtersOpen)}
        >
          ${icon('filters', 18)}${t({ es: 'Filtros', en: 'Filters' })}${extra ? ` (${extra})` : ''}
        </button>
      </div>
      <div class="scroll">
        ${TAGS.map((tag) => {
          const { icon: name, ...text } = TAG_TEXT[tag];
          const on = this.tags.includes(tag);
          return html`<button
            class="chip"
            aria-pressed=${on}
            @click=${() =>
              (this.tags = on ? this.tags.filter((x) => x !== tag) : [...this.tags, tag])}
          >
            ${icon(name, 17)}${t(text)}
          </button>`;
        })}
      </div>
      ${this.filtersOpen ? this.#filters() : nothing}
      <p class="total muted small" role="status">
        ${count(found.length, { es: 'lugar', en: 'place' }, { es: 'lugares', en: 'places' })}
        ${
          this.sort === 'popular'
            ? t({ es: '· por visitas en Wikipedia', en: '· by views on Wikipedia' })
            : nothing
        }
      </p>
      ${
        found.length
          ? html`<ul>
              ${found.slice(0, this.shown).map((p) => this.#place(p))}
            </ul>`
          : html`<p class="muted" style="padding:20px 0">
              ${t({ es: 'Nada con esos filtros. Sacá alguno.', en: 'Nothing with those filters. Drop one.' })}
            </p>`
      }
      ${
        // Past a long list nobody would see it; a name brings a short one.
        found.length <= FEW
          ? html`<google-results .ctx=${this.ctx} .text=${this.text}></google-results>`
          : nothing
      }
      ${
        found.length > this.shown
          ? html`<button
              class="button wide"
              style="margin-top:14px"
              @click=${() => (this.shown += PAGE)}
            >
              ${t({ es: 'Ver más', en: 'Show more' })}
            </button>`
          : nothing
      }
    `;
  }

  #filters() {
    const regions = this.ctx.trip ? this.ctx.query.regions : [];
    const check = (key: 'paved' | 'calm' | 'lovedOnly', text: string) =>
      html`<button class="chip" aria-pressed=${this[key]} @click=${() => (this[key] = !this[key])}>
        ${text}
      </button>`;
    const sorts: [Sort, string][] = [
      ['fit', t({ es: 'Lo más para vos', en: 'Best fit for you' })],
      ['popular', t({ es: 'Más conocidos', en: 'Best known' })],
      ['quiet', t({ es: 'Menos gente', en: 'Fewest people' })],
      ['near', t({ es: 'Más cerca de la salida', en: 'Closest to the start' })],
      ['name', t({ es: 'Nombre', en: 'Name' })],
    ];
    return html`<div class="filters">
      <label
        >${t({ es: 'Ordenar por', en: 'Sort by' })}
        <select
          @change=${(e: Event) => (this.sort = (e.target as HTMLSelectElement).value as Sort)}
        >
          ${sorts.map(([id, text]) => html`<option value=${id} ?selected=${id === this.sort}>${text}</option>`)}
        </select></label
      >
      <label
        >${t({ es: 'Zona', en: 'Area' })}
        <select
          @change=${(e: Event) => {
            const { value } = e.target as HTMLSelectElement;
            this.region = value === 'trip' ? null : (value as Region | '');
          }}
        >
          <option value="trip" ?selected=${this.region === null}>
            ${
              regions.length
                ? t({ es: 'La que elegiste', en: 'The one you chose' })
                : t({ es: 'Todo el país', en: 'The whole country' })
            }
          </option>
          ${
            regions.length
              ? html`<option value="" ?selected=${this.region === ''}>
                  ${t({ es: 'Todo el país', en: 'The whole country' })}
                </option>`
              : nothing
          }
          ${Object.entries(REGIONS).map(
            ([id, name]) =>
              html`<option value=${id} ?selected=${id === this.region}>${t(name)}</option>`,
          )}
        </select></label
      >
      <div class="chips">
        ${check('paved', t({ es: 'Todo asfalto', en: 'All paved' }))}
        ${check('calm', t({ es: 'Con poca gente', en: 'Few people' }))}
        ${check('lovedOnly', t({ es: 'Mis favoritos', en: 'My favourites' }))}
      </div>
    </div>`;
  }

  #place(p: Place) {
    const { ctx } = this;
    const loved = ctx.loved.includes(p.id);
    const used = ctx.trip ? usedIn(ctx.trip.plan).has(p.id) : false;
    const crowd = t(CROWD_TEXT[p.crowd[tripMonth(ctx.query)]!]).toLowerCase();
    return html`<li data-place=${p.id}>
      <button class="open" @click=${() => ctx.showPlace(p.id)}>
        ${thumb(ctx, p.id)}
        <span>
          <b>${t(placeIn(ctx, p.id).name)}</b>
          ${used ? html`<span class="badge">${t({ es: 'En tu viaje', en: 'In your trip' })}</span>` : nothing}
          ${draftBadge(p.draft)}<br />
          <span class="small muted">${PROVINCES[p.province].name} · ${crowd}</span><br />
          <span class="small">${why(fitOf(p, ctx.query))}</span>
        </span>
      </button>
      <button
        class="icon-button"
        aria-pressed=${loved}
        aria-label=${t({ es: `Favorito: ${t(p.name)}`, en: `Favourite: ${t(p.name)}` })}
        @click=${() => ctx.dispatch({ type: 'toggle-loved', place: p.id })}
      >
        ${icon('heart', 20, loved)}
      </button>
    </li>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'places-view': PlacesView;
  }
}
