#!/bin/sh
# Builds the two road networks and serves them, for `npm run data:roads`:
#
#   scripts/roads/network.sh build   # about 10 minutes, 5 GB of RAM and of disk
#   scripts/roads/network.sh up      # any road on :5055, paved first on :5056
#   scripts/roads/network.sh down
#
# Needs Docker and uv. Everything lands in .cache/roads (or $ROADS_DIR), which can be deleted afterwards.
set -e
here=$(cd "$(dirname "$0")" && pwd)
dir=${ROADS_DIR:-$here/../../.cache/roads}
mkdir -p "$dir"
dir=$(cd "$dir" && pwd)
image=ghcr.io/project-osrm/osrm-backend
osrm() { docker run --rm -v "$dir:/data" -v "$here:/profiles:ro" $image "$@"; }

case "$1" in
  build)
    pbf=$dir/argentina.osm.pbf
    [ -f "$pbf" ] || curl -fSL -o "$pbf" https://download.geofabrik.de/south-america/argentina-latest.osm.pbf
    for network in any paved; do
      profile=viajar
      [ $network = paved ] && profile=viajar-paved
      ln -f "$pbf" "$dir/$network.osm.pbf"
      osrm osrm-extract -p /profiles/$profile.lua /data/$network.osm.pbf
      osrm osrm-partition /data/$network.osrm
      osrm osrm-customize /data/$network.osrm
    done
    uv run --with osmium "$here/fuel.py" "$pbf" "$dir/fuel.json"
    ;;
  up)
    port=5055
    for network in any paved; do
      docker run -d --rm --name viajar-$network -p 127.0.0.1:$port:5000 -v "$dir:/data" \
        $image osrm-routed --algorithm mld --max-table-size 2000 /data/$network.osrm
      port=$((port + 1))
    done
    ;;
  down) docker stop viajar-any viajar-paved ;;
  *) echo "usage: $0 build|up|down" >&2; exit 1 ;;
esac
