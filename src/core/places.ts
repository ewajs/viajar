/**
 * The catalogue's contract: what a place is, and the check every hand-written file passes
 * before it ships. Pure, so the build script and the tests share it. See docs/guides/data.md.
 */

/** Text in both of the app's languages. */
export interface Bilingual {
  readonly es: string;
  readonly en: string;
}

export const REGIONS = {
  cuyo: { es: 'Cuyo y La Rioja', en: 'Cuyo and La Rioja' },
  centro: { es: 'Córdoba y las sierras', en: 'Córdoba and the hills' },
  norte: { es: 'Norte', en: 'North-west' },
  litoral: { es: 'Litoral', en: 'North-east' },
  pampa: { es: 'Buenos Aires y La Pampa', en: 'Buenos Aires and La Pampa' },
  patagonia: { es: 'Patagonia', en: 'Patagonia' },
} as const satisfies Record<string, Bilingual>;
export type Region = keyof typeof REGIONS;

/** Every province (and the capital), by the name of its file in data/places/. */
export const PROVINCES = {
  'buenos-aires': { name: 'Buenos Aires', region: 'pampa' },
  caba: { name: 'Ciudad de Buenos Aires', region: 'pampa' },
  catamarca: { name: 'Catamarca', region: 'norte' },
  chaco: { name: 'Chaco', region: 'litoral' },
  chubut: { name: 'Chubut', region: 'patagonia' },
  cordoba: { name: 'Córdoba', region: 'centro' },
  corrientes: { name: 'Corrientes', region: 'litoral' },
  'entre-rios': { name: 'Entre Ríos', region: 'litoral' },
  formosa: { name: 'Formosa', region: 'litoral' },
  jujuy: { name: 'Jujuy', region: 'norte' },
  'la-pampa': { name: 'La Pampa', region: 'pampa' },
  'la-rioja': { name: 'La Rioja', region: 'cuyo' },
  mendoza: { name: 'Mendoza', region: 'cuyo' },
  misiones: { name: 'Misiones', region: 'litoral' },
  neuquen: { name: 'Neuquén', region: 'patagonia' },
  'rio-negro': { name: 'Río Negro', region: 'patagonia' },
  salta: { name: 'Salta', region: 'norte' },
  'san-juan': { name: 'San Juan', region: 'cuyo' },
  'san-luis': { name: 'San Luis', region: 'centro' },
  'santa-cruz': { name: 'Santa Cruz', region: 'patagonia' },
  'santa-fe': { name: 'Santa Fe', region: 'litoral' },
  'santiago-del-estero': { name: 'Santiago del Estero', region: 'norte' },
  'tierra-del-fuego': { name: 'Tierra del Fuego', region: 'patagonia' },
  tucuman: { name: 'Tucumán', region: 'norte' },
} as const satisfies Record<string, { name: string; region: Region }>;
export type Province = keyof typeof PROVINCES;

/** What kind of place it is: the chips on a card and the filters. */
export const TAGS = [
  'mountain',
  'water',
  'beach',
  'desert',
  'forest',
  'city',
  'town',
  'trek',
  'sky',
  'wine',
  'culture',
  'wildlife',
  'spa',
] as const;
export type Tag = (typeof TAGS)[number];

/** What a place can be good at. `quiet` isn't here: it follows from the month's crowds. */
export const APPEALS = [
  'relax',
  'nature',
  'trek',
  'water',
  'beach',
  'sky',
  'wine',
  'culture',
  'wildlife',
] as const;
export type Appeal = (typeof APPEALS)[number];

/** From 1 (hardly any) to 5 (as much as it gets). Always our own estimate. */
export type Level = 1 | 2 | 3 | 4 | 5;

export interface Source {
  readonly title: string;
  readonly url: string;
}

/** Something that expires, so it carries the day it was checked. */
export interface DatedNote extends Bilingual {
  /** `YYYY-MM-DD`. */
  readonly checked: string;
  readonly url?: string;
}

