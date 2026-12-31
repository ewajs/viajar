import { fileURLToPath, URL } from 'node:url';
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import boundaries from 'eslint-plugin-boundaries';
import tseslint from 'typescript-eslint';

// Which folder may import which (docs/ARCHITECTURE.md, "Dependency direction").
// Everything not allowed here is an error, external packages included.
const allow = (from, to) => ({ from: { element: { type: from } }, allow: { to } });
const elements = (...types) => ({ element: { types } });
const packages = (...source) => ({ module: { origin: 'external', source } });
const nodeBuiltins = { module: { origin: 'core' } };

export default [
  {
    ignores: [
      '**/.wrangler/**',
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      'test-results/**',
      'playwright-report/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts', 'scripts/**/*.ts', 'server/**/*.ts'],
    plugins: { boundaries },
    settings: {
      'boundaries/root-path': fileURLToPath(new URL('.', import.meta.url)),
      'boundaries/elements': [
        { type: 'core', pattern: 'src/core' },
        { type: 'providers', pattern: 'src/providers' },
        { type: 'map', pattern: 'src/map' },
        { type: 'data', pattern: 'src/data' },
        { type: 'ui', pattern: 'src/ui' },
        { type: 'i18n', pattern: 'src/i18n' },
        // Last, so it only takes the files directly in src/ (main.ts) that no folder above claims.
        { type: 'app', pattern: 'src' },
        { type: 'scripts', pattern: 'scripts' },
        { type: 'server', pattern: 'server' },
      ],
      'boundaries/files': [{ pattern: '**/*.test.ts', category: 'test' }],
      'import/resolver': {
        typescript: {
          project: ['tsconfig.json', 'tsconfig.node.json', 'server/tsconfig.json'],
          noWarnOnMultipleProjects: true,
        },
        node: { extensions: ['.ts', '.js', '.css'] },
      },
    },
    rules: {
      'boundaries/no-unknown-files': 'error',
      'boundaries/no-unknown-dependencies': 'error',
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          checkAllOrigins: true,
          policies: [
            // core imports nothing but itself.
            allow('core', elements('core')),
            // Storage, links and fetching: the edges that aren't a provider.
            allow('data', elements('data', 'core')),
            // Travel times and weather, behind core's contracts (ADR 0003).
            allow('providers', elements('providers', 'core')),
            // The map, behind the same contracts; the only folder that knows MapLibre.
            allow('map', elements('map', 'core')),
            allow('map', packages('maplibre-gl', 'maplibre-gl/**')),
            allow('ui', elements('ui', 'core', 'i18n')),
            allow('ui', packages('lit', 'lit/*', 'lit/**', 'lucide', 'sortablejs')),
            allow('i18n', elements('i18n', 'core')),
            // main.ts wires the siblings together; they never import each other.
            allow('app', elements('core', 'data', 'providers', 'map', 'ui', 'i18n')),
            allow('app', packages('@fontsource-variable/*', 'virtual:pwa-register')),
            // The data scripts share core's types and pure code, and run on Node.
            allow('scripts', elements('scripts', 'core')),
            allow('scripts', nodeBuiltins),
            allow('scripts', packages('@playwright/test', 'yaml', 'sharp')),
            // What both ends agree on is in core; the rest of the app is none of its business.
            allow('server', elements('server', 'core')),
            {
              from: { element: { type: 'server' }, file: { categories: 'test' } },
              allow: { to: [nodeBuiltins, packages('wrangler')] },
            },
            {
              from: { file: { categories: 'test' } },
              allow: { to: packages('vitest') },
            },
          ],
        },
      ],
    },
  },
  prettier,
];
