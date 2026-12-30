# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy==2.6.0", "shapely==2.2.0"]
# ///
"""keep town centres and an evenly spaced sample of the surrounding houses."""

import json
import sys
from pathlib import Path

import numpy as np
import shapely
from coordinates import BOUNDS, SITES

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from editions.network import number


def occupied(points, w, d, angle):
    a = np.array([-0.5, -0.5, 0.5, 0.5]) * w[:, None]
    b = np.array([-0.5, 0.5, 0.5, -0.5]) * d[:, None]
    c, s = np.cos(angle[:, None]), np.sin(angle[:, None])
    x, z = points[:, 0, None], points[:, 1, None]
    return shapely.polygons(np.stack((x + a * c - b * s, z + a * s + b * c), axis=-1))


def blocks(batch):
    polygons = shapely.polygons(
        shapely.linearrings(
            np.concatenate([p for p, _ in batch]),
            indices=np.repeat(np.arange(len(batch)), [len(p) for p, _ in batch]),
        )
    )
    area = shapely.area(polygons)
    valid = (area > 25) & (area < 180000)
    height = np.array([h for _, h in batch])[valid]
    with np.errstate(invalid="ignore", divide="ignore"):
        corners = shapely.get_coordinates(shapely.oriented_envelope(polygons[valid])).reshape(-1, 5, 2)
    centre = (corners[:, 0] + corners[:, 2]) / 2
    side = corners[:, 1] - corners[:, 0]
    sizes = np.linalg.norm(np.diff(corners[:, :3], axis=1), axis=2)
    # a courtyard should not count as floor area.
    sizes *= np.minimum(0.96, np.sqrt(area[valid] / np.maximum(1, sizes.prod(1))))[:, None]
    angle = np.arctan2(side[:, 1], side[:, 0])
    return np.column_stack([centre, sizes, height, angle])[(sizes.min(1) > 3) & (sizes.max(1) < 400)]


def build(cache):
    data = json.loads((cache / "network.json").read_text())
    towns = np.array([p[1:] for p in data["places"]])
    centers = shapely.STRtree(shapely.points(towns))
    roads = data["roads"]
    lines = [shapely.LineString(zip(p[::2], p[1::2])) for *_, p in roads]
    streets = shapely.STRtree(lines)
    widths = np.array([r[1] / 2 + 1.2 for r in roads])
    district = shapely.box(*data["core"]).buffer(5)
    region = shapely.box(*BOUNDS)
    lots = {}
    taken = 0

    def add(batch):
        nonlocal taken
        part = blocks(batch)
        part[:, :5] = np.round(part[:, :5], 1)
        part[:, 5] = np.round(part[:, 5], 4)
        x, z, w, d, h, angles = part.T
        outlines = occupied(part, w, d, angles)
        keep = shapely.within(outlines, region) & shapely.disjoint(outlines, district)
        for bounds in SITES.values():
            keep &= ~shapely.contains_xy(shapely.box(*bounds), x, z)
        # use the rounded rectangles that physics will see. no facade may
        # overhang a road, even around the inside of a hairpin.
        a, b = streets.query(outlines, predicate="dwithin", distance=18)
        blocked = shapely.distance(outlines[a], streets.geometries[b]) < widths[b]
        keep[a[blocked]] = False
        chosen = part[keep]
        taken += len(chosen)
        close = centers.nearest(shapely.points(chosen[:, :2]))
        distances = np.linalg.norm(chosen[:, :2] - towns[close], axis=1)
        for row, away in zip(chosen.tolist(), distances):
            x, z, w, d, h, _ = row
            spacing = 22 if away < 800 else 44 if away < 1800 else 92
            key = (x, z) if h >= 21 or w * d >= 3000 else (spacing, x // spacing, z // spacing)
            size = w * d * h
            if key not in lots or size > lots[key][0]:
                lots[key] = (size, row)

    batch = []
    for line in (cache / "houses.jsonl").open():
        i, t, p = json.loads(line)
        if len(p) < 4 or t["building"] in (
            "roof",
            "shed",
            "no",
            "garage",
            "carport",
            "construction",
            "ruins",
        ):
            continue
        height = number(t, "height") or 3.3 * number(t, "building:levels")
        if not 2 <= height <= 360:
            height = (5.6 + (i % 4) * 0.7) if t["building"] in ("yes", "house", "detached") else 8 + (i % 5)
        batch.append((p, height))
        if len(batch) >= 20000:
            add(batch)
            batch.clear()
    if batch:
        add(batch)
    print("unobstructed, retained", taken, len(lots))
    (cache / "buildings.json").write_text(
        json.dumps([lot for _, lot in lots.values()], separators=(",", ":"))
    )


if __name__ == "__main__":
    build(Path(sys.argv[1]))
