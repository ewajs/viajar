/**
 * The app's two languages (ADR 0002). Every text is written where it's used, in both:
 * `t({ es: 'Lugares', en: 'Places' })`. A missing translation is a type error, and the
 * catalogue's texts have the same shape.
 */
import type { Bilingual } from '../core/places.ts';

export type Language = 'es' | 'en';

let current: Language = 'es';
const listeners = new Set<() => void>();

/** The language showing now. */
export const language = (): Language => current;
/** For `Intl`: numbers and dates as written here. */
export const locale = (): string => (current === 'es' ? 'es-AR' : 'en-GB');

/** The text in the language showing now. */
export const t = (text: Bilingual): string => text[current];

export function setLanguage(next: Language): void {
  current = next;
  for (const listener of listeners) listener();
}

/** Calls back after every change; returns how to stop. */
export function onLanguageChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * The language for this visit: the saved choice; otherwise Spanish for any Spanish
 * browser, English for the rest.
 */
export function pickLanguage(saved: string | null, languages: readonly string[]): Language {
  if (saved === 'es' || saved === 'en') return saved;
  return /^es\b/i.test(languages[0] ?? '') ? 'es' : 'en';
}
