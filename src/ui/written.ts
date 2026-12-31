/** What the traveller wrote, with its links alive: Google Maps ones by the name of their place. */
import { html, nothing, type TemplateResult } from 'lit';
import { mapLinksIn, piecesOf, type MapSpot } from '../core/map-links.ts';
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

/** Going to where a note says: its map links, its phone, its site. */
export function noteActions(ctx: Context, note: PlaceNote | undefined) {
  const { contact = '', stay, ref, text } = note ?? {};
  const maps = [...new Set([contact, stay, ref, text].flatMap(mapLinksIn))];
  const phone = phoneLink(contact);
  const web = piecesOf(contact).find((p) => 'url' in p && p.kind === 'web');
  const button = (href: string, look: Parameters<typeof icon>[0], label: string) =>
    html`<a class="button" href=${href} target="_blank" rel="noopener"
      >${icon(look, 18)}<span>${label}</span></a
    >`;
  const spot = (url: string, { name, pos }: MapSpot) =>
    html`${button(url, 'pin', name ?? anyPlace())}${
      pos
        ? button(wazeToPoint(pos), 'route', t({ es: 'Ir con Waze', en: 'Go with Waze' }))
        : nothing
    }`;
  return html`${maps.map((url) => spot(url, ctx.spot(url)))}${
    phone ? button(phone, 'out', t({ es: 'Llamar', en: 'Call' })) : nothing
  }${web && 'url' in web ? button(web.url, 'out', t({ es: 'Abrir el link', en: 'Open the link' })) : nothing}`;
}
