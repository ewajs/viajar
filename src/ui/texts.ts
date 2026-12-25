/** The words for core's values, in one place so every view says the same. */
import type { FitLevel } from '../core/planner/world.ts';
import type { Measure } from '../core/planner/compare.ts';
import type { Highlight } from '../core/planner/propose.ts';
import type { MapMarker } from '../core/providers.ts';
import type { Activity, Bilingual, GoodFor, Kind, Level, PartOfDay, Tag } from '../core/places.ts';
import type { Interest } from '../core/trip.ts';
import type { IconName } from './icons.ts';

export const INTEREST_TEXT: Record<Interest, Bilingual & { icon: IconName }> = {
  nature: { es: 'Naturaleza', en: 'Nature', icon: 'leaf' },
  relax: { es: 'Descanso', en: 'Relaxing', icon: 'tent' },
  trek: { es: 'Caminatas', en: 'Hiking', icon: 'walk' },
  sky: { es: 'Cielo nocturno', en: 'Night sky', icon: 'star' },
  water: { es: 'Ríos y lagos', en: 'Rivers and lakes', icon: 'water' },
  beach: { es: 'Playa', en: 'Beach', icon: 'beach' },
  wine: { es: 'Vino y comida', en: 'Wine and food', icon: 'wine' },
  culture: { es: 'Historia y cultura', en: 'History and culture', icon: 'culture' },
  wildlife: { es: 'Fauna', en: 'Wildlife', icon: 'bird' },
  quiet: { es: 'Poca gente', en: 'Few people', icon: 'people' },
};

/** Why a place fits, as a remark about it. */
export const REASON_TEXT: Record<Interest, Bilingual> = {
  nature: { es: 'mucha naturaleza', en: 'lots of nature' },
  relax: { es: 'descanso', en: 'rest' },
  trek: { es: 'buenas caminatas', en: 'good hiking' },
  sky: { es: 'cielo oscuro', en: 'dark skies' },
  water: { es: 'agua para meterse', en: 'good swimming' },
  beach: { es: 'linda playa', en: 'fine beach' },
  wine: { es: 'vino y buena mesa', en: 'wine and good food' },
  culture: { es: 'historia', en: 'history' },
  wildlife: { es: 'fauna', en: 'wildlife' },
  quiet: { es: 'poca gente', en: 'few people' },
};

export const TAG_TEXT: Record<Tag, Bilingual & { icon: IconName }> = {
  mountain: { es: 'Montaña', en: 'Mountains', icon: 'mountain' },
  water: { es: 'Agua', en: 'Water', icon: 'water' },
  beach: { es: 'Playa', en: 'Beach', icon: 'beach' },
  desert: { es: 'Desierto', en: 'Desert', icon: 'clear' },
  forest: { es: 'Bosque', en: 'Forest', icon: 'forest' },
  city: { es: 'Ciudad', en: 'City', icon: 'city' },
  town: { es: 'Pueblo', en: 'Town', icon: 'home' },
  trek: { es: 'Caminatas', en: 'Hiking', icon: 'walk' },
  sky: { es: 'Cielo', en: 'Night sky', icon: 'star' },
  wine: { es: 'Vino', en: 'Wine', icon: 'wine' },
  culture: { es: 'Cultura', en: 'Culture', icon: 'culture' },
  wildlife: { es: 'Fauna', en: 'Wildlife', icon: 'bird' },
  spa: { es: 'Termas', en: 'Hot springs', icon: 'drop' },
};

/** What a place is, with its icon and its family's color on the map. */
export const KIND_TEXT: Record<
  Kind,
  Bilingual & { icon: IconName; look: NonNullable<MapMarker['look']> }
> = {
  town: { es: 'Pueblo', en: 'Town', icon: 'home', look: 'town' },
  city: { es: 'Ciudad', en: 'City', icon: 'city', look: 'town' },
  river: { es: 'Río para bañarse', en: 'River to swim in', icon: 'water', look: 'water' },
  lake: { es: 'Lago o dique', en: 'Lake or reservoir', icon: 'water', look: 'water' },
  waterfall: { es: 'Cascada', en: 'Waterfall', icon: 'drop', look: 'water' },
  beach: { es: 'Playa', en: 'Beach', icon: 'beach', look: 'water' },
  peak: { es: 'Cerro', en: 'Peak', icon: 'mountain', look: 'land' },
  trail: { es: 'Caminata', en: 'Hike', icon: 'walk', look: 'land' },
  viewpoint: { es: 'Mirador', en: 'Viewpoint', icon: 'view', look: 'land' },
  park: { es: 'Reserva o parque', en: 'Reserve or park', icon: 'forest', look: 'land' },
  cave: { es: 'Cueva o aleros', en: 'Cave or rock shelters', icon: 'mountain', look: 'land' },
  museum: { es: 'Museo', en: 'Museum', icon: 'culture', look: 'culture' },
  heritage: { es: 'Lugar histórico', en: 'Historic site', icon: 'castle', look: 'culture' },
  winery: { es: 'Bodega', en: 'Winery', icon: 'wine', look: 'culture' },
  market: { es: 'Feria', en: 'Market', icon: 'market', look: 'culture' },
  wildlife: { es: 'Fauna', en: 'Wildlife', icon: 'bird', look: 'land' },
  spa: { es: 'Termas', en: 'Hot springs', icon: 'spa', look: 'water' },
  road: { es: 'Camino panorámico', en: 'Scenic road', icon: 'route', look: 'land' },
  desert: { es: 'Desierto o salar', en: 'Desert or salt flat', icon: 'clear', look: 'land' },
};