export interface Place {
  readonly id: string;
  readonly province: Province;
  readonly name: Bilingual;
  /**
   * `stay`: worth sleeping in, and a base for day trips. `visit`: seen on a day trip or on
   * the way. `stopover`: a town that only breaks a long drive.
   */
  readonly role: 'stay' | 'visit' | 'stopover';
  /** Latitude and longitude, degrees: where the car parks, not a park's centroid. */
  readonly pos: readonly [number, number];
  readonly tags: readonly Tag[];
  /** Nights we'd suggest; only for `stay`. */
  readonly nights?: number;
  /** Hours a visit takes, driving aside; only for `visit`. */
  readonly hours?: number;
  /** How good it is at each thing, 0 to 5. What isn't listed counts as 0. */
  readonly appeal: Partial<Record<Appeal, number>>;
  /** How busy it gets each month, January first. */
  readonly crowd: readonly Level[];
  /**
   * The last stretch: all paved; gravel an ordinary car can take with care; so rough that it
   * asks for a high vehicle; or no way in on your own.
   */
  readonly access: 'paved' | 'gravel' | 'rough' | 'tour';
  /** For `tour`: the place it leaves from, and how long it takes, in hours. */
  readonly tour?: { readonly from: string; readonly hours: number };
  /** Whether you need your own car once there or to get there. */
  readonly car: 'no' | 'helps' | 'needed';
  /** Months it's closed or out of reach, 1 to 12. */
  readonly closedMonths?: readonly number[];
  /** Days it opens, 0 (Sunday) to 6, when not all of them. */
  readonly openDays?: readonly number[];
  readonly about?: Bilingual;
  readonly todo?: { readonly es: readonly string[]; readonly en: readonly string[] };
  readonly tip?: Bilingual;
  readonly notes?: readonly DatedNote[];
  /** Hotel occupancy as published, always with its source. */
  readonly occupancy?: {
    readonly percent: number;
    readonly month: number;
    readonly year: number;
    readonly source: Source;
  };
  /** File names on Wikimedia Commons, without `File:`. Author and licence are fetched. */
  readonly photos?: readonly string[];
  /** Its article on the Spanish Wikipedia, for measuring how much people look it up. */
  readonly wikipedia?: string;
  readonly sources?: readonly Source[];
  /** Not reviewed yet: the app says so. */
  readonly draft?: boolean;
}

const KEYS: Record<keyof Place, 'required' | 'optional'> = {
  id: 'required',
  province: 'required',
  name: 'required',
  role: 'required',
  pos: 'required',
  tags: 'required',
  nights: 'optional',
  hours: 'optional',
  appeal: 'required',
  crowd: 'required',
  access: 'required',
  tour: 'optional',
  car: 'required',
  closedMonths: 'optional',
  openDays: 'optional',
  about: 'optional',
  todo: 'optional',
  tip: 'optional',
  notes: 'optional',
  occupancy: 'optional',
  photos: 'optional',
  wikipedia: 'optional',
  sources: 'optional',
  draft: 'optional',
};

type Raw = Record<string, unknown>;
const isObject = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const isText = (x: unknown): x is string => typeof x === 'string' && x.trim() !== '';
const isBilingual = (x: unknown) =>
  isObject(x) && isText(x.es) && isText(x.en) && Object.keys(x).length === 2;
const isUrl = (x: unknown) => isText(x) && /^https?:\/\/\S+$/.test(x);
const isDate = (x: unknown) =>
  isText(x) && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x));
const isInt = (x: unknown, min: number, max: number): x is number =>
  Number.isInteger(x) && (x as number) >= min && (x as number) <= max;
const isNumber = (x: unknown, min: number, max: number): x is number =>
  typeof x === 'number' && x >= min && x <= max;
const isList = (x: unknown, ok: (item: unknown) => boolean): x is unknown[] =>
  Array.isArray(x) && x.every(ok);
const isSource = (x: unknown) => isObject(x) && isText(x.title) && isUrl(x.url);

/** Argentina's mainland, islands and the Malvinas, generously: catches swapped or mistyped coordinates. */
const BOUNDS = { south: -55.2, north: -21.7, west: -73.7, east: -53.6 };

