/** What the traveller wrote, with its links alive: Google Maps ones by the name of their place. */
import { html, nothing, type TemplateResult } from 'lit';
import { mapLinksIn, piecesOf } from '../core/map-links.ts';
import type { PlaceNote } from '../core/notebook.ts';
import { t } from '../i18n/i18n.ts';
import type { Context } from './base.ts';
import { icon } from './icons.ts';
import { wazeToPoint } from './navigation.ts';

const anyPlace = () => t({ es: 'Ver en Google Maps', en: 'See in Google Maps' });

/** "https://www.booking.com/hotel/…" is its site's name to anyone reading. */
const site = (url: string) => /^https?:\/\/(?:www\.)?([^/?#]+)/i.exec(url)?.[1] ?? url;

/** A phone number, when that's all there is: an address has numbers too. */
export function phoneLink(text: string): string | null {
  const digits = text.replaceAll(/[^\d+]/g, '');
  return /^[\d\s()+.-]{6,}$/.test(text) && digits.length >= 6 ? `tel:${digits}` : null;
}

/** A text with its links to tap. */
export function written(ctx: Context, text: string): (string | TemplateResult)[] {
  const phone = phoneLink(text);
  if (phone) return [html`<a href=${phone}>${text}</a>`];
  return piecesOf(text).map((piece) => {
    if ('text' in piece) return piece.text;
    const { url, kind } = piece;
    return kind === 'map'
      ? html`<a class="spot" href=${url} target="_blank" rel="noopener"
          >${icon('pin', 16)}${ctx.spot(url).name ?? anyPlace()}</a
        >`
      : html`<a href=${url} target="_blank" rel="noopener">${site(url)}</a>`;
  });
}

/** The same in plain words, for where nothing can be tapped. */
export const inWords = (ctx: Context, text: string): string =>
  piecesOf(text)
    .map((p) =>
      'text' in p ? p.text : p.kind === 'map' ? (ctx.spot(p.url).name ?? '') : site(p.url),
    )
    .join('')
    .trim() || anyPlace();

/** The place a booking is at: the first map link of its note. */
export const spotOf = (note: PlaceNote | undefined): string | undefined =>
  [note?.contact, note?.stay, note?.ref, note?.text].flatMap(mapLinksIn)[0];

/**
 * Going to where a note says: its place on the map, its phone, its site. The buttons say which app
 * opens, not where it goes: a place's name can be three lines long, and it's told in the text.
 */
export function noteActions(ctx: Context, note: PlaceNote | undefined) {
  const contact = note?.contact ?? '';
  const map = spotOf(note);
  const spot = map ? ctx.spot(map) : null;
  const phone = phoneLink(contact);
  const web = piecesOf(contact).find((p) => 'url' in p && p.kind === 'web');
  const button = (href: string, look: Parameters<typeof icon>[0], label: string, to = '') =>
    html`<a
      class="button"
      href=${href}
      target="_blank"
      rel="noopener"
      aria-label=${to ? `${label}: ${to}` : label}
      >${icon(look, 18)}${label}</a
    >`;
  return html`${map ? button(map, 'pin', 'Google Maps', spot?.name ?? '') : nothing}${
    spot?.pos ? button(wazeToPoint(spot.pos), 'route', 'Waze', spot.name ?? '') : nothing
  }${phone ? button(phone, 'out', t({ es: 'Llamar', en: 'Call' })) : nothing}${
    web && 'url' in web
      ? button(web.url, 'out', t({ es: 'Abrir el link', en: 'Open the link' }))
      : nothing
  }`;
}
