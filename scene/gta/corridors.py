# /// script
# requires-python = ">=3.12"
# dependencies = ["osmium==4.2.0"]
# ///
"""extract the motorway exits, barriers and rail crossings from the same ontario file."""

import json
import sys
from pathlib import Path

import osmium
from coordinates import BOUNDS, local

KINDS = (
    ("highway", "motorway_junction"),
    ("highway", "motorway_link"),
    ("highway", "motorway"),
    ("railway", "rail"),
    ("barrier", "guard_rail"),
    ("barrier", "cable_barrier"),
    ("barrier", "jersey_barrier"),
)


def extract(source, cache):
    n, e, s, w = BOUNDS
    kinds = osmium.filter.TagFilter(*KINDS)
    survey = osmium.FileProcessor(source, osmium.osm.NODE | osmium.osm.WAY).with_locations("flex_mem")
    counts = {}
    with (cache / "corridors.jsonl").open("w") as out:
        for entry in survey.with_filter(kinds):
            node = entry.is_node()
            first = entry.location if node else entry.nodes[0].location
            if not first.valid():
                continue
            x, z = local(first.lat, first.lon)
            if not (n - 2000 < x < s + 2000 and e - 2000 < z < w + 2000):
                continue
            tags = entry.tags
            kind = tags.get("barrier") or tags.get("highway") or tags.get("railway")
            points = [(x, z)] if node else [local(p.lat, p.lon) for p in entry.nodes if p.location.valid()]
            if not node and len(points) < 2:
                continue
            count = counts.get(kind, 0)
            counts[kind] = count + 1
            keep = {
                k: v
                for k, v in tags
                if k in {"name", "ref", "maxspeed", "layer", "bridge", "oneway", "tunnel"}
                or k.startswith("destination")
            }
            print(json.dumps([kind, keep, points], ensure_ascii=False, separators=(",", ":")), file=out)
    print(counts)


if __name__ == "__main__":
    extract(sys.argv[1], Path(sys.argv[2]))