/** What's wrong with one entry, in words; empty when nothing is. */
function problemsOf(raw: unknown): string[] {
  if (!isObject(raw)) return ['is not a mapping'];
  const out: string[] = [];
  const need = (ok: boolean, message: string) => {
    if (!ok) out.push(message);
  };
  for (const key of Object.keys(raw)) need(key in KEYS, `unknown field "${key}"`);
  for (const [key, kind] of Object.entries(KEYS))
    need(kind === 'optional' || raw[key] !== undefined, `missing "${key}"`);
  const has = (key: keyof Place) => raw[key] !== undefined;

  need(isText(raw.id) && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(raw.id), 'id must be a kebab-case slug');
  need(isText(raw.province) && raw.province in PROVINCES, 'unknown province');
  need(isBilingual(raw.name), 'name needs es and en');
  need(['stay', 'visit', 'stopover'].includes(raw.role as string), 'role: stay, visit or stopover');
  const [lat, lng] = Array.isArray(raw.pos) ? (raw.pos as unknown[]) : [];
  need(
    Array.isArray(raw.pos) &&
      raw.pos.length === 2 &&
      isNumber(lat, BOUNDS.south, BOUNDS.north) &&
      isNumber(lng, BOUNDS.west, BOUNDS.east),
    'pos must be [latitude, longitude] inside Argentina',
  );
  need(
    isList(raw.tags, (t) => (TAGS as readonly unknown[]).includes(t)),
    `tags must be among: ${TAGS.join(', ')}`,
  );
  need(
    isObject(raw.appeal) &&
      Object.entries(raw.appeal).every(
        ([k, v]) => (APPEALS as readonly string[]).includes(k) && isNumber(v, 0, 5),
      ),
    `appeal: 0 to 5 for any of ${APPEALS.join(', ')}`,
  );
  need(
    isList(raw.crowd, (c) => isInt(c, 1, 5)) && (raw.crowd as unknown[]).length === 12,
    'crowd: twelve levels, 1 to 5, January first',
  );
  need(
    ['paved', 'gravel', 'rough', 'tour'].includes(raw.access as string),
    'access: paved, gravel, rough or tour',
  );
  need(['no', 'helps', 'needed'].includes(raw.car as string), 'car: no, helps or needed');
  need((raw.access === 'tour') === has('tour'), 'tour goes with access: tour, and only with it');
  if (has('tour'))
    need(
      isObject(raw.tour) && isText(raw.tour.from) && isNumber(raw.tour.hours, 0.5, 24),
      'tour needs from (a place id) and hours',
    );
  need((raw.role === 'stay') === has('nights'), 'nights goes with role: stay, and only with it');
  if (has('nights')) need(isInt(raw.nights, 1, 7), 'nights: 1 to 7');
  need((raw.role === 'visit') === has('hours'), 'hours goes with role: visit, and only with it');
  if (has('hours')) need(isNumber(raw.hours, 0.25, 14), 'hours: 0.25 to 14');
  if (has('closedMonths'))
    need(
      isList(raw.closedMonths, (m) => isInt(m, 1, 12)),
      'closedMonths: 1 to 12',
    );
  if (has('openDays'))
    need(
      isList(raw.openDays, (d) => isInt(d, 0, 6)),
      'openDays: 0 to 6',
    );
  if (has('about')) need(isBilingual(raw.about), 'about needs es and en');
  if (has('tip')) need(isBilingual(raw.tip), 'tip needs es and en');
  if (has('todo'))
    need(
      isObject(raw.todo) &&
        isList(raw.todo.es, isText) &&
        isList(raw.todo.en, isText) &&
        raw.todo.es.length === raw.todo.en.length,
      'todo: the same number of lines in es and en',
    );
  if (has('notes'))
    need(
      isList(
        raw.notes,
        (n) =>
          isObject(n) &&
          isText(n.es) &&
          isText(n.en) &&
          isDate(n.checked) &&
          (n.url === undefined || isUrl(n.url)),
      ),
      'notes need es, en and the date they were checked',
    );
  if (has('occupancy')) {
    const o = raw.occupancy;
    need(
      isObject(o) &&
        isNumber(o.percent, 0, 100) &&
        isInt(o.month, 1, 12) &&
        isInt(o.year, 2015, 2100) &&
        isSource(o.source),
      'occupancy needs percent, month, year and source',
    );
  }
  if (has('photos'))
    need(
      isList(raw.photos, (p) => isText(p) && !p.startsWith('File:') && /\.(jpe?g|png)$/i.test(p)),
      'photos: Commons file names (jpg or png) without "File:"',
    );
  if (has('wikipedia')) need(isText(raw.wikipedia), 'wikipedia: an article title');
  if (has('sources')) need(isList(raw.sources, isSource), 'sources need a title and a url');
  if (has('draft')) need(typeof raw.draft === 'boolean', 'draft: true or false');
  if (raw.role !== 'stopover') {
    need(has('about'), 'missing "about"');
    need(has('todo'), 'missing "todo"');
    need(isList(raw.sources, isSource) && raw.sources.length > 0, 'needs at least one source');
  }
  return out;
}

/**
 * Checks every entry on its own and against the others (repeated ids, tours that leave
 * from nowhere).
 * @returns The places, typed; or every problem found, each with the entry it's in.
 */
export function parsePlaces(
  raw: readonly unknown[],
): { ok: true; places: Place[] } | { ok: false; problems: string[] } {
  const problems = raw.flatMap((entry, i) => {
    const id = isObject(entry) && isText(entry.id) ? entry.id : `entry ${i + 1}`;
    return problemsOf(entry).map((p) => `${id}: ${p}`);
  });
  const places = raw as Place[];
  const ids = new Map<unknown, Place>();
  for (const place of places) {
    if (!isObject(place)) continue;
    if (ids.has(place.id)) problems.push(`${place.id}: this id is used twice`);
    ids.set(place.id, place);
  }
  for (const place of places) {
    if (!isObject(place) || !isObject(place.tour)) continue;
    const from = ids.get(place.tour.from);
    if (!from) problems.push(`${place.id}: tour leaves from unknown "${place.tour.from}"`);
    else if (from.role === 'visit')
      problems.push(`${place.id}: tour must leave from a place to sleep in`);
  }
  return problems.length ? { ok: false, problems } : { ok: true, places };
}
