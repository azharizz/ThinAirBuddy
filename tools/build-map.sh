#!/usr/bin/env bash
# Builds the offline trek map: one PMTiles file of OpenStreetMap vector tiles for the trek's bounding box
# (PRODUCT.md §6.10). Needs the go-pmtiles CLI (https://github.com/protomaps/go-pmtiles) and a network connection.
# Usage: tools/build-map.sh [minLng,minLat,maxLng,maxLat] [maxzoom]   (default: the Everest Base Camp demo pack)
# Output: web/public/maps/trek.pmtiles (not committed). Android: copy it to the app's files/maps/trek.pmtiles.
set -euo pipefail
BBOX="${1:-86.68,27.66,86.88,28.02}"
MAXZOOM="${2:-14}"
SOURCE="${PMTILES_SOURCE:-https://build.protomaps.com/$(date -u -v-2d +%Y%m%d 2>/dev/null || date -u -d '2 days ago' +%Y%m%d).pmtiles}"
OUT="$(cd "$(dirname "$0")/.." && pwd)/web/public/maps/trek.pmtiles"
command -v pmtiles >/dev/null || { echo "Install go-pmtiles first (brew install pmtiles)"; exit 1; }
echo "Extracting $BBOX (z<=$MAXZOOM) from $SOURCE"
pmtiles extract "$SOURCE" "$OUT" --bbox="$BBOX" --maxzoom="$MAXZOOM"
ls -lh "$OUT"
