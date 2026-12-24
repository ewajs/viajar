import { defineConfig, devices } from '@playwright/test';

// Browser tests run locally against the production build (ADR 0005); `npm run e2e`
// builds first. Served under /viajar/ like Pages, so asset paths are checked too.

/**
 * WebKit's network process fails when a snap (such as VS Code's) leaks its GTK and
 * data paths into the environment, so WebKit gets an environment without them.
 */
const webkitEnv = Object.fromEntries(
  Object.entries(process.env)
    .filter(
      ([name]) =>
        ![
          'GTK_PATH',
          'GTK_EXE_PREFIX',
          'GIO_MODULE_DIR',
          'GSETTINGS_SCHEMA_DIR',
          'LOCPATH',
          'GTK_IM_MODULE_FILE',
        ].includes(name),
    )
    .map(([name, value]) => [
      name,
      name === 'XDG_DATA_DIRS'
        ? (value ?? '')
            .split(':')
            .filter((dir) => !dir.startsWith('/snap/'))
            .join(':')
        : (value ?? ''),
    ]),
);

/**
 * The port the production build is served on: 4183 unless `E2E_PORT` says otherwise,
 * for a machine where another project's tests hold it (`E2E_PORT=4174 npm run e2e`).
 */
const port = Number(process.env.E2E_PORT ?? 4183);

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  // The map is drawn without a graphics card here, and several at once take their time.
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  use: { baseURL: `http://localhost:${port}/viajar/`, trace: 'off' },
  webServer: {
    command: `npx vite preview --port ${port} --strictPort`,
    url: `http://localhost:${port}/viajar/`,
    reuseExistingServer: false,
  },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'] } },
    { name: 'iphone', use: { ...devices['iPhone 13'], launchOptions: { env: webkitEnv } } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
  ],
});
