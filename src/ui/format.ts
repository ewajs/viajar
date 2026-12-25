/** Numbers and dates as people say them, in the language showing now. */
import type { Bilingual } from '../core/places.ts';
import { locale, t } from '../i18n/i18n.ts';

/** `4.17` → "4 h 10": to five minutes, which is more than an estimate deserves. */
export function hours(value: number): string {
  const minutes = Math.round((value * 60) / 5) * 5;
  const [h, m] = [Math.floor(minutes / 60), minutes % 60];
  if (!h) return `${m} min`;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

export const number = (value: number): string =>
  new Intl.NumberFormat(locale(), { maximumFractionDigits: 0 }).format(value);

export const km = (value: number): string => `${number(value)} km`;

const at = (date: string) => new Date(`${date}T12:00:00Z`);
const format = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', ...options }).format(at(date));

/** "sáb 23 ene" */
export const day = (date: string): string =>
  format(date, { weekday: 'short', day: 'numeric', month: 'short' }).replaceAll(/[,.]/g, '');
export const weekday = (date: string): string =>
  format(date, { weekday: 'short' }).replace('.', '');
export const dayNumber = (date: string): string => String(at(date).getUTCDate());
/** "23 ene – 7 feb" */
export const range = (start: string, end: string): string => {
  const short = (d: string) => format(d, { day: 'numeric', month: 'short' }).replace('.', '');
  return start.slice(0, 7) === end.slice(0, 7)
    ? `${dayNumber(start)} – ${short(end)}`
    : `${short(start)} – ${short(end)}`;
};
export const monthName = (month: number, style: 'long' | 'narrow' = 'long'): string =>
  new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', month: style }).format(
    new Date(Date.UTC(2026, month, 15)),
  );
/** An hour of the day, "20:10". */
export const clock = (value: number): string => {
  const minutes = Math.round(value * 60);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
};

/** "1 noche", "3 noches" */
export const count = (n: number, one: Bilingual, many: Bilingual): string =>
  `${number(n)} ${t(n === 1 ? one : many)}`;
export const nights = (n: number): string =>
  count(n, { es: 'noche', en: 'night' }, { es: 'noches', en: 'nights' });

/** "a, b y c" */
export const list = (items: readonly string[]): string =>
  new Intl.ListFormat(locale(), { type: 'conjunction' }).format(items);
/** "a, b o c" */
export const or = (items: readonly string[]): string =>
  new Intl.ListFormat(locale(), { type: 'disjunction' }).format(items);
/** An hour we've worked out, to the quarter: more would be pretending. */
export const rounded = (value: number): string => clock((Math.round(value * 4) / 4) % 24);
