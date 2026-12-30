# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy==2.5.5", "osmium==4.2.0", "shapely==2.2.0"]
# ///
"""which of two bridges is the upper one. see heights.mjs.

the map of a region knows three levels: below the ground, on it and above it. where two bridges cross, or two tunnels, that is
not enough. this takes the true levels from the raw map and writes down each road that is more than one level from the ground.
run it again after the map has changed.

usage: uv run scene/editions/levels.py <city> <extract.osm.pbf>"""

import gzip
import json
import sys
from pathlib import Path

import numpy as np
import osmium
import shapely

SCENE = Path(__file__).resolve().parents[1]
# the origin of each city, and the metres in a degree.
ORIGINS = {
    "nyc": (40.7579, -73.9855, 111100, 84440),
    "sf": (37.794, -122.397, 111000, 88080),
    "dubai": (25.1972, 55.2744, 110780, 100800),
}
# a road of the game is a way of the raw map if it lies so close to it, in metres, and runs in the same direction. the two decks
# of a bridge can be closer than that, so a way with the same name comes first.
CLOSE, ALONG = 1.5, 0.98


def raised(extract, lat, lon, south, east):
    """every bridge and tunnel of an extract, as its level, its name and its line in metres from the origin."""
    source = osmium.FileProcessor(extract, osmium.osm.NODE | osmium.osm.WAY).with_locations("flex_mem")
    for way in source.with_filter(osmium.filter.KeyFilter("highway")):
        if not way.is_way():
            continue
        tags, layer = way.tags, way.tags.get("layer", "").split(";")[0]
        above = (tags.get("bridge", "no") != "no") - (tags.get("tunnel", "no") != "no")
        level = int(layer) if layer.lstrip("+-").isdigit() else above
        line = [((lat - n.lat) * south, (lon - n.lon) * east) for n in way.nodes if n.location.valid()]
        if level and len(line) > 1:
            yield level, tags.get("name", ""), line


def pieces(lines):
    """the straight pieces of some lines, and the number of the line that each one belongs to."""
    ends = [np.stack([line[:-1], line[1:]], 1) for line in map(np.asarray, lines)]
    return np.concatenate(ends), np.repeat(np.arange(len(ends)), [len(e) for e in ends])


def main():
    name, extract = sys.argv[1:]
    folder = SCENE / name / "region"
    roads = json.loads(gzip.decompress((folder / "world.json.gz").read_bytes()))["roads"]
    own = [r for r, road in enumerate(roads) if road[2]]
    levels, names, lines = zip(*raised(extract, *ORIGINS[name]))
    here, of = pieces([np.reshape(roads[r][4], (-1, 2)) for r in own])
    there, way = pieces(lines)
    way_of = np.array(levels)[way]
    length, far = (np.linalg.norm(p[:, 1] - p[:, 0], axis=1) for p in (here, there))
    middle = shapely.points(here.mean(1))
    a, b = shapely.STRtree(shapely.linestrings(there)).query(middle, "dwithin", CLOSE)
    turn = np.abs(((here[a, 1] - here[a, 0]) * (there[b, 1] - there[b, 0])).sum(1)) / np.maximum(length[a] * far[b], 1e-9)
    side = np.array([roads[r][2] for r in own])
    fits = (turn > ALONG) & (np.sign(way_of[b]) == side[of[a]])
    a, b = a[fits], b[fits]
    away = shapely.distance(middle[a], shapely.linestrings(there[b]))
    other = np.array([roads[r][0] for r in own])[of[a]] != np.array(names)[way[b]]
    order = np.lexsort((away, other, a))
    a, b = a[order], b[order]
    a, first = np.unique(a, return_index=True)
    b = b[first]
    found = {}
    for n, r in enumerate(own):
        mine = of[a] == n
        if not mine.any():
            continue
        values = way_of[b[mine]]
        level = max(set(values.tolist()), key=lambda v: length[a[mine]][values == v].sum())
        if abs(level) > 1:
            found[r] = level
    known = len(np.unique(of[a]))
    (folder / "levels.json").write_text(json.dumps({"roads": len(roads), "levels": found}, separators=(",", ":")) + "\n")
    count = {level: list(found.values()).count(level) for level in sorted(set(found.values()))}
    print(name, len(own), "bridges and tunnels,", known, "found in the raw map, levels", count)


if __name__ == "__main__":
    main()
