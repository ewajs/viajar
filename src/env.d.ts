/** package.json's version, put in by vite.config.ts. */
declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  /** Another server for trips planned together, to try one that runs here. */
  readonly VITE_API?: string;
  /** Google Maps' key; without one there's nothing of Google's. It only works from our address. */
  readonly VITE_GOOGLE_MAPS_KEY?: string;
}
