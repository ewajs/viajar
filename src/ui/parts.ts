/** Small pieces several views draw the same way. */
import { html, nothing, type TemplateResult } from 'lit';
import { fitLevel, type Fit } from '../core/planner/world.ts';
import { t } from '../i18n/i18n.ts';
import { placeIn, type Context } from './base.ts';
import { list } from './format.ts';
import { icon } from './icons.ts';
import { FIT_TEXT, REASON_TEXT, TAG_TEXT } from './texts.ts';

export const BASE = import.meta.env.BASE_URL;

/** A place's small picture, or its kind's icon when there's none. */
export function thumb(ctx: Context, id: string): TemplateResult {
  const photo = ctx.photos[id]?.[0];
  const place = placeIn(ctx, id);
  return photo
    ? html`<img class="thumb" src="${BASE}photos/${photo.thumb}" alt="" loading="lazy" />`
    : html`<div class="thumb">${icon(TAG_TEXT[place.tags[0] ?? 'town'].icon, 24)}</div>`;
}

/** "Muy para vos: cielo oscuro y tranquilo" */
export function why(fit: Fit): string {
  const level = t(FIT_TEXT[fitLevel(fit.score)]);
  if (!fit.reasons.length) return level;
  return `${level}: ${list(fit.reasons.map((r) => t(REASON_TEXT[r])))}`;
}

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
