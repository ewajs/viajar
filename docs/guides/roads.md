# Roads and travel times

Planning compares thousands of routes and has to work without signal, so every travel time comes
from a small network of our own, computed once from OpenStreetMap.

## From OpenStreetMap to a few hundred legs

1. `scripts/roads/network.sh build` downloads Argentina's map and prepares it with
   [OSRM](https://project-osrm.org), a routing engine, in Docker. It does so twice, with its car
   profile plus one thing of ours ([`viajar.lua`](../../scripts/roads/viajar.lua)): every unpaved
   road is marked. In the second network unpaved roads weigh ten times more, so its routes go a
   long way round to stay on asphalt.
2. `npm run data:roads` asks both networks for the time between every two places, and keeps the
   legs that matter. This is a **greedy spanner**: going from the nearest pair to the farthest,
   a pair gets its own leg only if chaining the legs already chosen would take over 5 % longer
   than the real route. Buenos Aires to Mendoza ends up as a chain of legs between towns on
   route 7, which is also how one would draw it.
3. In the app, [`src/core/roads.ts`](../../src/core/roads.ts) finds the cheapest chain between any
   two places with **Dijkstra's algorithm**: starting from one place, always settle the nearest one
   not yet settled, and see whether going through it improves its neighbours. The shape on the map
   is the legs' shapes, joined.

For a driver who avoids gravel, each unpaved kilometre counts as twelve extra minutes when
choosing. It never changes the time shown.

## Fuel

`data/generated/stations.json` has every station in the country, from the same OpenStreetMap extract
([`fuel.py`](../../scripts/roads/fuel.py)): where it is, its brand, and whether it sells CNG.

[`refuel.ts`](../../src/core/planner/refuel.ts) goes through the whole trip in the order it's driven,
day trips included, with the stations within 5 km of the road (so a town the road goes round counts).
It's the greedy rule for the fewest stops: carry on until the tank wouldn't reach the next station with
the reserve untouched, and fill up at the last one before that. It says where to fill up, where the
range isn't enough, and where the stretch without any is long enough to mention.

## How good are the times?

They're an estimate of driving time on a normal day: no stops, no traffic, no road works. OSRM
assumes 80 % of each road's limit by default. Argentine sources give shorter times on long
drives, so we use 86 %.

A road is paved or not according to OpenStreetMap. Tracks and unclassified roads with no surface
noted are taken as unpaved, everything else as paved. Mistakes are best fixed in
[OpenStreetMap itself](https://www.openstreetmap.org), for everyone; the next build picks them up.

Where a place is over a kilometre from any road in the map (a private or missing track), the gap is
added as winding gravel at 25 km/h.

The map ends at the border, so the way to Tierra del Fuego, through Chile, is written by hand in
[`extra.ts`](../../scripts/roads/extra.ts).

## After adding places

```sh
scripts/roads/network.sh build   # once; about 10 minutes, 5 GB of disk
scripts/roads/network.sh up
OSM_DATE=2026-12-23 npm run data:roads
OSM_DATE=2026-12-23 npm run data:fuel    # every station
scripts/roads/network.sh down
```

It lists the places that are far from any road: check their coordinates. `roads.json` derives from
OpenStreetMap, so it's under the [ODbL](https://opendatacommons.org/licenses/odbl/) and not the
code's licence.
