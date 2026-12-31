/** What the map shows for what's on screen. Pure: the root hands the result to the map. */
import { legsOf } from '../core/planner/read.ts';
import { fitOf, placeOf, usedIn, nodesOf, visitOf, type World } from '../core/planner/world.ts';
import type { MapSpot } from '../core/map-links.ts';
import type { FuelStop } from '../core/planner/refuel.ts';
import type { LatLng, MapLine, MapMarker } from '../core/providers.ts';
import type { Plan, TripQuery } from '../core/trip.ts';
import { kindOf } from '../core/places.ts';
import { t } from '../i18n/i18n.ts';
import type { Photo } from './base.ts';
import { hours } from './format.ts';
import { shapesOf } from './icons.ts';
import { BASE } from './parts.ts';
import { KIND_TEXT } from './texts.ts';

/** What a fill-up's marker is called, before its number: it isn't a place. */
export const FUEL_ID = 'fuel:';
/** The same for what the traveller linked: the hotel, a restaurant. */
export const SPOT_ID = 'spot:';

type Tone = NonNullable<MapLine['tone']>;

export interface Scene {
  readonly markers: readonly MapMarker[];
  readonly lines: readonly MapLine[];
  /** What to frame when the scene first shows: the trip, or everything there is. */
  readonly frame: readonly LatLng[];
}

/** Where to fill up, and what its marker is called. */
export interface FuelMark extends FuelStop {
  readonly id: string;
}

export interface SceneOptions {
  readonly world: World;
  readonly photos: Readonly<Record<string, readonly Photo[]>>;
  readonly query?: TripQuery | undefined;
  readonly plan?: Plan | undefined;
  /** Places to offer besides the plan's own. */
  readonly others?: readonly string[];
  /** They're too many to show at once: the lesser ones wait until one comes closer. */
  readonly many?: boolean;
  /** Which one of several plans it is, when they're compared. */
  readonly tone?: Tone;
  readonly fuel?: readonly FuelMark[];
  /** What's being looked at: the rest is faded. */
  readonly lit?: ReadonlySet<string> | undefined;
  readonly litLine?: ((id: string) => boolean) | undefined;
}

/** The zooms from which a place worth 1, 2 or 3 shows, when there are many. */
const FROM_ZOOM = { 1: 8.5, 2: 6, 3: 0 };

export function sceneOf(options: SceneOptions): Scene {
  const { world, photos, query, plan, others = [], many, tone, fuel = [], lit, litLine } = options;
  const markers: MapMarker[] = [];
  const add = (
    id: string,
    kind: MapMarker['kind'],
    rank: number,
    more: Partial<Pick<MapMarker, 'number' | 'from'>> = {},
  ) => {
    const place = placeOf(world, id);
    const { icon, look } = KIND_TEXT[kindOf(place)];
    // Pictures are for where one stays: this small, any other says less than an icon.
    const thumb = kind === 'stop' ? photos[id]?.[0]?.thumb : undefined;
    markers.push({
      id,
      kind,
      rank,
      pos: place.pos,
      label: t(place.name),
      icon: shapesOf(icon),
      look,
      ...more,
      ...(lit && !lit.has(id) && { faded: true }),
      ...(thumb && { photo: `${BASE}photos/${thumb}` }),
    });
  };
  const lines: MapLine[] = [];
  const used = plan ? usedIn(plan) : new Set<string>();
  if (query) add(query.origin, 'home', 100);
  if (query && plan) {
    let number = 0;
    const shown = new Set<string>([query.origin]);
    for (const stop of plan.stops) {
      const { id } = stop;
      if (!stop.overnight) number++;
      if (shown.has(id)) continue;
      shown.add(id);
      if (stop.overnight) add(id, 'overnight', 70);
      else add(id, 'stop', 90, { number });
    }
    for (const id of used)
      if (!shown.has(id)) {
        shown.add(id);
        add(id, 'trip', 60);
      }
    lines.push(
      ...linesOf(world, query, plan, tone).map((line) =>
        litLine && !litLine(line.id) ? { ...line, faded: true } : line,
      ),
    );
  }
  for (const { id, station } of fuel)
    markers.push({
      id,
      kind: 'fuel',
      rank: 65,
      pos: station.pos,
      label: station.brand || t({ es: 'Cargar', en: 'Fill up' }),
    });
  for (const id of others) {
    if (used.has(id) || id === query?.origin) continue;
    const place = placeOf(world, id);
    const worth = place.worth ?? 2;
    const from = place.role === 'stay' ? 0 : FROM_ZOOM[worth];
    const fit = query ? fitOf(place, query).score * 50 : place.role === 'stay' ? 30 : 10;
    add(id, 'place', fit + (worth - 2) * 20, many && from ? { from } : {});
  }
  const frame = lines.length
    ? lines.filter((l) => l.kind === 'leg').flatMap((l) => l.points)
    : markers.map((m) => m.pos);
  return { markers, lines, frame };
}

