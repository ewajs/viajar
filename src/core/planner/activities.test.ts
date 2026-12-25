import { describe, expect, it } from 'vitest';
import type { Activity } from '../places.ts';
import { createRoadTable } from '../roads.ts';
import { fillDays, joinIdeas, outingOf, tripIdeas, whyNot } from './days.ts';
import { place, QUERY, road } from './testing.ts';
import { visitOf } from './world.ts';

const does = (id: string, hours: number, more: Partial<Activity> = {}): Activity => ({
  id,
  what: { es: id, en: id },
  hours,
  effort: 1,
  ...more,
});
const visit = (id: string, plans: Activity[], more = {}) =>
  place(id, { role: 'visit', kind: 'peak', worth: 2, plans, ...more });

/** A summit between two valleys, with a town on each side; the river, a stroll from the east. */
const places = [
  place('home'),
  place('east'),
  place('west'),
  visit(
    'summit',
    [
      does('jeep', 7, { from: 'east', guide: true, effort: 2 }),
      does('climb', 8, { from: 'west', effort: 3 }),
      does('crossing', 6, { from: 'east', days: 3, effort: 3 }),
    ],
    { access: 'walk', appeal: { nature: 5, trek: 5 } },
  ),
  visit('trek', [does('trek', 7, { from: 'east', days: 4 })], { access: 'walk' }),
  visit('river', [does('swim', 3)], { appeal: { nature: 4, water: 4 } }),
];
const world = {
  places: new Map(places.map((p) => [p.id, p])),
  table: createRoadTable([
    road('home', 'east', 4),
    road('east', 'west', 4),
    road('east', 'river', 0.5),
  ]),
};

describe('what there is to do at a place', () => {
  it('starts from the side one sleeps on, with no drive for what leaves from the door', () => {
    expect(visitOf(world, QUERY, 'summit', 'east').id).toBe('jeep');
    expect(visitOf(world, QUERY, 'summit', 'west').id).toBe('climb');
    expect(outingOf(world, QUERY, 'east', ['summit'])).toMatchObject({ km: 0, totalHours: 7 });
    expect(outingOf(world, QUERY, 'west', ['summit'])).toMatchObject({ km: 0, totalHours: 8 });
  });

  it('never puts a trek of several days in one, nor anything along with a whole day', () => {
    expect(whyNot(world, QUERY, 'east', 'trek')).toBe('days');
    expect(tripIdeas(world, QUERY, 'east').map((i) => i.id)).toEqual(['summit', 'river']);
    expect(joinIdeas(world, QUERY, 'east', ['summit'])).toEqual([]);
    expect(joinIdeas(world, QUERY, 'east', ['river'])).toEqual([]);
  });

  it('sends up a hard climb only who likes to walk', () => {
    const stop = { id: 'west', nights: 2, trips: [], via: [] };
    const filled = (trek: 1 | 3) =>
      fillDays(
        world,
        { ...QUERY, interests: { nature: 3, trek } },
        stop,
        '2026-01-06',
        new Set(),
      ).trips.flat();
    expect(filled(1)).toEqual([]);
    expect(filled(3)).toEqual(['summit']);
  });

  it('offers first what’s more worth it, all else being equal', () => {
    const more = new Map(world.places);
    more.set(
      'falls',
      visit('falls', [does('see', 3)], { worth: 3, appeal: { nature: 4, water: 4 } }),
    );
    const table = createRoadTable([road('east', 'river', 0.5), road('east', 'falls', 0.5)]);
    const ideas = tripIdeas({ places: more, table }, QUERY, 'east').map((i) => i.id);
    expect(ideas.indexOf('falls')).toBeLessThan(ideas.indexOf('river'));
  });
});
