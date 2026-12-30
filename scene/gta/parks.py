# /// script
# requires-python = ">=3.12"
# dependencies = ["shapely==2.2.0"]
# ///
"""compact vector parks, woodlands, water bodies and rivers for the street map."""

import gzip
import json
import sys
from collections import defaultdict
from pathlib import Path

from coordinates import BOUNDS
from shapely import LineString, Polygon, box, get_parts

OUT = Path(__file__).resolve().parents[2] / "deck/gta/parks.bin"
TILE = 4096


def feature(tags, points):
    kind = tags.get("natural") or tags.get("landuse") or tags.get("leisure")
    if tags.get("waterway") in ("river", "canal"):
        return 3, LineString(points).simplify(4)
    if points[0] != points[-1] or len(points) < 4:
        return
    if kind in ("water", "reservoir"):
        layer, minimum, tolerance = 2, 1300, 4
    elif kind in ("park", "recreation_ground", "golf_course", "pitch", "garden"):
        layer, minimum, tolerance = 1, 1400, 4
    elif kind in ("wood", "forest", "scrub"):
        layer, minimum, tolerance = 0, 10000, 12
    else:
        return
    area = Polygon(points)
    if area.area >= minimum:
        return layer, area.simplify(tolerance, preserve_topology=False)


def parks(cache):
    region = box(*BOUNDS)
    tiles = defaultdict(list)
    for line in (cache / "land.jsonl").open():
        _, tags, points = json.loads(line)
        item = feature(tags, points)
        if not item:
            continue
        layer, shape = item
        if shape.is_empty or not region.intersects(shape):
            continue
        name = tags.get("name", "") if layer in (1, 2) and shape.area > 26000 else ""
        for piece in get_parts(shape):
            n, e, s, w = [int(v // TILE) for v in piece.bounds]
            for i in range(n, s + 1):
                for j in range(e, w + 1):
                    x, z = i * TILE, j * TILE
                    tile = box(x, z, x + TILE, z + TILE)
                    for part in get_parts(piece.intersection(tile)):
                        if layer == 3 and part.geom_type == "LineString":
                            coords = part.coords
                        elif layer != 3 and part.geom_type == "Polygon" and part.area > 16:
                            coords = part.exterior.coords[:-1]
                        else:
                            continue
                        # offsets in two-metre steps, relative to the previous vertex.
                        path = [layer, name if len(name) <= 34 else ""]
                        a = b = 0
                        for u, v in coords:
                            c, d = round((u - x) / 2), round((v - z) / 2)
                            path.extend((c - a, d - b))
                            a, b = c, d
                        tiles[f"{i},{j}"].append(path)
    raw = json.dumps(tiles, separators=(",", ":"), ensure_ascii=False).encode()
    size = OUT.write_bytes(gzip.compress(raw, compresslevel=9, mtime=0))
    print(len(tiles), "tiles,", sum(map(len, tiles.values())), "features,", size, "bytes")


if __name__ == "__main__":
    parks(Path(sys.argv[1]))
