import { describe, expect, it } from 'vitest';
import { parsePlaces } from './places.ts';

const good = {
  id: 'barreal',
  province: 'san-juan',
  name: { es: 'Barreal', en: 'Barreal' },
  role: 'stay',
  pos: [-31.64, -69.47],
  tags: ['mountain'],
  nights: 3,
  appeal: { sky: 5 },
  crowd: [3, 3, 2, 2, 1, 1, 2, 1, 2, 2, 2, 2],
  access: 'paved',
  car: 'needed',
  about: { es: 'Un pueblo.', en: 'A village.' },
  todo: { es: ['Caminar'], en: ['Walk'] },
  sources: [{ title: 'Uno', url: 'https://example.com' }],
};
const problems = (...raw: unknown[]) => {
  const result = parsePlaces(raw);
  return result.ok ? [] : result.problems;
};

describe('parsePlaces', () => {
  it('accepts a complete place', () => {
    expect(problems(good)).toEqual([]);
  });
  it('names the entry and the field', () => {
    expect(problems({ ...good, nigths: 3 })).toEqual(['barreal: unknown field "nigths"']);
    expect(problems({ ...good, crowd: [1, 2] })[0]).toMatch(/^barreal: crowd: twelve/);
  });
  it('catches swapped coordinates', () => {
    expect(problems({ ...good, pos: [-69.47, -31.64] })[0]).toMatch(/pos must be/);
  });
  it('wants both languages', () => {
    expect(problems({ ...good, about: { es: 'Solo castellano' } })).toHaveLength(1);
  });
  it('checks tours against the other places', () => {
    const tour: Record<string, unknown> = {
      ...good,
      id: 'laguna',
      role: 'visit',
      hours: 8,
      access: 'tour',
      tour: { from: 'nowhere', hours: 8 },
    };
    delete tour.nights;
    expect(problems(good, tour)).toEqual(['laguna: tour leaves from unknown "nowhere"']);
    expect(problems(good, { ...tour, tour: { from: 'barreal', hours: 8 } })).toEqual([]);
  });
  it('refuses repeated ids', () => {
    expect(problems(good, good)).toEqual(['barreal: this id is used twice']);
  });
});
