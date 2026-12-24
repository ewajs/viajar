/**
 * Draws the icon and renders every size the app needs:
 *
 *   npm run icons
 *
 * A road climbing to the mountains under the sun of May. Writes public/icon.svg,
 * public/favicon.svg and public/icons/*.png, all committed. The art stays inside the
 * central 80%, so one drawing also serves as the maskable icon.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const rays = Array.from({ length: 16 }, (_, i) => {
  const angle = (i * 360) / 16;
  return `<path d="M-9 -62 L0 ${i % 2 ? -88 : -98} L9 -62Z" transform="rotate(${angle})"/>`;
}).join('');

const art = (corner: number) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<title>Viajar</title>
<clipPath id="c"><rect width="512" height="512" rx="${corner}"/></clipPath>
<g clip-path="url(#c)">
<rect width="512" height="512" fill="#74acdf"/>
<g transform="translate(330 168)" fill="#f6b40e">${rays}<circle r="54"/></g>
<path d="M-20 372 L132 188 L206 280 L268 214 L400 350 L532 270 V532 H-20Z" fill="#ffffff"/>
<path d="M-20 372 L132 188 L166 230 L128 262 L150 300 L96 350 L-20 420Z" fill="#dce9f5"/>
<path d="M-20 392 Q250 318 532 384 V532 H-20Z" fill="#1f62a6"/>
<path d="M206 532 C214 462 300 446 292 404 C288 380 250 376 262 352 L272 350 C272 374 330 376 334 404 C340 450 318 470 330 532Z" fill="#13304d"/>
<path d="M268 520 C272 476 316 452 312 408" fill="none" stroke="#f6b40e" stroke-width="9" stroke-dasharray="26 18" stroke-linecap="round"/>
</g></svg>
`;

const publicDir = new URL('../public/', import.meta.url);
mkdirSync(new URL('icons/', publicDir), { recursive: true });
writeFileSync(new URL('icon.svg', publicDir), art(0));
writeFileSync(new URL('favicon.svg', publicDir), art(96));

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size] of [
  ['icon-192', 192],
  ['icon-512', 512],
  ['maskable-512', 512],
  ['apple-touch-icon', 180],
] as const) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${art(0)}`,
  );
  await page.screenshot({ path: new URL(`icons/${name}.png`, publicDir).pathname });
}
await browser.close();
