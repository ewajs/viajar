import { expect, it } from 'vitest';
import { samePlace } from './same-place.ts';

const at = (name: string, lat = -31.9, lng = -65) => ({ name, pos: [lat, lng] as const });

it('takes the same name nearby, however it’s written', () => {
  expect(samePlace(at('Museo Rocsen'), at('Museo Polifacético Rocsen', -31.91))).toBe(true);
  expect(samePlace(at('Cascada Escondida'), at('Cascada escondida'))).toBe(true);
  expect(samePlace(at('Parque Nacional El Palmar'), at('Parque Nacional El Palmar', -31.8))).toBe(
    true,
  );
});
it('doesn’t take what’s only close, or only called alike', () => {
  expect(samePlace(at('Cascada Escondida'), at('Cabañas El Molle'))).toBe(false);
  expect(samePlace(at('Cascada Escondida'), at('Cascada Escondida', -31.7))).toBe(false);
  expect(samePlace(at('Mina Clavero'), at('Hotel Mina Clavero'), true)).toBe(false);
  expect(samePlace(at('Mina Clavero'), at('Mina Clavero'), true)).toBe(true);
});