export const EFFORT_TEXT: Record<Activity['effort'], Bilingual> = {
  1: { es: 'tranquilo', en: 'easy' },
  2: { es: 'algo exigente', en: 'some effort' },
  3: { es: 'exigente', en: 'hard' },
};

export const BEST_TEXT: Record<PartOfDay, Bilingual> = {
  morning: { es: 'mejor a la mañana', en: 'best in the morning' },
  afternoon: { es: 'mejor a la tarde', en: 'best in the afternoon' },
  evening: { es: 'mejor al atardecer', en: 'best at sunset' },
};

export const GOOD_TEXT: Record<GoodFor, Bilingual> = {
  kids: { es: 'Bueno con chicos', en: 'Good with children' },
  rain: { es: 'Sirve con lluvia', en: 'Fine in the rain' },
  swim: { es: 'Para bañarse', en: 'Good for a swim' },
  picnic: { es: 'Para un picnic', en: 'Good for a picnic' },
  dogs: { es: 'Con perros', en: 'Dogs welcome' },
};

export const CROWD_TEXT: Record<Level, Bilingual> = {
  1: { es: 'Casi nadie', en: 'Hardly anyone' },
  2: { es: 'Tranquilo', en: 'Quiet' },
  3: { es: 'Algo de gente', en: 'Some people' },
  4: { es: 'Bastante gente', en: 'Busy' },
  5: { es: 'Lleno', en: 'Packed' },
};

/** The same levels in a word, for a column headed "gente". */
export const CROWD_WORD: Record<Level, Bilingual> = {
  1: { es: 'Muy poca', en: 'Very few' },
  2: { es: 'Poca', en: 'Few' },
  3: { es: 'Algo', en: 'Some' },
  4: { es: 'Bastante', en: 'Many' },
  5: { es: 'Mucha', en: 'Packed' },
};

export const FIT_TEXT: Record<FitLevel, Bilingual> = {
  great: { es: 'Muy para vos', en: 'A great fit' },
  good: { es: 'Buena opción', en: 'A good fit' },
  fair: { es: 'Puede ser', en: 'Maybe' },
};

export const HIGHLIGHT_TEXT: Record<Highlight, Bilingual> = {
  'best-fit': { es: 'La más parecida a lo que pediste', en: 'Closest to what you asked for' },
  'least-driving': { es: 'La de menos manejo', en: 'Least driving' },
  quietest: { es: 'La más tranquila', en: 'The quietest' },
  'most-to-see': { es: 'La de más para ver', en: 'Most to see' },
};

export const MEASURE_TEXT: Record<Measure, Bilingual> = {
  wishes: { es: 'De lo que elegiste', en: 'Of what you chose' },
  hours: { es: 'Manejo entre paradas', en: 'Driving between stops' },
  longest: { es: 'El día más largo', en: 'The longest day' },
  stays: { es: 'Lugares para quedarse', en: 'Places to stay in' },
  sights: { es: 'Lugares para conocer', en: 'Places to see' },
  crowd: { es: 'Gente', en: 'People' },
  gravel: { es: 'Ripio', en: 'Gravel' },
};

export const ACCESS_TEXT = {
  paved: { es: 'Todo asfalto', en: 'Paved all the way' },
  gravel: { es: 'Último tramo de ripio', en: 'Last stretch is gravel' },
  rough: { es: 'Camino para vehículo alto', en: 'Needs a high-clearance vehicle' },
  tour: { es: 'Solo con excursión', en: 'Guided tour only' },
  walk: { es: 'Se llega caminando', en: 'Reached on foot' },
} as const satisfies Record<string, Bilingual>;

export const CAR_TEXT = {
  no: { es: 'Se puede sin auto', en: 'No car needed' },
  helps: { es: 'Con auto es más cómodo', en: 'Easier with a car' },
  needed: { es: 'Hace falta auto', en: 'You need a car' },
} as const satisfies Record<string, Bilingual>;
