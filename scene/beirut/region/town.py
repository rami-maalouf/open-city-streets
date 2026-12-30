"""what the surveys of the towns share: the ground between the posts of lebanon, and footprints as boxes.

zahle.py and sidon.py use it. each names its own houses, water and monuments."""

import gzip
import json
from itertools import pairwise
from math import atan2, ceil, cos, dist, hypot, sin
from pathlib import Path
from random import Random

import numpy as np
import rasterio
import shapely as geo
from scipy.ndimage import gaussian_filter, grey_opening, map_coordinates
from scipy.spatial import KDTree

ROOT = Path(__file__).resolve().parent
LAT, LON, SOUTH, EAST = 33.8938, 35.5018, 111100, 92350
# the coarse grid of lebanon has a post every 180 m. a town begins and ends on its posts.
COARSE, NORTH, WEST = 180, -184320, 138240
# a sixteenth of it is the distance between the posts of the finest tile that the game draws.
POST = 11.25
STOREY = 3.2


def snap(x, z):
    """the post of lebanon that is closest to a place."""
    return [round((c - o) / COARSE) * COARSE + o for c, o in zip((x, z), (NORTH, WEST))]


def position(node):
    return (LAT - node.lat) * SOUTH, (LON - node.lon) * EAST


def fade(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def inside(bounds, x, z, margin=0):
    n, e, s, w = bounds
    return n + margin <= x <= s - margin and e + margin <= z <= w - margin


# ---- the ground


def coarse(x, z):
    """the ground of lebanon between its posts: two flat triangles in each cell, as in regional.rs."""
    if not hasattr(coarse, "posts"):
        file = ROOT.parents[1] / "lebanon/lebanon-height.bin"
        coarse.posts = np.fromfile(file, "<i2").reshape(2049, 2049).astype(float)
    u, v = (np.asarray(x) - NORTH) / COARSE, (WEST - np.asarray(z)) / COARSE
    r, c = np.floor(u).astype(int), np.floor(v).astype(int)
    a, b, h = u - r, v - c, coarse.posts
    return np.where(
        a + b <= 1,
        (1 - a - b) * h[r, c] + a * h[r + 1, c] + b * h[r, c + 1],
        (a + b - 1) * h[r + 1, c + 1] + (1 - a) * h[r, c + 1] + (1 - b) * h[r + 1, c],
    )


def relief(path, bounds):
    """copernicus sees roofs and crowns. a small opening takes them away, and a blur the noise of the radar."""
    with rasterio.open(path) as src:
        dem, t = src.read(1).astype(float), src.transform
    n, e, s, w = bounds
    top, left = (int(v) for v in ((LAT - n / SOUTH + 0.02 - t.f) / t.e, (LON - w / EAST - 0.02 - t.c) / t.a))
    end = [int((LAT - s / SOUTH - 0.02 - t.f) / t.e), int((LON - e / EAST + 0.02 - t.c) / t.a)]
    top = int((LAT - n / SOUTH + 0.02 - t.f) / t.e)
    dem = gaussian_filter(grey_opening(dem[top : end[0], left : end[1]], (3, 3)), 1.1)

    def height(x, z):
        row = (LAT - np.asarray(x) / SOUTH - t.f) / t.e - 0.5 - top
        col = (LON - np.asarray(z) / EAST - t.c) / t.a - 0.5 - left
        return map_coordinates(dem, np.broadcast_arrays(row, col), order=1, mode="nearest")

    return height


def along(line, step):
    for a, b in pairwise(line):
        count = max(1, ceil(dist(a, b) / step))
        for k in range(count):
            yield a[0] + (b[0] - a[0]) * k / count, a[1] + (b[1] - a[1]) * k / count
    yield line[-1]


def ground(bare, roads, bounds, waters=()):
    """posts every 11.25 m. they are level across each street, and meet the coarse grid at the edge."""
    n, e, s, w = bounds
    x, z = np.arange(n, s + 1, POST), np.arange(w, e - 1, -POST)
    high = bare(x[:, None], z)
    posts = np.stack(np.meshgrid(x, z, indexing="ij"), -1).reshape(-1, 2)
    # the two banks of the river lie on one level too.
    points = np.array([p for line in [*waters, *(r[-1] for r in roads)] for p in along(line, 7)])
    far, near = KDTree(points).query(posts, 24, distance_upper_bound=60)
    close = np.isfinite(far[:, 0])
    far, near = far[close], near[close]
    weight = np.where(np.isfinite(far), np.exp((far[:, :1] ** 2 - far**2) / (2 * 15**2)), 0)
    level = np.append(bare(*points.T), 0)
    street, share = np.zeros(len(posts)), np.zeros(len(posts))
    street[close] = (weight * level[near]).sum(1) / weight.sum(1)
    share[close] = 1 - fade((far[:, 0] - 14) / 34)
    high += (street.reshape(high.shape) - high) * share.reshape(high.shape)
    edge = np.minimum(np.minimum(x - n, s - x)[:, None], np.minimum(w - z, z - e))
    base = coarse(np.clip(x, n, s - 1e-6)[:, None], np.clip(z, e + 1e-6, w))
    print("the finer ground differs by", np.round(np.percentile(high - base, [1, 25, 50, 75, 99]), 1))
    return base + (high - base) * fade(edge / 700)


# ---- the houses


def largest(free):
    """the largest rectangle of free cells: row, column, rows, columns."""
    rows, cols = len(free), len(free[0])
    best, tall = (0, 0, 0, 0, 0), [0] * cols
    for r in range(rows):
        line, stack = free[r], []
        for c in range(cols + 1):
            h = 0
            if c < cols:
                h = tall[c] = tall[c] + 1 if line[c] else 0
            start = c
            while stack and stack[-1][1] >= h:
                start, k = stack.pop()
                if k * (c - start) > best[0]:
                    best = (k * (c - start), r - k + 1, start, k, c - start)
            stack.append((start, h))
    return best


def boxes(shape):
    """a footprint as one to four rectangles, each with its middle, its two sides and its turn."""
    with np.errstate(divide="ignore", invalid="ignore"):
        ring = geo.get_coordinates(geo.oriented_envelope(shape))[:4]
    if not np.isfinite(ring).all():
        return []
    a, b = ring[1] - ring[0], ring[3] - ring[0]
    wide, deep = hypot(*a), hypot(*b)
    if min(wide, deep) < 2.4:
        return []
    turn, a, b = atan2(a[1], a[0]), a / wide, b / deep
    full = shape.area / (wide * deep)
    # most outlines are a hand-drawn rectangle.
    if full > 0.84:
        size = full**0.5
        return [(*(ring[0] + a * wide / 2 + b * deep / 2), wide * size, deep * size, turn)]
    step = max(0.6, max(wide, deep) / 46)
    rows, cols = max(1, round(deep / step)), max(1, round(wide / step))
    q, p = np.meshgrid((np.arange(rows) + 0.5) * deep / rows, (np.arange(cols) + 0.5) * wide / cols, indexing="ij")
    spots = ring[0] + p[..., None] * a + q[..., None] * b
    free = geo.contains_xy(shape, spots[..., 0], spots[..., 1])
    total, out = free.sum(), []
    for _ in range(4):
        _, r, c, h, w = largest(free.tolist())
        u, v = w * wide / cols, h * deep / rows
        if min(u, v) < 2.4 or out and w * h < 0.06 * total:
            break
        middle = ring[0] + a * (c + w / 2) * wide / cols + b * (r + h / 2) * deep / rows
        out.append((*middle, u, v, turn))
        free[r : r + h, c : c + w] = False
        if free.sum() < 0.09 * total:
            break
    return out


def storeys(key, kind, levels, shape, centre):
    """a few outlines name their floors. the others get the floors of a street in a lebanese town."""
    pick = Random(key)
    x, z = shape.centroid.coords[0]
    away, wide = hypot(x - centre[0], z - centre[1]), min(np.ptp(geo.get_coordinates(shape), axis=0))
    if levels:
        return min(levels, 14)
    if kind in ("church", "monastery", "mosque", "industrial", "warehouse"):
        return 2.6
    if kind in ("garage", "shed", "farm", "cabin", "kiosk"):
        return 1.1
    if kind in ("house", "bungalow", "detached"):
        return pick.choice([1, 2, 2, 3]) if kind != "bungalow" else 1
    if kind in ("school", "commercial", "retail", "hospital", "hotel", "office"):
        return pick.choice([2, 3, 4, 5])
    if shape.area < 70:
        return 1
    guess = pick.choice([1.3, 2.1, 2.9, 3.7, 4.5]) + pick.uniform(-0.7, 0.7)
    if wide > 13 and away < 1500:
        guess += pick.choice([0, 1, 1, 2, 3])
    # nobody builds a tower on a small lot.
    most = next((n for limit, n in ((95, 2), (150, 3), (230, 4), (330, 5)) if shape.area < limit), 8)
    return max(1, min(most, 3 if wide < 12 else 8, round(guess)))


def plan(x, z, w, d, turn):
    c, s = cos(turn), sin(turn)
    return geo.Polygon([(x + a * w / 2 * c - b * d / 2 * s, z + a * w / 2 * s + b * d / 2 * c) for a, b in ((1, 1), (-1, 1), (-1, -1), (1, -1))])


def build(houses, roads, floors, cut, own):
    """the houses as boxes. nothing stands in `cut`, and what touches `own` has a model of its own."""
    streets = [geo.LineString(r[-1]).buffer(r[1] / 2 + 0.95) for r in roads if r[2] >= 0]
    near = geo.STRtree(streets)
    out, gone = [], 0
    for key, kind, levels, shape in houses:
        if own.intersects(shape):
            continue
        # greenhouses are film over hoops, and a roof on posts has no walls.
        if kind in ("greenhouse", "roof", "construction", "ruins"):
            continue
        whole = shape.area
        # the lanes of the map are lines, so some of them touch the houses at their sides.
        touched = [streets[i] for i in near.query(shape, "intersects")]
        if touched:
            shape = shape.difference(geo.union_all(touched))
        if cut.intersects(shape):
            shape = shape.difference(cut)
        shape = max(geo.get_parts(shape), key=geo.area, default=None)
        if shape is None or shape.area < max(16, 0.3 * whole):
            gone += 1
            continue
        high = floors(key, kind, levels, shape) * STOREY + Random(key + 1).uniform(0.3, 1.2)
        for n, (x, z, w, d, turn) in enumerate(boxes(shape)):
            # a rectangle for a crooked outline may reach over the kerb again.
            tight = 1
            while tight > 0.4 and touched and any(plan(x, z, w * tight, d * tight, turn).intersects(s) for s in touched):
                tight -= 0.06
            if tight < 0.4 or min(w, d) * tight < 2.2:
                continue
            w, d = w * tight, d * tight
            # a wing is often a floor lower than the house.
            low = STOREY if n and high > 7 and Random(key + n).random() < 0.45 else 0
            out.append([round(float(v), 1) for v in (x, z, w, d, high - low)] + [round(float(turn), 4)])
    print(len(houses), "outlines,", gone, "of them on a street,", len(out), "boxes")
    out.sort(key=lambda row: (row[0] // 256, row[1] // 256, row[0], row[1]))
    return out


def rows(wall):
    """a wall as boxes for the wheels, like the houses."""
    for a, b in pairwise(zip(wall[::2], wall[1::2])):
        long = dist(a, b)
        yield [round((a[0] + b[0]) / 2, 1), round((a[1] + b[1]) / 2, 1), round(long + 0.3, 1), 0.5, 0.9, round(atan2(b[1] - a[1], b[0] - a[0]), 4)]


def survey_roads(bounds):
    survey = json.loads(gzip.open(ROOT / "world.json.gz").read())
    roads = [[*r[:4], list(zip(r[4][::2], r[4][1::2]))] for r in survey["roads"]]
    return [r for r in roads if any(inside(bounds, *p, -100) for p in r[-1])]


def save(name, posts, out):
    np.rint(posts * 10).astype("<i2").tofile(ROOT / f"{name}.bin")
    out = {"bounds": out.pop("bounds"), "cells": [posts.shape[0] - 1, posts.shape[1] - 1], **out}
    data = json.dumps(out, separators=(",", ":")).encode()
    (ROOT / f"{name}.json.gz").write_bytes(gzip.compress(data, 9, mtime=0))
    print({f: (ROOT / f).stat().st_size for f in (f"{name}.json.gz", f"{name}.bin")}, "bounds", out["bounds"])
