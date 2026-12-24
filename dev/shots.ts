/**
 * Screenshots of the dev page, to look at the map in every mode without opening a browser:
 *
 *   npx vite --port 5191 &
 *   node dev/shots.ts [name…]
 *
 * Writes .cache/shots/<name>.png and lists what each page wrote to the console. With no
 * names it takes them all.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from '@playwright/test';

const URL_ = 'http://localhost:5191/viajar/dev/map.html';
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1300, height: 850 };

interface Shot {
  readonly name: string;
  readonly size: { width: number; height: number };
  readonly query: string;
  /** `offline`: the browser knows; `blocked`: it thinks it's online and nothing arrives. */
  readonly network?: 'offline' | 'blocked';
  readonly after?: (page: Page) => Promise<void>;
}

const shots: Shot[] = [];
for (const [device, size] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const)
  for (const mode of ['light', 'dark']) {
    const add = (name: string, query: string, more: Partial<Shot> = {}) =>
      shots.push({
        name: `${device}-${mode}-${name}`,
        size,
        query: `?bare&${mode}&${query}`,
        ...more,
      });
    add('country', 'view=country');
    add('cuyo', 'view=cuyo');
    add('town', 'view=town');
    add('town-offline', 'view=town', { network: 'offline' });
    add('cuyo-blocked', 'view=cuyo', { network: 'blocked' });
    add('sheet', 'view=trip&sheet');
    add('crowd', 'view=country&n=300');
  }

const wanted = process.argv.slice(2);
const out = new URL('../.cache/shots/', import.meta.url);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
for (const shot of shots) {
  if (wanted.length && !wanted.some((name) => shot.name.includes(name))) continue;
  const context = await browser.newContext({ viewport: shot.size, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const said: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') said.push(message.text());
  });
  page.on('pageerror', (error) => said.push(`error: ${error.message}`));
  // Either way nothing but this machine answers. The dev server has no service worker, so
  // "offline" is said to the page rather than done to the browser.
  if (shot.network) await context.route(/^https?:\/\/(?!localhost)/, (route) => route.abort());
  if (shot.network === 'offline')
    await context.addInitScript(() =>
      Object.defineProperty(navigator, 'onLine', { get: () => false }),
    );
  await page.goto(URL_ + shot.query);
  await page.waitForFunction(() => 'view' in window);
  await page.waitForTimeout(shot.network ? 2500 : 4500);
  await shot.after?.(page);
  await page.screenshot({ path: new URL(`${shot.name}.png`, out).pathname });
  console.log(`${shot.name}${said.length ? `\n  ${[...new Set(said)].join('\n  ')}` : ''}`);
  await context.close();
}
await browser.close();
