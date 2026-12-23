# /// script
# requires-python = ">=3.12"
# dependencies = ["osmium==4.2.0", "shapely>=2.1,<3"]
# ///
"""Estimate Toronto's distant street lights from the same road survey as region.py.

Run uv run scene/flight-lamps.py /path/to/Toronto.osm.pbf to refresh the deck.
Each record is little-endian signed x, z in metres, then an unsigned lamp type.
"""

import itertools
import json
import math
import struct
import sys
from collections import defaultdict
from pathlib import Path
from zlib import crc32

import osmium
import shapely
from shapely.geometry import Polygon
from shapely.ops import linemerge

DECK = Path(__file__).resolve().parents[1] / "deck"
# allow a two kilometre view beyond the flight limits on each side.
X_MIN, X_MAX = -16400, 10600
Z_MIN, Z_MAX = -10800, 27700
ARTERIAL = {"motorway", "trunk", "primary", "secondary", "tertiary"}
LOCAL = {"residential", "unclassified", "living_street"}
RECORD = struct.Struct("<hhB")


def local(node):
    # match the flight backdrop, including its west-positive z.
    return round((43.6407061 - node.lat) * 111100, 1), round(
        (-79.3915229 - node.lon) * 80500, 1
    )


def roads(source):
    groups = defaultdict(list)
    ways = (
        osmium.FileProcessor(source, osmium.osm.WAY | osmium.osm.NODE)
        .with_locations("flex_mem")
        .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
        .with_filter(osmium.filter.KeyFilter("highway"))
    )
    for way in ways:
        tags = way.tags
        road = tags["highway"].removesuffix("_link")
        if road not in ARTERIAL and road not in LOCAL:
            continue
        if (
            tags.get("tunnel", "no") != "no"
            or tags.get("lit") == "no"
            or tags.get("area") == "yes"
            or tags.get("covered") == "yes"
            or len(way.nodes) < 2
        ):
            continue
        points = [local(n) for n in way.nodes]
        x, z = zip(*points)
        if min(x) > X_MAX or max(x) < X_MIN or min(z) > Z_MAX or max(z) < Z_MIN:
            continue
        name = tags.get("name") or tags.get("ref") or str(way.id)
        groups[road in ARTERIAL, name].append(points)
    return groups


def samples(line, pitch):
    # centre the row with half a pitch at each end on average.
    length = line.length
    if length < pitch / 2:
        return
    count = max(1, round(length / pitch))
    distance = (length - (count - 1) * pitch) / 2
    for (x, z), (u, v) in itertools.pairwise(line.coords):
        segment = math.hypot(u - x, v - z)
        while distance < segment:
            yield (
                round(x + (u - x) * distance / segment),
                round(z + (v - z) * distance / segment),
            )
            distance += pitch
        distance -= segment


def lights(groups):
    airports = shapely.union_all(
        [
            Polygon(site["outline"]).buffer(0)
            for site in json.loads((DECK / "airports.json").read_text())
        ]
    )
    shapely.prepare(airports)
    bins = defaultdict(list)
    # lay the main routes first so local streets yield at crowded junctions.
    for arterial, name in sorted(groups, reverse=True):
        seed = crc32(name.encode())
        pitch = 32 + seed % 7 if arterial else 45 + seed % 10
        # local amber/led = 0/1, arterial gold/ivory = 2/3.
        kind = 2 * arterial + ((seed >> 8) % 10 < (6 if arterial else 4))
        # join named ways before sampling so osm edits don't reset spacing.
        paths = linemerge(groups[arterial, name])
        for line in shapely.get_parts(paths):
            for x, z in samples(line, pitch):
                if not (X_MIN <= x <= X_MAX and Z_MIN <= z <= Z_MAX):
                    continue
                if shapely.intersects_xy(airports, x, z):
                    continue
                i, j = x // 12, z // 12
                if any(
                    (u - x) ** 2 + (v - z) ** 2 < 12**2
                    for a in range(i - 1, i + 2)
                    for b in range(j - 1, j + 2)
                    for u, v in bins.get((a, b), ())
                ):
                    continue
                bins[i, j].append((x, z))
                yield x, z, kind


if __name__ == "__main__":
    data = bytearray()
    totals = [0] * 4
    for x, z, kind in lights(roads(sys.argv[1])):
        data.extend(RECORD.pack(x, z, kind))
        totals[kind] += 1
    if not all(totals):
        raise ValueError(f"incomplete survey, lamp counts by type: {totals}")
    (DECK / "toronto-lamps.bin").write_bytes(data)
    print(f"{sum(totals)} lights, {totals} by type, {len(data)} bytes")
