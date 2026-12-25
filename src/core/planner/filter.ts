/** Narrowing down what there is to do: how far, what it is, how long it takes, who it suits. */
import { kindOf, type Kind } from '../places.ts';
import type { TripQuery } from '../trip.ts';
import { mindsRain } from '../weather-advice.ts';
import type { TripIdea } from './days.ts';
import { placeOf, visitOf, type World } from './world.ts';

export const LENGTHS = { short: [0, 2], half: [2, 5], day: [5, Infinity] } as const;
export type Length = keyof typeof LENGTHS;

export const SUITS = ['best', 'easy', 'swim', 'kids', 'rain'] as const;
export type Suits = (typeof SUITS)[number];

export interface IdeaFilter {
  /** Hours to get there, at most. */
  readonly within: number | null;
  readonly kind: Kind | null;
  readonly length: Length | null;
  readonly suits: Suits | null;
  readonly sort: 'best' | 'near';
}
export const ANY: IdeaFilter = {
  within: null,
  kind: null,
  length: null,
  suits: null,
  sort: 'best',
};
export const isFiltering = ({ within, kind, length, suits }: IdeaFilter): boolean =>
  [within, kind, length, suits].some((x) => x !== null);

const WATER: readonly Kind[] = ['river', 'beach', 'lake'];

/** Whether we know it suits that; what nobody noted doesn't count as a yes. */
function doesSuit(world: World, idea: TripIdea, suits: Suits): boolean {
  const place = placeOf(world, idea.id);
  switch (suits) {
    case 'best':
      return place.worth === 3;
    case 'easy':
      return idea.effort === 1;
    case 'swim':
      return place.good?.includes('swim') ?? (!place.plans && WATER.includes(kindOf(place)));
    case 'kids':
      return place.good?.includes('kids') ?? false;
    case 'rain':
      return !mindsRain(world, idea.id);
  }
}

export function filterIdeas<T extends TripIdea>(
  world: World,
  query: TripQuery,
  base: string,
  ideas: readonly T[],
  { within, kind, length, suits, sort }: IdeaFilter,
): T[] {
  const found = ideas.filter((idea) => {
    if (within !== null && idea.driveHours / 2 > within + 0.04) return false;
    if (kind && kindOf(placeOf(world, idea.id)) !== kind) return false;
    if (suits && !doesSuit(world, idea, suits)) return false;
    if (!length) return true;
    const { hours } = visitOf(world, query, idea.id, base);
    const [from, to] = LENGTHS[length];
    return hours > from && hours <= to;
  });
  return sort === 'near' ? found.sort((x, y) => x.driveHours - y.driveHours) : found;
}
