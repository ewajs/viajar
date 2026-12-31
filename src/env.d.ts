/** package.json's version, put in by vite.config.ts. */
declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  /** Another server for trips planned together, to try one that runs here. */
  readonly VITE_API?: string;
}