/** The places of the links the traveller wrote, by their place in the list, once one is close. */
export const spotMarkers = (spots: readonly MapSpot[]): MapMarker[] =>
  spots.flatMap(({ name, pos }, i): MapMarker[] =>
    pos
      ? [
          {
            id: `${SPOT_ID}${i}`,
            kind: 'place',
            rank: 75,
            pos,
            label: name ?? t({ es: 'Tu lugar', en: 'Your place' }),
            icon: shapesOf('pin'),
            look: 'culture',
            from: 9,
          },
        ]
      : [],
  );

/** A plan's drives and day trips. */
function linesOf(world: World, query: TripQuery, plan: Plan, tone?: Tone): MapLine[] {
  const lines: MapLine[] = [];
  const id = (name: string) => (tone ? `${tone} ${name}` : name);
  const path = (ids: readonly string[]) => {
    const nodes = nodesOf(world, query, ids);
    return nodes.slice(1).flatMap((to, i) => {
      const from = nodes[i]!;
      return from === to ? [] : world.table.line(from, to, query.gravel);
    });
  };
  legsOf(world, query, plan).forEach((leg, i) => {
    const points = path([leg.from, ...leg.via, leg.to]);
    if (points.length)
      lines.push({
        id: id(`leg-${i}`),
        points,
        kind: 'leg',
        over: leg.over,
        label: hours(leg.hours),
        ...(tone && { tone }),
      });
  });
  for (const stop of plan.stops)
    // The day one arrives is -1.
    for (const [d, day] of [[-1, stop.arrival ?? []] as const, ...stop.trips.entries()]) {
      if (!day.length) continue;
      // Round, when there's more than one place; there and back is one line.
      const points = path([stop.id, ...day, ...(day.length > 1 ? [stop.id] : [])]);
      // What's reached from somewhere else has no road of its own: a straight line says enough.
      const last = day.at(-1)!;
      const { node } = visitOf(world, query, last, stop.id);
      if (node !== last) points.push(placeOf(world, node).pos, placeOf(world, last).pos);
      if (points.length)
        lines.push({
          id: id(`trip-${stop.id}-${d}`),
          points,
          kind: 'trip',
          over: false,
          ...(tone && { tone }),
        });
    }
  return lines;
}

/** Several plans at once: the one that's looked at whole, over the others' routes. */
export function compareScene(
  world: World,
  photos: Readonly<Record<string, readonly Photo[]>>,
  query: TripQuery,
  plans: readonly Plan[],
  shown: number,
): Scene {
  const toneOf = (i: number) => (i + 1) as Tone;
  const bases = plans.flatMap((p) => p.stops.filter((s) => !s.overnight).map((s) => s.id));
  const scene = sceneOf({
    world,
    photos,
    query,
    plan: plans[shown],
    others: [...new Set(bases)],
    tone: toneOf(shown),
  });
  const others = plans.flatMap((plan, i) =>
    i === shown
      ? []
      : linesOf(world, query, plan, toneOf(i))
          .filter((line) => line.kind === 'leg')
          .map(({ id, points, kind, over, tone }) => ({
            id,
            points,
            kind,
            over,
            ...(tone && { tone }),
            faded: true,
          })),
  );
  const lines = [...others, ...scene.lines];
  // The same frame whichever is looked at, so the map stays still.
  return { ...scene, lines, frame: lines.flatMap((l) => (l.kind === 'leg' ? l.points : [])) };
}
