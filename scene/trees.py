# /// script
# requires-python = "==3.13.*"
# dependencies = ["numpy>=2,<3", "scipy>=1.15,<2", "shapely==2.2.0"]
# ///
"""plant the real trees of toronto from two lists of the city.

usage: uv run scene/trees.py <current-street-tree-data .csv> <tree_wgs84 .zip>

the list of the street trees knows the species and the trunk of every tree that the city
cares for. the laser survey knows the place and the height of the trees on all ground, public
or private, but no species. a street tree takes its height from the survey when a surveyed
crown stands on it, and from its trunk when none does.

the result is scene/trees.json: { "kinds": [name, ...], "trees": [[south, east, kind, height], ...] }
in metres. the kinds are the ones of deck/species.js. an empty name means that nobody wrote
the species down, and the page then chooses one from the streets of the city.

the streets of the first map keep the trees that their races and replays know, see area.py.
sources and licences are in NOTICES.md.
"""

import csv
import io
import json
import re
import sys
import zipfile
from pathlib import Path

import numpy as np
from area import BOUNDS, FIRST
from district import asphalt, lake, structures
from scipy.spatial import cKDTree
from shapely import points

LAT, LON, NORTH, EAST = 43.6407061, -79.3915229, 111100, 80500
# the first words that fit the english name of a species decide which kind we draw.
KINDS = {
    "calleryPear": "pear apple cherry plum serviceberry lilac magnolia hawthorn dogwood redbud amur japanese mountain-ash rowan tatarian paperbark fringetree",
    "silverMaple": "silver freeman red manitoba",
    "norwayMaple": "maple",
    "honeyLocust": "locust coffeetree pagoda",
    "londonPlane": "planetree sycamore tulip",
    "oak": "oak beech horsechestnut chestnut buckeye",
    "linden": "linden basswood katsura mulberry catalpa",
    "elm": "elm hackberry zelkova hornbeam ironwood hophornbeam",
    "ash": "ash walnut hickory butternut ailanthus corktree",
    "ginkgo": "ginkgo",
    "pine": "pine larch",
    "spruce": "spruce fir hemlock cedar juniper yew redwood cypress",
    "aspen": "birch aspen",
    "poplar": "poplar cottonwood willow alder",
}
SMALL = "calleryPear"
kinds = ["", *KINDS]
words = [(word, kind) for kind, text in KINDS.items() for word in text.split()]


def kind_of(name):
    """a japanese lilac is small, a japanese elm is not, so the tree comes before its country."""
    name = name.lower()
    found = [(name.index(w), kind) for w, kind in words if w in name and w not in ("japanese", "amur", "red", "silver")]
    if "maple" in name:
        small = "japanese" in name or "amur" in name
        soft = any(w in name for w in ("silver", "freeman", "red", "manitoba"))
        return SMALL if small else "silverMaple" if soft else "norwayMaple"
    return min(found)[1] if found else ""


def height_of(trunk, kind):
    """metres of height for a trunk in centimetres, from the trees that both lists hold."""
    grown = 3 + 21 * (1 - np.exp(-min(trunk, 150) / 48))
    return min(grown, 7) if kind == SMALL else grown


def inside(x, y):
    north, west, south, east = BOUNDS
    n, w, s, e = FIRST
    known = (x >= n) & (x <= s) & (y >= w) & (y <= e)
    return (x > north) & (x < south) & (y > west) & (y < east) & np.logical_not(known)


def street_trees(path):
    out = []
    with open(path, newline="") as rows:
        for row in csv.DictReader(rows):
            spot = re.findall(r"-?\d+\.\d+", row["geometry"])
            if len(spot) < 2:
                continue
            x, y = (LAT - float(spot[1])) * NORTH, (float(spot[0]) - LON) * EAST
            if inside(x, y):
                out.append((x, y, float(row["TREE_SIZE_DBH"] or 0), kind_of(row["SPECIES_COMMON_NAME"])))
    return out


def crowns(path):
    """the points of a shapefile and one column of its table, without the rest in memory."""
    with zipfile.ZipFile(path) as z:
        name = next(n[:-4] for n in z.namelist() if n.lower().endswith(".shp"))
        shape = np.frombuffer(z.read(name + ".shp"), np.uint8, offset=100).reshape(-1, 28)
        spots = shape[:, 12:28].copy().view("<f8")
        x, y = (LAT - spots[:, 1]) * NORTH, (spots[:, 0] - LON) * EAST
        keep = np.flatnonzero(inside(x, y))
        tall = np.zeros(len(keep))
        with z.open(name + ".dbf") as table:
            head = table.read(32)
            start, width = int.from_bytes(head[8:10], "little"), int.from_bytes(head[10:12], "little")
            fields, at = {}, 1
            columns = io.BytesIO(table.read(start - 32))
            while len(column := columns.read(32)) == 32 and column[0] != 13:
                fields[column[:11].split(b"\0")[0].decode()] = at, at + column[16]
                at += column[16]
            a, b = fields["DERIVED_HE"]
            first = done = 0
            while done < len(keep):
                block = np.frombuffer(table.read(width * 100_000), np.uint8)
                # one byte marks the end of the file.
                block = block[: len(block) // width * width].reshape(-1, width)
                here = keep[done:][keep[done:] < first + len(block)] - first
                for row in block[here, a:b]:
                    text = row.tobytes().strip()
                    tall[done] = float(text) if re.fullmatch(rb"\d+(\.\d+)?", text) else 0
                    done += 1
                first += len(block)
    return np.column_stack((x[keep], y[keep], tall))


def plant():
    streets, tops = street_trees(sys.argv[1]), crowns(sys.argv[2])
    tops = tops[(tops[:, 2] > 2) & (tops[:, 2] < 42)]
    near, which = cKDTree(tops[:, :2]).query([t[:2] for t in streets])
    rows, taken = [], []
    for (x, y, trunk, kind), far, i in zip(streets, near, which):
        measured = tops[i, 2] if far < 3.5 else 0
        guess = height_of(trunk, kind) if trunk else 8
        # a small tree under the crown of a large one is not as tall as that crown.
        rows.append((x, y, kind, measured if 0.5 * guess < measured < 2 * guess else guess))
        taken.append((x, y))
    alone = cKDTree(taken).query(tops[:, :2])[0] > 3.5
    rows += [(x, y, "", h) for x, y, h in tops[alone]]
    print(len(streets), "street trees,", int(alone.sum()), "others")
    # some trees of the list stand at the address of a house, and some crowns lean over a roof.
    spots = points([r[:2] for r in rows])
    free = ~(asphalt.dwithin(spots, 0.55) | structures.dwithin(spots, 0.55) | lake.dwithin(spots, 0.55))
    print(int((~free).sum()), "stand in a road, a building or the lake")
    kept = [[round(x, 1), round(y, 1), kinds.index(kind), round(float(h), 1)] for (x, y, kind, h), ok in zip(rows, free) if ok]
    kept.sort(key=lambda t: (t[0] // 512, t[1] // 512, t[0], t[1]))
    text = ",\n".join(",".join(json.dumps(t, separators=(",", ":")) for t in kept[i : i + 12]) for i in range(0, len(kept), 12))
    Path(__file__).with_name("trees.json").write_text(f'{{"kinds":{json.dumps(kinds, separators=(",", ":"))},"trees":[\n{text}\n]}}\n')
    print(len(kept), "trees,", {k or "unknown": sum(t[2] == i for t in kept) for i, k in enumerate(kinds)})


if __name__ == "__main__":
    plant()
