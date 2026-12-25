/** Lucide's icons (ISC), drawn as inline SVG in the text's color. */
import { html, nothing, svg, type TemplateResult } from 'lit';
import {
  ArrowDown,
  ArrowUp,
  BedDouble,
  Binoculars,
  Bird,
  Building2,
  CalendarDays,
  CarFront,
  Castle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Clock,
  Coffee,
  Compass,
  Copy,
  Download,
  Droplets,
  Fuel,
  Ellipsis,
  ExternalLink,
  Flag,
  Footprints,
  GripVertical,
  Heart,
  House,
  Info,
  Landmark,
  Layers,
  Leaf,
  LocateFixed,
  Maximize,
  Map as MapIcon,
  MapPin,
  Minus,
  Moon,
  Mountain,
  Palette,
  Pencil,
  Plus,
  Repeat2,
  Route,
  Search,
  Settings2,
  Share2,
  ShoppingBasket,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Star,
  Sun,
  Tent,
  ThermometerSun,
  Trash2,
  Trees,
  TriangleAlert,
  Umbrella,
  Undo2,
  Users,
  Utensils,
  Waves,
  Wind,
  Wine,
  X,
  type IconNode,
} from 'lucide';

const ICONS = {
  up: ArrowUp,
  down: ArrowDown,
  bed: BedDouble,
  view: Binoculars,
  bird: Bird,
  city: Building2,
  calendar: CalendarDays,
  car: CarFront,
  check: Check,
  open: ChevronDown,
  back: ChevronLeft,
  next: ChevronRight,
  good: CircleCheck,
  cloudy: Cloud,
  fog: CloudFog,
  storm: CloudLightning,
  rain: CloudRain,
  partly: CloudSun,
  compass: Compass,
  copy: Copy,
  download: Download,
  drop: Droplets,
  clock: Clock,
  cup: Coffee,
  food: Utensils,
  fuel: Fuel,
  more: Ellipsis,
  out: ExternalLink,
  flag: Flag,
  walk: Footprints,
  grip: GripVertical,
  heart: Heart,
  home: House,
  info: Info,
  culture: Landmark,
  castle: Castle,
  layers: Layers,
  whole: Maximize,
  market: ShoppingBasket,
  spa: ThermometerSun,
  leaf: Leaf,
  locate: LocateFixed,
  map: MapIcon,
  pin: MapPin,
  minus: Minus,
  moon: Moon,
  mountain: Mountain,
  palette: Palette,
  edit: Pencil,
  plus: Plus,
  swap: Repeat2,
  route: Route,
  search: Search,
  settings: Settings2,
  share: Share2,
  filters: SlidersHorizontal,
  snow: Snowflake,
  spark: Sparkles,
  star: Star,
  clear: Sun,
  tent: Tent,
  trash: Trash2,
  forest: Trees,
  warn: TriangleAlert,
  beach: Umbrella,
  undo: Undo2,
  people: Users,
  water: Waves,
  wind: Wind,
  wine: Wine,
  close: X,
} as const satisfies Record<string, IconNode>;
export type IconName = keyof typeof ICONS;

const shape = ([tag, a]: IconNode[number]) => {
  switch (tag) {
    case 'path':
      return svg`<path d=${a.d ?? ''}></path>`;
    case 'circle':
      return svg`<circle cx=${a.cx ?? 0} cy=${a.cy ?? 0} r=${a.r ?? 0}></circle>`;
    case 'line':
      return svg`<line x1=${a.x1 ?? 0} x2=${a.x2 ?? 0} y1=${a.y1 ?? 0} y2=${a.y2 ?? 0}></line>`;
    case 'rect':
      return svg`<rect x=${a.x ?? 0} y=${a.y ?? 0} width=${a.width ?? 0} height=${a.height ?? 0} rx=${a.rx ?? 0}></rect>`;
    case 'polyline':
      return svg`<polyline points=${a.points ?? ''}></polyline>`;
    case 'polygon':
      return svg`<polygon points=${a.points ?? ''}></polygon>`;
    case 'ellipse':
      return svg`<ellipse cx=${a.cx ?? 0} cy=${a.cy ?? 0} rx=${a.rx ?? 0} ry=${a.ry ?? 0}></ellipse>`;
    default:
      return nothing;
  }
};

/** An icon's shapes as text, for the map: it isn't made with Lit. */
export const shapesOf = (name: IconName): string =>
  ICONS[name]
    .map(
      ([tag, attributes]) =>
        `<${tag} ${Object.entries(attributes)
          .map(([key, value]) => `${key}="${value}"`)
          .join(' ')}/>`,
    )
    .join('');

/** An icon, hidden from screen readers: the text next to it, or its button's label, says it. */
export const icon = (name: IconName, size = 20, filled = false): TemplateResult =>
  html`<svg
    class="icon"
    width=${size}
    height=${size}
    viewBox="0 0 24 24"
    fill=${filled ? 'currentColor' : 'none'}
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    ${ICONS[name].map(shape)}
  </svg>`;
