/**
 * Google's places, drawn by Google's own components (Places UI Kit): the only way its terms let
 * them be shown next to a map that isn't theirs (decision 0049). Nothing of what they show is read
 * or kept but the place's id. Loaded the first time it's needed: it's a megabyte and a half.
 */
import type { HTMLElementLike, LatLng, PlaceFinder } from '../core/providers.ts';

interface GooglePlace {
  readonly id: string;
}
/** The two components, as far as they're used here. */
type Component = HTMLElement & { readonly places?: readonly GooglePlace[] };

const ARGENTINA = { south: -55.2, west: -73.6, north: -21.7, east: -53.6 };
/** Around a point of the trip, in metres. */
const NEARBY = 50_000;
const RESULTS = 5;
const PATIENCE_MS = 12_000;

export function createGoogle(key: string, language: () => string): PlaceFinder {
  let loading: Promise<unknown> | undefined;
  /** The key was refused, or today's quota is over: no use asking again until the next visit. */
  let off = false;

  const load = () => {
    loading ??= new Promise((done, failed) => {
      const page = window as unknown as Record<string, unknown>;
      page.viajarGoogle = done;
      page.gm_authFailure = () => (off = true);
      const script = document.createElement('script');
      script.src = `https://maps.googleapis.com/maps/api/js?${new URLSearchParams({
        key,
        v: 'weekly',
        loading: 'async',
        libraries: 'places',
        language: language(),
        region: 'AR',
        callback: 'viajarGoogle',
      })}`;
      script.onerror = () => {
        script.remove();
        loading = undefined;
        failed(new Error('google: no connection'));
      };
      document.head.append(script);
    });
    return loading;
  };

  /** Puts a component in and waits for it to have something to show. */
  async function draw(into: HTMLElement, tag: string, fill: (it: Component) => void) {
    if (off) throw new Error('google: off');
    await load();
    const it = document.createElement(tag) as Component;
    const ready = new Promise<void>((done, failed) => {
      it.addEventListener('gmp-load', () => done());
      it.addEventListener('gmp-error', () => failed(new Error('google: refused')));
      // It asks for nothing (nor counts against the quota) until it's on screen.
      const seen = new IntersectionObserver((entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        seen.disconnect();
        setTimeout(() => failed(new Error('google: too slow')), PATIENCE_MS);
      });
      seen.observe(it);
    });
    fill(it);
    into.replaceChildren(it);
    try {
      await ready;
    } catch (error) {
      it.remove();
      throw error;
    }
    return it;
  }

  const child = (tag: string, set: object = {}, ...inside: Element[]) => {
    const it = Object.assign(document.createElement(tag), set);
    it.append(...inside);
    return it;
  };

  return {
    id: 'google',
    async search(into: HTMLElementLike, text: string, near: LatLng | null, pick) {
      const it = await draw(into as HTMLElement, 'gmp-place-search', (list) => {
        list.setAttribute('selectable', '');
        list.addEventListener('gmp-select', (event) =>
          pick((event as Event & { place: GooglePlace }).place.id),
        );
        list.append(
          child('gmp-place-text-search-request', {
            textQuery: text,
            maxResultCount: RESULTS,
            locationBias: near
              ? { center: { lat: near[0], lng: near[1] }, radius: NEARBY }
              : ARGENTINA,
          }),
          child(
            'gmp-place-content-config',
            {},
            child('gmp-place-media'),
            child('gmp-place-rating'),
            child('gmp-place-type'),
            child('gmp-place-attribution'),
          ),
        );
      });
      return it.places?.length ?? 0;
    },
    async show(into: HTMLElementLike, id: string) {
      await draw(into as HTMLElement, 'gmp-place-details', (card) =>
        card.append(
          child('gmp-place-details-place-request', { place: id }),
          child('gmp-place-all-content'),
        ),
      );
    },
  };
}
