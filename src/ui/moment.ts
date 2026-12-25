/**
 * What the map is for at each moment. Choosing where to go, one sees everything there is; reading
 * the itinerary, only the trip; with a stop open, what's around it. Pure: the root says where the
 * traveller is in the app, and gets what to draw and what to frame.
 */
import { tripIdeas } from '../core/planner/days.ts';
import type { FuelStop } from '../core/planner/refuel.ts';
import { daysOf, legsOf } from '../core/planner/read.ts';
import { hoursBetween, placeOf, visitOf, type World } from '../core/planner/world.ts';
import { PROVINCES } from '../core/places.ts';
import type { LatLng, MapLine } from '../core/providers.ts';
import type { Trip, TripQuery } from '../core/trip.ts';
import type { Focus, Photo, Screen } from './base.ts';
import { compareScene, FUEL_ID, sceneOf, type FuelMark, type Scene } from './scene.ts';

export interface Moment {
  readonly scene: Scene;
  /**
   * Changes when the map should look somewhere else. A place's starts with `place`, so that
   * closing it can go back to the view there was.
   */
  readonly framing: string;
}

interface Where {
  readonly world: World;
  readonly photos: Readonly<Record<string, readonly Photo[]>>;
  readonly screen: Screen;
  /** The place that's open, over any screen. */
  readonly place: string | null;
  /** The part of the trip that's open: a stop, a drive or a day. */
  readonly focus: Focus | null;
  readonly trip: Trip | undefined;
  readonly today: string;
  /** What the list on screen lets through; `null` when there's no list. */
  readonly listed: readonly string[] | null;
  readonly layers: { readonly stations: boolean; readonly places: boolean };
  /** The whole way, home included, instead of where the trip happens. */
  readonly whole: boolean;
  /** Where to fill up each day. */
  readonly fuel: ReadonlyMap<string, { readonly stops: readonly FuelStop[] }>;
}

/** Around a stop, how many suggestions are shown, and how many of them are framed. */
const AROUND = 30;
const FRAMED = 8;

export function momentOf(where: Where): Moment {
  const base = momentOfScreen(where);
  return where.place ? withPlace(where, base, where.place) : base;
}

function momentOfScreen(where: Where): Moment {
  const { world, photos, screen, trip, layers, listed } = where;
  const at = (id: string): LatLng => placeOf(world, id).pos;
  const everything = () =>
    [...world.places.values()].filter((p) => p.role !== 'stopover').map((p) => p.id);

  if (screen.name === 'proposals' && screen.proposals.length) {
    const plans = screen.proposals.map((p) => p.plan);
    const { query } = screen;
    return {
      scene:
        plans.length > 1
          ? compareScene(world, photos, query, plans, screen.shown)
          : sceneOf({ world, photos, query, plan: plans[0] }),
      framing: `proposals ${plans.map((p) => p.stops.map((s) => s.id).join()).join()}`,
    };
  }
  if (!trip || !['trip', 'near', 'days'].includes(screen.name)) {
    const others = (screen.name === 'explore' ? listed : null) ?? everything();
    return {
      scene: sceneOf({ world, photos, others, many: others.length > 60 }),
      framing: screen.name,
    };
  }

  const { query, plan } = trip;
  const fills = [...where.fuel].flatMap(([date, { stops }]) =>
    stops.map((stop) => ({ ...stop, date })),
  );
  const marks = fills.map((stop, i): FuelMark & { date: string } => ({
    ...stop,
    id: `${FUEL_ID}${i}`,
  }));
  const days = daysOf(query, plan);
  const focus = focusOf(where, days.length ? days[0]!.date : '', days.at(-1)?.date ?? '');

  // A stop and what there is to do around it.
  const stop = focus && 'stop' in focus ? plan.stops[focus.stop] : undefined;
  if (stop && focus && 'stop' in focus) {
    const ideas = tripIdeas(world, query, stop.id).map((i) => i.id);
    // While a day is planned, its own places and the ones on the list; the other days fade.
    const planned = screen.name === 'days' ? screen.day : null;
    const mine =
      planned === null
        ? [...stop.trips.flat(), ...(stop.arrival ?? [])]
        : ((planned < 0 ? stop.arrival : stop.trips[planned]) ?? []);
    const others = (planned !== null && listed ? listed : ideas).slice(0, AROUND);
    return {
      scene: {
        ...sceneOf({
          world,
          photos,
          query,
          plan,
          others,
          lit: new Set([stop.id, ...mine, ...others]),
          litLine: (id) =>
            planned === null
              ? id.startsWith(`trip-${stop.id}-`)
              : id === `trip-${stop.id}-${planned}`,
        }),
        frame: [stop.id, ...mine, ...others.slice(0, planned === null ? FRAMED : 4)].map(at),
      },
      framing: `stop ${stop.id} ${planned ?? ''} ${mine.join()}`,
    };
  }

  // One drive, or one day.
  const day = focus && days.find((d) => ('date' in focus ? d.date === focus.date : false));
  const leg = focus && 'leg' in focus ? focus.leg : day?.leg;
  if (leg !== undefined || day) {
    const drive = leg === undefined ? undefined : legsOf(world, query, plan)[leg];
    const date = day?.date ?? days.find((d) => d.leg === leg)?.date;
    const ids = drive ? [drive.from, ...drive.via, drive.to] : [day!.sleep!, ...(day!.trip ?? [])];
    const fuel = marks.filter((m) => m.date === date);
    const index = day?.stop ?? null;
    const which = index === null ? -1 : days.filter((d) => d.stop === index).indexOf(day!) - 1;
    const scene = sceneOf({
      world,
      photos,
      query,
      plan,
      fuel,
      lit: new Set([...ids, ...fuel.map((f) => f.id)]),
      litLine: (id) => id === (drive ? `leg-${leg}` : `trip-${day!.sleep}-${which}`),
    });
    const line = scene.lines.find((l) => !l.faded);
    return {
      scene: { ...scene, frame: [...ids.map(at), ...(line?.points ?? [])] },
      framing: `day ${date} ${ids.join()}`,
    };
  }

  // The trip: where it happens, which is seldom where one lives.
  const { regions } = query;
  const listing = screen.name === 'trip' && screen.tab === 'places';
  const others = listing
    ? (listed ?? [])
    : layers.places
      ? everything().filter(
          (id) =>
            !regions.length || regions.includes(PROVINCES[placeOf(world, id).province].region),
        )
      : [];
  const scene = sceneOf({
    world,
    photos,
    query,
    plan,
    others,
    many: others.length > 60,
    fuel: layers.stations ? marks : [],
  });
  const there = plan.stops.flatMap((s) => [s.id, ...s.trips.flat()]).map(at);
  return {
    scene: { ...scene, frame: where.whole || !there.length ? scene.frame : there },
    framing: `trip ${trip.id} ${plan.stops.map((s) => s.id).join()} ${where.whole}`,
  };
}

