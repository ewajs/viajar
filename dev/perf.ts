/**
 * Measures the map on something like a mid-range phone: the dev page at 390×844 with the
 * processor slowed four times, dragged and zoomed by hand-like input.
 *
 *   npx vite --port 5191 &
 *   node dev/perf.ts [places=300]
 *
 * Prints, for each gesture, how long frames took and how long each layout pass took.
 */
import { chromium } from '@playwright/test';

const places = Number(process.argv[2] ?? 300);
// Without these, headless Chromium draws WebGL on the processor and measures only that.
const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=vulkan', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  hasTouch: true,
  isMobile: true,
});
const page = await context.newPage();
const session = await context.newCDPSession(page);
await page.goto(`http://localhost:5191/viajar/dev/map.html?bare&light&view=country&n=${places}`);
await page.waitForFunction(() => 'view' in window);
await page.waitForTimeout(4000);
await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });

/** Runs a gesture while the page times every frame. */
async function measure(name: string, gesture: () => Promise<void>): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { frames: number[]; timing: boolean };
    w.frames = [];
    w.timing = true;
    performance.clearMeasures();
    let last = performance.now();
    const tick = (now: number) => {
      w.frames.push(now - last);
      last = now;
      if (w.timing) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await gesture();
  const { frames, layouts } = await page.evaluate(() => {
    const w = window as unknown as { frames: number[]; timing: boolean };
    w.timing = false;
    const layouts = performance.getEntriesByName('viajar-map-layout').map((m) => m.duration);
    return { frames: w.frames.slice(1), layouts };
  });
  const sorted = [...frames].sort((a, b) => a - b);
  const at = (share: number) => sorted[Math.floor((sorted.length - 1) * share)] ?? 0;
  const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);
  console.log(
    `${name}: ${frames.length} frames, median ${at(0.5).toFixed(1)} ms, ` +
      `95% under ${at(0.95).toFixed(1)} ms, worst ${at(1).toFixed(1)} ms, ` +
      `over 33 ms: ${frames.filter((f) => f > 33.4).length}; ` +
      `${layouts.length} layouts, mean ${mean(layouts).toFixed(2)} ms, worst ${Math.max(0, ...layouts).toFixed(2)} ms`,
  );
}

const drag = async (fromX: number, fromY: number, toX: number, toY: number) => {
  await page.mouse.move(fromX, fromY);
  await page.mouse.down();
  for (let i = 1; i <= 60; i++) {
    await page.mouse.move(fromX + ((toX - fromX) * i) / 60, fromY + ((toY - fromY) * i) / 60);
    await page.waitForTimeout(12);
  }
  await page.mouse.up();
  await page.waitForTimeout(700);
};
const wheel = async (delta: number) => {
  await page.mouse.move(195, 420);
  for (let i = 0; i < 30; i++) {
    await page.mouse.wheel(0, delta);
    await page.waitForTimeout(30);
  }
  await page.waitForTimeout(700);
};

console.log(`${places} made-up places plus the trip, 390×844, CPU ×4 slower`);
await measure('rest (nothing moves)', () => page.waitForTimeout(1000));
await measure('drag across the country', () => drag(300, 600, 80, 250));
await measure('zoom in', () => wheel(-60));
await measure('drag, zoomed in', () => drag(80, 250, 320, 620));
await measure('zoom out', () => wheel(60));
await browser.close();
