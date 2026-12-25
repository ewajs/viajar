"""Lists the fuel stations in an OpenStreetMap extract, for scripts/roads/stations.ts.

uv run --with osmium scripts/roads/fuel.py argentina.osm.pbf fuel.json

Writes [[latitude, longitude, brand, sells CNG], ...]. Python because pyosmium reads the format in
seconds.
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
        at = (item.location.lat, item.location.lon)
    elif item.is_way():
        corners = [n for n in item.nodes if n.location.valid()]
        if not corners:
            continue
        at = (
            sum(n.location.lat for n in corners) / len(corners),
            sum(n.location.lon for n in corners) / len(corners),
        )
    else:
        continue
    brand = item.tags.get("brand") or item.tags.get("operator") or ""
    stations.append((*at, brand, item.tags.get("fuel:cng") == "yes"))

with open(target, "w") as file:
    json.dump(
        [[round(lat, 5), round(lon, 5), brand, cng] for lat, lon, brand, cng in stations],
        file,
        ensure_ascii=False,
    )
print(f"{len(stations)} fuel stations")