/** What's open; on "Hoy", today or the first day, until another is chosen. */
function focusOf({ screen, focus, today }: Where, first: string, last: string): Focus | null {
  if (screen.name === 'days') return { stop: screen.stop };
  if (screen.name !== 'trip') return null;
  if (screen.tab === 'today')
    return focus && 'date' in focus
      ? focus
      : { date: today >= first && today <= last ? today : first };
  return screen.tab === 'plan' ? focus : null;
}

/** A place on top of what there was: in the middle, with the way there from where one sleeps. */
function withPlace(where: Where, { scene }: Moment, id: string): Moment {
  const { world, trip } = where;
  const place = placeOf(world, id);
  const base = trip && baseFor(where, trip, id);
  const shown = scene.markers.some((m) => m.id === id);
  const own = shown ? [] : sceneOf({ world, photos: where.photos, others: [id] }).markers;
  const lit = new Set([id, base]);
  const points = base && trip ? wayTo(world, trip.query, base, id) : ([] as readonly LatLng[]);
  const way: MapLine[] = points.length
    ? [{ id: `way-${base}-${id}`, points, kind: 'trip', over: false }]
    : [];
  return {
    scene: {
      markers: [...scene.markers, ...own].map((m) =>
        lit.has(m.id) ? { ...m, faded: false } : { ...m, faded: true },
      ),
      lines: [...scene.lines.map((l) => ({ ...l, faded: true })), ...way],
      frame: [place.pos, ...(base ? [placeOf(world, base).pos] : []), ...points],
    },
    framing: `place ${id}`,
  };
}

/** The road from a stop, and what's left on foot or in a 4x4 when the car doesn't get there. */
function wayTo(world: World, query: TripQuery, base: string, id: string): readonly LatLng[] {
  const { node } = visitOf(world, query, id, base);
  return [
    ...(node === base ? [placeOf(world, base).pos] : world.table.line(base, node, query.gravel)),
    ...(node === id ? [] : [placeOf(world, id).pos]),
  ];
}

/** The stop a place is seen from: the open one, the one that visits it, or the nearest. */
function baseFor({ world, focus, screen }: Where, trip: Trip, id: string): string | undefined {
  const { query, plan } = trip;
  const stays = plan.stops.filter((s) => !s.overnight);
  if (plan.stops.some((s) => s.id === id)) return undefined;
  const open = screen.name === 'days' ? screen.stop : focus && 'stop' in focus ? focus.stop : -1;
  const chosen = plan.stops[open] ?? stays.find((s) => s.trips.flat().includes(id));
  if (chosen) return chosen.id;
  const near = stays
    .map((s) => ({ id: s.id, hours: hoursBetween(world, query, s.id, id) }))
    .sort((x, y) => x.hours - y.hours)[0];
  return near && near.hours <= query.tripHours + 0.5 ? near.id : undefined;
}
