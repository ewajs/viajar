import { describe, expect, it } from 'vitest';
import type { Place } from '../places.ts';
import { createRoadTable } from '../roads.ts';
import type { Plan, Stop } from '../trip.ts';
import {
  addStop,
  addTrip,
  addVia,
  EMPTY_PLAN,
  fixPlan,
  moveStop,
  removeStop,
  setNights,
  swapStop,
} from './edit.ts';
import { proposePlans, suggestedBases } from './propose.ts';
import { daysOf, issuesOf, legsOf, totalsOf } from './read.ts';
import { splitDrive } from './split.ts';
import { fillDays, joinIdeas, outingOf, seatDays, tripIdeas, whyNot } from './days.ts';
import { wayIdeas } from './suggest.ts';
import { place, QUERY, road, WORLD } from './testing.ts';
import { fitOf } from './world.ts';

const stop = (id: string, nights: number, more: Partial<Stop> = {}): Stop => ({
  id,
  nights,
  trips: [],
  via: [],
  ...more,
});
const plan = (...stops: Stop[]): Plan => ({ stops, homeVia: [] });
const shape = (p: Plan) => p.stops.map((s) => (s.overnight ? `(${s.id})` : s.id)).join(' ');
const kinds = (p: Plan, query = QUERY) => issuesOf(WORLD, query, p).map((i) => i.kind);

describe('fitOf', () => {
  it('says why: only what was asked for and is really good', () => {
    const fit = fitOf(place('x', { appeal: { nature: 5, trek: 4, wine: 5 } }), QUERY);
    expect(fit.reasons).toEqual(['nature', 'trek']);
  });
  it('takes quiet from the month’s crowds', () => {
    const query = { ...QUERY, interests: { quiet: 3 } as const };
    const crowd = [5, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] as const;
    expect(fitOf(place('x', { crowd }), query).score).toBe(0);
    const winter = { ...query, start: '2026-06-01', end: '2026-06-10' };
    expect(fitOf(place('x', { crowd }), winter).score).toBe(1);
  });
});

describe('splitDrive', () => {
  it('needs nothing when a day is enough', () => {
    expect(splitDrive(WORLD, QUERY, 'home', 't2')).toEqual([]);
  });
  it('cuts evenly, with as few nights as possible', () => {
    expect(splitDrive(WORLD, QUERY, 'home', 'hills')).toHaveLength(1);
  });
  it('chains as many nights as it takes', () => {
    expect(splitDrive(WORLD, { ...QUERY, maxHours: 5 }, 'home', 'peaks')).toEqual([
      't1',
      't2',
      'hills',
    ]);
  });
  it('says when nothing works', () => {
    expect(splitDrive(WORLD, { ...QUERY, maxHours: 3 }, 'home', 'hills')).toBeNull();
    expect(splitDrive(WORLD, QUERY, 'home', 'island')).toBeNull();
  });
});

describe('reading a plan', () => {
  const trip = plan(
    stop('t2', 1, { overnight: true }),
    stop('peaks', 4, { trips: [['glacier'], ['dome']] }),
    stop('t1', 1, { overnight: true }),
  );
  it('gives every day its place, and weekend sights a weekend', () => {
    const days = daysOf({ ...QUERY, start: '2026-01-07' }, trip);
    expect(days.map((d) => d.trip?.join() ?? d.kind)).toEqual([
      'drive',
      'drive',
      'glacier',
      'dome', // Saturday 10
      'free',
      'drive',
      'drive',
    ]);
    expect(days.at(-1)).toMatchObject({ date: '2026-01-13', sleep: null });
  });
  it('finds the drives that break the limit', () => {
    const legs = legsOf(WORLD, QUERY, trip);
    expect(legs.map((l) => l.over)).toEqual([false, true, true, false]);
    expect(kinds(trip)).toContain('too-long');
  });
  it('warns about gravel, closed days and nights that don’t add up', () => {
    expect(kinds(trip)).toEqual(expect.arrayContaining(['trip-gravel', 'nights-under']));
    const early = plan(stop('peaks', 2, { trips: [['dome']] }));
    expect(kinds(early)).toContain('closed-day');
    expect(kinds(plan(stop('peaks', 30)))).toContain('nights-over');
    expect(kinds(plan(stop('peaks', 2, { trips: [['dome'], ['glacier']] })))).toContain(
      'too-many-trips',
    );
    expect(kinds(plan(stop('island', 2)))).toContain('no-road');
  });
});

