import { expect, it } from 'vitest';
import { matches } from './search.ts';

it('finds names without accents, by the start of any word', () => {
  expect(matches('valle fert', 'Valle Fértil', 'San Juan')).toBe(true);
  expect(matches('juan', 'Valle Fértil', 'San Juan')).toBe(true);
  expect(matches('ertil', 'Valle Fértil')).toBe(false);
  expect(matches('', 'x')).toBe(true);
});
