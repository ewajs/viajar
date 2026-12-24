# Decisions

One entry each: what, why, what was discarded. Newest at the bottom.

## 0001. TypeScript, Vite, Lit and one package (2026-12-24)

Same stack as Apsis, which the owner knows. A plain-modules site like Truco's would strain
under a large bilingual catalogue, a map library and generated data. Folder boundaries are
lint rules, not packages.

## 0002. Texts are written in both languages where they're used (2026-12-24)

`t({ es, en })` instead of `@lit/localize`. The two texts sit side by side, a missing one is a
type error, and the catalogue has the same shape. Apsis keeps ids, a separate file and a test
to match them; with two languages that buys nothing. Revisit with a third.

## 0003. The map, travel times and weather are providers (2026-12-24)

`src/core/providers.ts` has one contract for each and `main.ts` picks who fulfils it. Ours come
first: MapLibre with our own terrain, a road network computed from OpenStreetMap, Open-Meteo.
All three have an offline part, which is the point on roads without signal.

Google's could replace them, with conditions to know beforehand: they need a paid key; their
terms limit storing results and showing them on another company's map, so its map and travel
times go together; and travel times would have to be fetched for the places being compared.
Nothing is written for Google until there is a key to test it with.

## 0004. Installable and offline (2026-12-24)

The app is precached; data, terrain and photos are cached as they're used, or all at once for a
trip on request. Data stays out of the precache so new places aren't an app update. As in
Apsis, a new version waits for a safe moment (`src/core/updates.ts`).

## 0005. GitHub Pages, one workflow (2026-12-24)

CI builds once and deploys that build from `main`, at `ezequielwajs.com/viajar/`. The
owner's user site already covers the domain, so there's no `CNAME` here. Browser tests run
locally. No backend: nothing needs one yet.

## 0006. The catalogue names photos; a script does the rest (2026-12-24)

An entry only lists file names on Wikimedia Commons. The script fetches author, licence and
image, so a credit can't be mistyped, and it refuses licences we can't use. Climate comes from
measurements the same way. What remains in the YAML is judgement (appeal, crowds), always
ours and always shown as an estimate.

## 0007. Islas Malvinas (2026-12-24)

Shown as Argentine territory and labelled in Spanish, as Argentine cartography does. The online
street detail comes from OpenStreetMap and may label them its own way.

## 0008. A road network of our own, small enough to carry (2026-12-24)

Travel times come from OSRM over OpenStreetMap, run on our machine, reduced to the legs that
matter (a greedy spanner). Discarded: asking a routing server from the app (needs signal, and the
public one isn't ours to lean on); storing all times between all places (no routes to draw, and
gravel would need a second table). See [the roads guide](guides/roads.md).

## 0009. A plan is places and nights; the rest is worked out (2026-12-24)

A saved plan only has stops, nights, day trips and visits on the way. Days, drives, totals and
problems are computed when shown, so nothing can contradict anything. Nights that only break a
long drive are marked, and the planner works them out again after every change. A shared link
carries the same plan and always becomes a new trip, never replaces one.
