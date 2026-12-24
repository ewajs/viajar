/**
 * Draws the icon and renders every size the app needs:
 *
 *   npm run icons
 *
 * The Sun of May over the flag's stripes, with a road leading to it. The sun is the flag's:
 * 32 rays, straight and wavy by turns, and its face. Writes public/icon.svg, public/favicon.svg
 * (half the rays and no face: they would be a smudge), public/sun.svg (the sun alone, for the app) and
 * public/icons/*.png, all committed. The art stays inside the central 80%, so one drawing also
 * serves as the maskable icon.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

/** The flag's official gold, and the brown its sun is outlined with. */
const GOLD = '#f6b40e';
const BROWN = '#85340a';
const CELESTE = '#74acdf';

/** The sun around (0, 0): a disc of radius 50 and rays up to 122. */
function sun(face: boolean, outline: number, count = 32): string {
  const straight = 'M-8.5 -48 L0 -122 L8.5 -48Z';
  // A flame: two S curves that meet at the tip.
  const wavy =
    'M-8 -48 C-15 -66 1 -78 -6 -94 C-9 -103 -3 -112 2 -118 C1 -108 8 -103 6 -92 C3 -78 15 -68 8 -48Z';
  const rays = Array.from(
    { length: count },
    (_, i) => `<path d="${i % 2 ? wavy : straight}" transform="rotate(${(i * 360) / count})"/>`,
  ).join('');
  const features = `<g fill="none" stroke="${BROWN}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
<path d="M-31 -12 Q-20 -24 -7 -14"/><path d="M31 -12 Q20 -24 7 -14"/>
<path d="M-28 -4 Q-18 -12 -9 -4 Q-18 2 -28 -4Z"/><path d="M28 -4 Q18 -12 9 -4 Q18 2 28 -4Z"/>
<path d="M-6 -12 Q-3 4 -8 13 Q0 19 8 13 Q3 4 6 -12"/><path d="M-15 26 Q-6 22 0 25 Q6 22 15 26 Q0 36 -15 26Z"/>
</g><circle cx="-18" cy="-4.500" r="3.200" fill="${BROWN}"/><circle cx="18" cy="-4.500" r="3.200" fill="${BROWN}"/>`;
  return `<g fill="${GOLD}" stroke="${BROWN}" stroke-width="${outline}" stroke-linejoin="round">${rays}<circle r="50"/></g>${face ? features : ''}`;
}

const art = (
  corner: number,
  small: boolean,
) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<title>Viajar</title>
<clipPath id="c"><rect width="512" height="512" rx="${corner}"/></clipPath>
<g clip-path="url(#c)">
<rect width="512" height="512" fill="${CELESTE}"/>
<rect y="118" width="512" height="190" fill="#ffffff"/>
<g transform="translate(256 206) scale(${small ? 1.5 : 1.28})">${sun(!small, small ? 0 : 1.6, small ? 16 : 32)}</g>
<path d="M-10 402 Q256 330 522 402 V522 H-10Z" fill="#1f62a6"/>
<path d="M238 366.500 Q256 365.500 274 366.500 L372 522 H140Z" fill="#13304d"/>
<path d="M256 380 V398 M256 414 V440 M256 460 V500" stroke="${GOLD}" stroke-width="${small ? 16 : 10}" stroke-linecap="round" fill="none"/>
</g></svg>
`;

const publicDir = new URL('../public/', import.meta.url);
mkdirSync(new URL('icons/', publicDir), { recursive: true });
writeFileSync(new URL('icon.svg', publicDir), art(0, false));
writeFileSync(new URL('favicon.svg', publicDir), art(110, true));
writeFileSync(
  new URL('sun.svg', publicDir),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-126 -126 252 252">${sun(true, 1.6)}</svg>\n`,
);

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
    `<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${art(0, false)}`,
  );
  await page.screenshot({ path: new URL(`icons/${name}.png`, publicDir).pathname });
}
await browser.close();
