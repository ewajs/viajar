# The map

The map is [MapLibre GL](https://maplibre.org/) drawing our own files, with streets from
OpenFreeMap on top when there's signal. The app only knows `MapProvider` in
[`src/core/providers.ts`](../../src/core/providers.ts); `src/map` fulfils it and is the only
folder that imports MapLibre. Decisions 0010 to 0012 say why it is built this way.

## MapLibre in one paragraph

MapLibre draws a **style**: a list of **sources** (where data comes from: tiles, GeoJSON) and
**layers** (how to paint part of a source: a fill, a line, shaded relief), bottom to top.
Colours and widths are **paint properties**, and may be expressions of the zoom or of a
feature's properties. Tiles are parsed in web workers. Changing a paint property repaints
without reloading anything, which is how dark mode switches with no flash.

## The pieces

| File                            | Does                                                                       |
| ------------------------------- | -------------------------------------------------------------------------- |
| `src/core/terrain.ts`           | What the base covers, its version, tile arithmetic. Shared with the script |
| `src/core/layout.ts`            | Which markers show whole and which names fit. Pure, tested                 |
| `src/core/lines.ts`             | A line's middle and its first part                                         |
| `scripts/terrain/`              | Builds `public/terrain/<version>/`                                         |
| `src/map/maplibre.ts`           | The provider: makes the map and wires the rest                             |
| `src/map/style.ts`              | Every layer, as data                                                       |
| `src/map/palette.ts`            | The map's own colours, light and dark                                      |
| `src/map/markers.ts`, `map.css` | Markers, line labels and base names, as HTML                               |
| `src/map/lines.ts`              | The trip's lines and their drawing-on                                      |
| `src/map/detail.ts`             | The online extra: when it's added and taken out                            |
| `dev/`                          | A page to try it alone, screenshots and measurements                       |

## The base (offline)

`node scripts/terrain/build.ts` writes, and we commit:

- `dem/{z}/{x}/{y}.webp`: elevation as Terrarium pixels (red and green hold the metres).
  Two tiers (`ELEVATION_TIERS`): `far`, zooms 3 to 5 over South America below the equator,
  and `near`, zooms 6 and 7 over lon -76..-52, lat -56..-20. The script checks that WebP
  kept every byte.
- `base.json`: GeoJSON with the sea (a rectangle with the land as holes), everything that
  isn't Argentina (to wash it out), lakes, rivers, borders and names. Each feature says what
  it is in `t`.

The style paints each tier twice: `color-relief` turns height into colour (the ramp in
`palette.ts`) and `hillshade` adds light and shadow. The near tier is opaque and sits on the
far one. Terrain is cached by the service worker as it's used (`viajar-terrain`), never
refreshed: **a rebuild that changes a file needs a new `TERRAIN_VERSION`**.

## The online extra

`detail.ts` asks OpenFreeMap where today's tiles are, adds a vector source and the layers of
`detailGround` and `detailLabels` (roads, gravel dashed, towns, parks, peaks), and removes
them when the browser goes offline or four tiles in a row fail, trying again later. Once a
first tile has arrived, our coarse sea, lakes and rivers fade out past zoom 9, where
OpenStreetMap's are exact. Its letters need no font files: with no `glyphs` in the style,
MapLibre draws text with the page's fonts.

## Markers and names

HTML over the canvas. While the map moves, the layer is slid and scaled as a whole; each
element is only moved when that stops being exact. A few times a second, and when the map
stops, `layout` decides: trip markers always show (smaller when crowded), suggestions are
photos if there's room and dots if not, names take the first free side, and province and
country names take what's left. Then the map is told where they ended up (`blockers` in
`style.ts`) so the detail writes no town name under them.

## What it shows, and when

The map answers one question at a time. [`src/ui/moment.ts`](../../src/ui/moment.ts) says which places
and lines are drawn, which are faded, and what is framed:

| Where one is               | Shown                                               | Framed                     |
| -------------------------- | --------------------------------------------------- | -------------------------- |
| Exploring, choosing        | Everything; the lesser places (`worth`) from closer | The country                |
| The itinerary              | Only the trip                                       | Its stops, not one's home  |
| A stop, or its days        | It, its days and what's around; the rest faded      | All of that, near          |
| A drive, or a day in "Hoy" | It, and where to fill up                            | It                         |
| A place                    | It and the way there from where one sleeps          | Both; closing it goes back |

Stops have a photo and a number, and only the number when there's no room. Every other place is an
icon that says what it is (`kindOf`), in the color of its family; filled in when it's in the trip.
The layers button adds fuel stations and more places. A row that names a place carries `data-place`,
so the mouse over it makes its marker stand out.

## Trying it

```
npm run data && npx vite --port 5191     # http://localhost:5191/viajar/dev/map.html
node dev/shots.ts                         # screenshots into .cache/shots/
node dev/perf.ts 300                      # frame and layout times, slowed four times
```

## Credits

`maplibreProvider.credits` lists them and the map always shows them (folded into "©" on a
phone once it's moved): OpenStreetMap, OpenFreeMap and OpenMapTiles for the detail; Natural
Earth (public domain) and the Mapzen terrain tiles, whose sources (SRTM, GMTED2010, ETOPO1)
ask for the line we print.
