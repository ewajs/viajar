"""Lists the fuel stations in an OpenStreetMap extract, for scripts/roads/build.ts.

uv run --with osmium scripts/roads/fuel.py argentina.osm.pbf fuel.json

Writes [[latitude, longitude], ...]. Python because pyosmium reads the format in seconds.
"""

import json
import sys

import osmium

stations = []
source, target = sys.argv[1:]
for item in (
    osmium.FileProcessor(source)
    .with_locations()
    .with_filter(osmium.filter.KeyFilter("amenity"))
):
    if item.tags.get("amenity") != "fuel":
        continue
    if item.is_node():
        stations.append((item.location.lat, item.location.lon))
    elif item.is_way():
        corners = [n for n in item.nodes if n.location.valid()]
        if corners:
            stations.append(
                (
                    sum(n.location.lat for n in corners) / len(corners),
                    sum(n.location.lon for n in corners) / len(corners),
                )
            )

with open(target, "w") as file:
    json.dump([[round(lat, 5), round(lon, 5)] for lat, lon in stations], file)
print(f"{len(stations)} fuel stations")
