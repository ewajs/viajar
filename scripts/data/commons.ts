/**
 * Reading what Wikimedia Commons says about a file: who made it and under which licence.
 * Pure, and tested: a wrong credit or an unusable licence is the mistake that matters here.
 */

/** A photo's credit as the app shows it, one entry of data/generated/photos.json. */
export interface PhotoCredit {
  /** Under public/photos/. The name carries a hash, so it changes when the picture does. */
  readonly file: string;
  /** Under public/photos/. */
  readonly thumb: string;
  /** Plain text, as Commons states it. Empty only for the public domain. */
  readonly author: string;
  /** Short name: "CC BY-SA 4.0", "CC0", "Public domain". */
  readonly licence: string;
  readonly licenceUrl?: string;
  /** The file's page on Commons: the original, and the full terms. */
  readonly page: string;
}

/** A file's page on Commons, from its name without `File:`. */
export const commonsPage = (name: string) =>
  `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(name.replaceAll(' ', '_'))}`;

/** The `extmetadata` of a Commons `imageinfo` answer: each field is `{ value }`. */
export type ExtMetadata = Readonly<Record<string, { readonly value?: unknown } | undefined>>;

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** HTML as the text a reader would see, on one line. */
export function plainText(html: string): string {
  return html
    .replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
      if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? whole;
      const code =
        name[1]?.toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return Number.isInteger(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : whole;
    })
    .replace(/\s+/g, ' ')
    .replace(/ ([,.;:)])/g, '$1')
    .replace(/\( /g, '(')
    .trim();
}

const field = (meta: ExtMetadata, name: string) => {
  const value = meta[name]?.value;
  return typeof value === 'string' ? plainText(value) : '';
};

/**
 * The licences we can republish with a credit: CC0, the public domain, CC BY and CC BY-SA of
 * any version and country. Everything else is refused: non-commercial and no-derivatives
 * ones (we crop), the GFDL alone (it asks for its whole text alongside), fair use.
 */
const ACCEPTED_CODE = /^(cc0|pd|cc-pd|cc-by(-sa)?-\d(\.\d)?(-[a-z-]+)?)$/;
const ACCEPTED_NAME = /^(cc0|public domain|cc by(-sa)? \d(\.\d)?( [a-z-]+)?)$/;

/**
 * Who to credit and how, or why we can't use the file.
 * @param meta `extmetadata` with at least Artist, License, LicenseShortName and LicenseUrl.
 */
export function creditOf(
  meta: ExtMetadata,
):
  | { ok: true; author: string; licence: string; licenceUrl?: string }
  | { ok: false; problem: string } {
  const licence = field(meta, 'LicenseShortName');
  const code = field(meta, 'License').toLowerCase();
  if (!licence) return { ok: false, problem: 'Commons states no licence' };
  const accepted = code ? ACCEPTED_CODE.test(code) : ACCEPTED_NAME.test(licence.toLowerCase());
  if (!accepted)
    return {
      ok: false,
      problem: `licence "${licence}" is not CC0, public domain, CC BY or CC BY-SA`,
    };
  const free = /^(cc0|pd|cc-pd)$/.test(code) || /^(cc0|public domain)$/i.test(licence);
  const author = field(meta, 'Artist');
  if (!author && !free)
    return { ok: false, problem: `${licence} needs an author and Commons states none` };
  // Imports from Panoramio kept the name as that site had cut it.
  if (/(…|\.\.\.)$/.test(author))
    return { ok: false, problem: `the author's name is cut short on Commons ("${author}")` };
  const url = field(meta, 'LicenseUrl')
    .replace(/^\/\//, 'https://')
    .replace(/^http:/, 'https:');
  return { ok: true, author, licence, ...(url ? { licenceUrl: url } : {}) };
}
