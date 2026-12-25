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
      kind: 'lake',
      worth: 2,
      access: 'tour',
    };
    delete tour.nights;
    const plan = { id: 'salida', what: { es: 'Ir', en: 'Go' }, hours: 8, effort: 1 };
    const lake = { ...tour, id: 'lago', access: 'gravel', plans: [plan] };
    const from = (id: string) => problems(good, lake, { ...tour, plans: [{ ...plan, from: id }] });
    expect(from('barreal')).toEqual([]);
    expect(from('nowhere')[0]).toMatch(/leaves from "nowhere"/);
    expect(from('lago')).toEqual(['laguna: an excursion must leave from a town']);
    expect(problems(good, tour)).toContain('laguna: a visit says what one does there, in plans');
  });
  it('knows what to do at a place, and from where', () => {
    const rest: Record<string, unknown> = { ...good };
    delete rest.nights;
    const plan = { id: 'subida', what: { es: 'Subir', en: 'Climb' }, hours: 8, effort: 3 };
    const peak = {
      ...rest,
      id: 'cerro',
      role: 'visit',
      kind: 'peak',
      worth: 3,
      access: 'walk',
      plans: [{ ...plan, from: 'barreal' }],
      todo: { es: ['Dormir en [Barreal](barreal)'], en: ['Sleep in [Barreal](barreal)'] },
    };
    expect(problems(good, peak)).toEqual([]);
    expect(problems(peak)).toHaveLength(3);
    expect(problems(good, { ...peak, access: 'paved' })[0]).toMatch(/access tour or walk/);
    expect(problems(good, { ...peak, plans: [{ ...plan, efort: 1 }], access: 'paved' })).toEqual([
      'cerro: plan "subida": unknown field "efort"',
    ]);
  });
  it('refuses repeated ids', () => {
    expect(problems(good, good)).toEqual(['barreal: this id is used twice']);
  });
});