describe('editing', () => {
  it('adds a stop where it costs least and puts beds where they’re needed', () => {
    const one = addStop(WORLD, QUERY, EMPTY_PLAN, 'peaks');
    expect(one.stops.filter((s) => !s.overnight).map((s) => s.id)).toEqual(['peaks']);
    expect(legsOf(WORLD, QUERY, one).every((l) => !l.over)).toBe(true);
    const two = addStop(WORLD, QUERY, one, 'hills');
    expect(two.stops.filter((s) => !s.overnight)).toHaveLength(2);
  });
  it('turns a bed on the way into a base when it’s added on purpose', () => {
    const p = addStop(WORLD, { ...QUERY, maxHours: 5 }, plan(stop('peaks', 3)), 'hills');
    expect(p.stops.find((s) => s.id === 'hills')?.overnight).toBeUndefined();
  });
  it('fixes everything at once', () => {
    const fixed = fixPlan(WORLD, QUERY, plan(stop('hills', 1), stop('peaks', 1)));
    expect(kinds(fixed)).toEqual([]);
    expect(totalsOf(WORLD, QUERY, fixed).nights).toBe(10);
  });
  it('keeps a place in one spot only', () => {
    let p = plan(stop('hills', 3), stop('peaks', 3));
    p = addTrip(WORLD, QUERY, p, 0, 'pond');
    p = addVia(p, 1, 'pond');
    expect(p.stops.map((s) => [s.trips, s.via])).toEqual([
      [[], []],
      [[], ['pond']],
    ]);
  });
  it('moves, swaps and removes, working the beds out again', () => {
    const p = fixPlan(WORLD, QUERY, plan(stop('hills', 3), stop('peaks', 3)));
    const bases = (x: Plan) => x.stops.filter((s) => !s.overnight).map((s) => s.id);
    expect(bases(moveStop(WORLD, QUERY, p, 'peaks', 0))).toEqual(['peaks', 'hills']);
    const at = p.stops.findIndex((s) => s.id === 'hills');
    expect(bases(removeStop(WORLD, QUERY, p, at))).toEqual(['peaks']);
    expect(bases(swapStop(WORLD, QUERY, plan(stop('hills', 3)), 0, 'peaks'))).toEqual(['peaks']);
  });
  it('makes a base of a bed with more than one night', () => {
    const p = setNights(plan(stop('t1', 1, { overnight: true })), 0, 2);
    expect(shape(p)).toBe('t1');
  });
});

