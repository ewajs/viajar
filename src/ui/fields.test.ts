import { expect, it } from 'vitest';
import { money, parseMoney } from './fields.ts';

it('reads back the money it writes, however it’s typed', () => {
  expect(parseMoney(money(1_250_000))).toBe(1_250_000);
  expect(parseMoney('125000')).toBe(125_000);
  expect(parseMoney('')).toBe(0);
});
