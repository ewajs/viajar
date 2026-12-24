import { describe, expect, it } from 'vitest';
import { pickLanguage } from './i18n.ts';

describe('pickLanguage', () => {
  it('keeps a previous choice and ignores anything else stored', () => {
    expect(pickLanguage('en', ['es-AR'])).toBe('en');
    expect(pickLanguage('fr', ['es-ES'])).toBe('es');
  });
  it('speaks Spanish to any Spanish browser and English to the rest', () => {
    expect(pickLanguage(null, ['es-MX', 'en'])).toBe('es');
    expect(pickLanguage(null, ['pt-BR', 'es'])).toBe('en');
    expect(pickLanguage(null, [])).toBe('en');
  });
});
