/** Small pieces several views draw the same way. */
import { html, nothing, type TemplateResult } from 'lit';
import { fitLevel, type Fit } from '../core/planner/world.ts';
import { t } from '../i18n/i18n.ts';
import { placeIn, type Context } from './base.ts';
import { kindOf, PLACE_LINK, type Activity } from '../core/places.ts';
import { hours, km, list } from './format.ts';
import { icon } from './icons.ts';
import { BEST_TEXT, EFFORT_TEXT, FIT_TEXT, KIND_TEXT, REASON_TEXT } from './texts.ts';

export const BASE = import.meta.env.BASE_URL;

/** A place's small picture, or its kind's icon when there's none. */
export function thumb(ctx: Context, id: string): TemplateResult {
  const photo = ctx.photos[id]?.[0];
  const place = placeIn(ctx, id);
  return photo
    ? html`<img class="thumb" src="${BASE}photos/${photo.thumb}" alt="" loading="lazy" />`
    : html`<div class="thumb">${icon(KIND_TEXT[kindOf(place)].icon, 24)}</div>`;
}

/** "Muy para vos: cielo oscuro y tranquilo" */
export function why(fit: Fit): string {
  const level = t(FIT_TEXT[fitLevel(fit.score)]);
  if (!fit.reasons.length) return level;
  return `${level}: ${list(fit.reasons.map((r) => t(REASON_TEXT[r])))}`;
}

/** A text of the catalogue, with the places it names one tap away. */
export function linked(ctx: Context, text: string): (string | TemplateResult)[] {
  const parts: (string | TemplateResult)[] = [];
  let from = 0;
  for (const found of text.matchAll(PLACE_LINK)) {
    const [whole, id] = found;
    const name = whole.slice(1, whole.indexOf(']'));
    parts.push(
      text.slice(from, found.index),
      html`<button class="inline" data-place=${id} @click=${() => ctx.showPlace(id!)}>
        ${name}
      </button>`,
    );
    from = found.index + whole.length;
  }
  return [...parts, text.slice(from)];
}

/** How hard something is, and how long it takes: "3 h · tranquilo · mejor a la tarde". */
export function facts(activity: Activity): string {
  const { days, hours: long, effort, km: far, climb, best } = activity;
  return [
    days ? t({ es: `${days} días`, en: `${days} days` }) : hours(long),
    t(EFFORT_TEXT[effort]),
    far ? km(far) : '',
    climb ? t({ es: `${climb} m de subida`, en: `${climb} m up` }) : '',
    best ? t(BEST_TEXT[best]) : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Marks the few places one would regret missing. */
export const unmissable = (): TemplateResult =>
  html`<span class="badge sun">${t({ es: 'Imperdible', en: 'Not to be missed' })}</span>`;

/** Marks what nobody has reviewed yet. */
export const draftBadge = (draft: boolean | undefined): TemplateResult | typeof nothing =>
  draft
    ? html`<span
        class="badge warn"
        title=${t({
          es: 'Todavía nadie revisó esta ficha: confirmá los datos antes de ir.',
          en: 'Nobody has reviewed this entry yet: check before you go.',
        })}
        >${t({ es: 'Borrador', en: 'Draft' })}</span
      >`
    : nothing;