describe('days out', () => {
  // Two lakes and a village around an inn: the lakes are next to each other.
  const near = (id: string, more: Partial<Place> = {}) =>
    place(id, { role: 'visit', hours: 2, appeal: { nature: 5 }, ...more });
  const base = place('inn');
  const places = [
    base,
    near('lake'),
    near('falls'),
    near('mine', { hours: 9 }),
    near('museum', { openDays: [3] }),
    near('far'),
    near('whales', {
      plans: [{ id: 'watch', what: { es: 'x', en: 'x' }, hours: 2, effort: 1, months: [6, 7] }],
    }),
    near('tour', { access: 'tour', tour: { from: 'inn', hours: 6 } }),
  ];
  const world = {
    places: new Map(places.map((p) => [p.id, p])),
    table: createRoadTable([
      road('inn', 'lake', 1.5),
      road('lake', 'falls', 0.25),
      road('inn', 'mine', 1),
      road('inn', 'museum', 1),
      road('inn', 'far', 3),
      road('inn', 'whales', 1),
    ]),
  };
  const query = { ...QUERY, origin: 'inn', pace: 'full' } as const;
  // Four full days from Tuesday 6 January.
  const inn = stop('inn', 5);
  const first = '2026-01-06';

  it('says why a place isn’t offered', () => {
    expect(whyNot(world, query, 'inn', 'lake')).toBeNull();
    expect(whyNot(world, query, 'inn', 'far')).toBe('far');
    expect(whyNot(world, { ...query, tripHours: 3.5 }, 'inn', 'far')).toBeNull();
    // The traveller's kilometres count here too: 270 there and back.
    expect(whyNot(world, { ...query, maxKm: 200 }, 'inn', 'lake')).toBe('long');
    expect(whyNot(WORLD, QUERY, 'peaks', 'glacier')).toBe('gravel');
    // January: the beach is open, but the whales are away.
    expect(whyNot(world, query, 'inn', 'whales')).toBe('season');
    expect(
      whyNot(world, { ...query, start: '2026-07-06', end: '2026-07-12' }, 'inn', 'whales'),
    ).toBeNull();
  });
  it('joins what’s close together, in the shortest order', () => {
    const [idea] = joinIdeas(world, query, 'inn', ['falls']);
    expect(idea?.id).toBe('lake');
    expect(idea?.extraHours).toBeCloseTo(0);
    // The mine takes the whole day, and nothing goes with a tour.
    expect(joinIdeas(world, query, 'inn', ['mine'])).toEqual([]);
    expect(joinIdeas(world, query, 'inn', ['tour'])).toEqual([]);
    expect(outingOf(world, query, 'inn', ['lake', 'falls'])?.totalHours).toBeCloseTo(7.5);
  });
  it('fills the days, joining, and leaves alone what’s there', () => {
    const filled = fillDays(world, query, { ...inn, trips: [[], ['mine']] }, first, {
      used: new Set(),
    });
    expect(filled.trips[1]).toEqual(['mine']);
    const together = filled.trips.find((day) => day.includes('lake'));
    expect([...together!].sort()).toEqual(['falls', 'lake']);
    // Wednesday was taken, so the museum has no day.
    expect(filled.trips.flat()).not.toContain('museum');
  });
  it('seats a day when what it visits is open', () => {
    const seated = seatDays(world, { ...inn, trips: [['museum'], ['lake']] }, first);
    expect(seated.trips.findIndex((day) => day.includes('museum'))).toBe(1);
  });
  it('adds to the day that’s asked, or to the first free one', () => {
    let p = plan({ ...inn, trips: [['lake']] });
    p = addTrip(world, query, p, 0, 'falls', 0);
    p = addTrip(world, query, p, 0, 'mine');
    expect(p.stops[0]!.trips.map((day) => day.length)).toEqual([2, 1]);
    // Fewer nights: what no longer has a day is told, not lost.
    const short = setNights(p, 0, 2);
    expect(short.stops[0]!.trips.flat()).toHaveLength(3);
    expect(issuesOf(world, query, short).map((i) => i.kind)).toContain('too-many-trips');
  });
});

describe('suggesting', () => {
  it('offers day trips within reach and without the gravel', () => {
    expect(tripIdeas(WORLD, QUERY, 'peaks').map((i) => i.id)).toEqual(['dome']);
    const any = { ...QUERY, gravel: 'any' } as const;
    expect(tripIdeas(WORLD, any, 'peaks').map((i) => i.id)).toEqual(['glacier', 'dome']);
  });
  it('offers what’s near a drive', () => {
    const p = plan(stop('hills', 3), stop('peaks', 3));
    const leg = legsOf(WORLD, QUERY, p)[1]!;
    // Two hours out of the way is too much.
    expect(wayIdeas(WORLD, QUERY, p, leg)).toEqual([]);
  });
});

describe('proposePlans', () => {
  it('proposes plans that hold: limits, nights and no bad news', () => {
    const [best] = proposePlans(WORLD, QUERY);
    expect(best).toBeDefined();
    expect(issuesOf(WORLD, QUERY, best!.plan).filter((i) => i.level !== 'info')).toEqual([]);
    const totals = totalsOf(WORLD, QUERY, best!.plan);
    expect(totals.nights).toBe(10);
    expect(totals.bases).toBe(2);
    expect(best!.plan.stops.map((s) => s.id)).toContain('peaks');
  });
  it('goes where it’s asked by name, however far', () => {
    // Peaks wins on its own merits; hills and its pond, only when they're favourites.
    const one = { ...QUERY, bases: 1 };
    const first = (loved: string[]) => proposePlans(WORLD, one, loved)[0]!.plan;
    expect(first([]).stops.some((s) => s.id === 'hills' && !s.overnight)).toBe(false);
    expect(first(['hills']).stops.some((s) => s.id === 'hills' && !s.overnight)).toBe(true);
    expect(
      first(['pond'])
        .stops.flatMap((s) => s.trips)
        .flat(),
    ).toContain('pond');
  });
  it('has nothing to propose without days', () => {
    expect(proposePlans(WORLD, { ...QUERY, end: QUERY.start })).toEqual([]);
  });
  it('spreads longer trips over more places, and calm ones over fewer', () => {
    const month = { ...QUERY, end: '2026-01-26' };
    expect(suggestedBases({ ...month, pace: 'calm' })).toBeLessThan(
      suggestedBases({ ...month, pace: 'full' }),
    );
  });
});
