# /// script
# requires-python = ">=3.12"
# dependencies = ["osmium==4.2.0", "shapely==2.2.0"]
# ///
"""put the rails that lie in the streets of a city into its map data.

uv run scene/tracks.py <extract.osm.pbf> <sf|calgary>
toronto has its rails from scene/collect.py.
"""

import json
import sys
from pathlib import Path

import osmium
from shapely import LineString, box, get_parts

root = Path(__file__).resolve().parent
extract, city = sys.argv[1:]
sys.path.insert(0, str(root / city / "region"))
from coordinates import CORE, EAST, LAT, LON, SOUTH  # noqa: E402

path = root / city / f"{city}.json"
data = json.loads(path.read_text())
north, east, south, west = CORE
area = box(north, -west, south, -east).buffer(40, join_style="mitre")

rails = []
ways = osmium.FileProcessor(extract).with_locations()
for way in ways.with_filter(osmium.filter.KeyFilter("railway")):
    tags = dict(way.tags)
    if not way.is_way() or tags["railway"] not in ("tram", "light_rail"):
        continue
    # the subway and the viaducts are no part of a street.
    if tags.get("tunnel", "no") != "no" or tags.get("bridge", "no") != "no":
        continue
    line = LineString(
        [((LAT - n.lat) * SOUTH, (n.lon - LON) * EAST) for n in way.nodes]
    ).intersection(area)
    kind = "cable" if tags.get("gauge") == "1067" else "tram"
    for part in get_parts(line):
        if part.geom_type == "LineString" and part.length > 2:
            rails.append([kind, [[round(x, 2), round(y, 2)] for x, y in part.coords]])

rails.sort()
data["rails"] = rails
path.write_text(json.dumps(data, separators=(",", ":")))
print(city, len(rails), "lines", {kind: sum(r[0] == kind for r in rails) for kind, _ in rails})
