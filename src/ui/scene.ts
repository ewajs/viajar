/** What the map shows for what's on screen. Pure: the root hands the result to the map. */
import { legsOf } from '../core/planner/read.ts';
import { fitOf, placeOf, usedIn, type World } from '../core/planner/world.ts';
import type { LatLng, MapLine, MapMarker } from '../core/providers.ts';
import type { Plan, TripQuery } from '../core/trip.ts';
import { t } from '../i18n/i18n.ts';
import type { Photo } from './base.ts';
import { hours } from './format.ts';

type Tone = NonNullable<MapLine['tone']>;

export interface Scene {
  readonly markers: readonly MapMarker[];
  readonly lines: readonly MapLine[];
  /** What to frame when the scene first shows: the trip, or everything there is. */
  readonly frame: readonly LatLng[];
}

export function sceneOf(
  world: World,
  photos: Readonly<Record<string, readonly Photo[]>>,
  photoBase: string,
  query: TripQuery | undefined,
  plan: Plan | undefined,
  /** Places to offer besides the plan's own. */
  others: readonly string[],
  /** Which one of several plans it is, when they're compared. */
  tone?: Tone,
): Scene {
  const markers: MapMarker[] = [];
  const add = (id: string, kind: MapMarker['kind'], rank: number, number?: number) => {
    const place = placeOf(world, id);
    const thumb = photos[id]?.[0]?.thumb;
    markers.push({
      id,
      kind,
      rank,
      pos: place.pos,
      label: t(place.name),
      ...(number !== undefined && { number }),
      ...(thumb && { photo: photoBase + thumb }),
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
      add(
        id,
        stop.overnight ? 'overnight' : 'stop',
        stop.overnight ? 70 : 90,
        stop.overnight ? undefined : number,
      );
    }
    for (const id of used)
      if (!shown.has(id)) {
        shown.add(id);
        add(id, 'trip', 60);
      }
    lines.push(...linesOf(world, query, plan, tone));
  }
  for (const id of others) {
    if (used.has(id) || id === query?.origin) continue;
    const place = placeOf(world, id);
    add(id, 'place', query ? fitOf(place, query).score * 50 : place.role === 'stay' ? 30 : 10);
  }
  const frame = lines.length
    ? lines.filter((l) => l.kind === 'leg').flatMap((l) => l.points)
    : markers.map((m) => m.pos);
  return { markers, lines, frame };
}

/** A plan's drives and day trips. */
function linesOf(world: World, query: TripQuery, plan: Plan, tone?: Tone): MapLine[] {
  const lines: MapLine[] = [];
  const id = (name: string) => (tone ? `${tone} ${name}` : name);
  const node = (place: string) => placeOf(world, place).tour?.from ?? place;
  const path = (ids: readonly string[]) =>
    ids.slice(1).flatMap((place, i) => {
      const [from, to] = [node(ids[i]!), node(place)];
      return from === to ? [] : world.table.line(from, to, query.gravel);
    });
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
    for (const trip of stop.trips) {
      const points = [...path([stop.id, trip])];
      // A tour has no road of its own: a straight line says enough.
      const { tour, pos } = placeOf(world, trip);
      if (tour) points.push(placeOf(world, tour.from).pos, pos);
      if (points.length)
        lines.push({
          id: id(`trip-${stop.id}-${trip}`),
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
  photoBase: string,
  query: TripQuery,
  plans: readonly Plan[],
  shown: number,
): Scene {
  const toneOf = (i: number) => (i + 1) as Tone;
  const bases = plans.flatMap((p) => p.stops.filter((s) => !s.overnight).map((s) => s.id));
  const scene = sceneOf(
    world,
    photos,
    photoBase,
    query,
    plans[shown],
    [...new Set(bases)],
    toneOf(shown),
  );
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

/** The trip in Google Maps, for driving it there. It takes nine points on the way at most. */
export function googleMapsLink(world: World, query: TripQuery, plan: Plan): string {
  const at = (id: string) => placeOf(world, id).pos.join(',');
  const middle = plan.stops.flatMap((s) => [...s.via, s.id]).concat(plan.homeVia);
  // Past nine, beds on the way and visits go first.
  const bases = new Set(plan.stops.filter((s) => !s.overnight).map((s) => s.id));
  const kept = middle.length > 9 ? middle.filter((id) => bases.has(id)).slice(0, 9) : middle;
  const params = new URLSearchParams({
    api: '1',
    travelmode: 'driving',
    origin: at(query.origin),
    destination: at(query.origin),
    ...(kept.length && { waypoints: kept.map(at).join('|') }),
  });
  return `https://www.google.com/maps/dir/?${params}`;
}

/** One drive in Google Maps, through `ids` in order. */
export function googleMapsLeg(world: World, ids: readonly string[]): string {
  const at = (id: string) => placeOf(world, id).pos.join(',');
  const params = new URLSearchParams({
    api: '1',
    travelmode: 'driving',
    origin: at(ids[0]!),
    destination: at(ids.at(-1)!),
    ...(ids.length > 2 && { waypoints: ids.slice(1, -1).map(at).join('|') }),
  });
  return `https://www.google.com/maps/dir/?${params}`;
}
