# /// script
# requires-python = ">=3.12"
# dependencies = ["osmium==4.2.0", "numpy==2.5.5", "scipy==1.18.1", "shapely==2.2.0", "rasterio==1.5.2"]
# ///
"""survey zahlé for its own district: every house, the berdawni river and ground that a car can feel."""

import argparse
import gzip
import json
from itertools import pairwise
from math import atan2, ceil, cos, dist, hypot, pi, sin
from pathlib import Path
from random import Random

import numpy as np
import osmium
import rasterio
import shapely as geo
from scipy.ndimage import gaussian_filter, gaussian_filter1d, grey_opening, map_coordinates
from scipy.spatial import KDTree
from shapely.ops import linemerge, substring

ROOT = Path(__file__).resolve().parent
LAT, LON, SOUTH, EAST = 33.8938, 35.5018, 111100, 92350
# the coarse grid of lebanon has a post every 180 m. the district begins and ends on its posts.
COARSE, NORTH, WEST = 180, -184320, 138240
# a sixteenth of it is the distance between the posts of the finest tile that the game draws.
POST = 11.25
CENTRE = (5227.3, -36961.2)
half = 26 * COARSE
corner = [round((c - o) / COARSE) * COARSE + o for c, o in zip(CENTRE, (NORTH, WEST))]
BOUNDS = [corner[0] - half, corner[1] - half, corner[0] + half, corner[1] + half]
# the tower of our lady of zahlé on tel chiha, two metres further from the street than on the map.
SHRINE = (5857.5, -36968.5)
# names for the map, and where a car starts there: a place on a street and its heading.
PLACES = {"Berdawni": (5441, -37226), "Our Lady of Zahlé": SHRINE}
STARTS = {"Berdawni": (5422.2, -37145.7, 0.262), "Our Lady of Zahlé": (5905, -37027.6, -2.374)}
STOREY = 3.2
# the river runs between walls through the town, and nobody has measured its width.
WIDTH = 7.5


def position(node):
    return (LAT - node.lat) * SOUTH, (LON - node.lon) * EAST


def fade(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def inside(x, z, margin=0):
    n, e, s, w = BOUNDS
    return n + margin <= x <= s - margin and e + margin <= z <= w - margin


def read(path):
    houses, rivers, trees = [], [], []
    source = osmium.FileProcessor(path, osmium.osm.NODE | osmium.osm.WAY).with_locations("flex_mem")
    for obj in source.with_filter(osmium.filter.KeyFilter("building", "waterway", "natural")):
        tags = obj.tags
        if obj.is_node():
            at = position(obj.location)
            if tags.get("natural") == "tree" and inside(*at):
                trees.append(at)
            continue
        points = [position(n) for n in obj.nodes if n.location.valid()]
        if len(points) != len(obj.nodes) or len(points) < 2:
            continue
        if tags.get("waterway") == "river" and any(inside(*p) for p in points):
            if tags.get("name:en") == "Berdawni River" or "البردوني" in tags.get("name", ""):
                rivers.append((geo.LineString(points), "tunnel" in tags))
        elif "building" in tags and points[0] == points[-1] and len(points) > 3 and inside(*points[0], 40):
            shape = geo.Polygon(points)
            if shape.is_valid and 18 < shape.area < 40000:
                levels = tags.get("building:levels", "")
                houses.append((obj.id, tags["building"], int(levels) if levels.isdigit() else 0, shape))
    return houses, rivers, trees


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


def relief(path):
    """copernicus sees roofs and crowns. a small opening takes them away, and a blur the noise of the radar."""
    with rasterio.open(path) as src:
        dem, t = src.read(1).astype(float), src.transform
    n, e, s, w = BOUNDS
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


def valley(bare, course):
    """the radar sees the river as a row of humps, but water only falls. bend the ground around it to such a fall."""
    river = np.array(list(along(course.coords, 7)))
    seen = bare(*river.T)
    # the falling line that is closest to what the radar saw: neighbours that rise share their mean.
    steps = []
    for h in seen:
        steps.append([h, 1])
        while len(steps) > 1 and steps[-2][0] < steps[-1][0]:
            (a, m), (b, n) = steps[-2:]
            steps[-2:] = [[(a * m + b * n) / (m + n), m + n]]
    change = gaussian_filter1d(np.concatenate([np.full(n, h) for h, n in steps]), 5, mode="nearest") - seen
    tree = KDTree(river)

    def height(x, z):
        x, z = np.broadcast_arrays(x, z)
        far, near = tree.query(np.stack([x, z], -1), distance_upper_bound=90)
        there = np.isfinite(far)
        return bare(x, z) + np.where(there, change[np.where(there, near, 0)] * (1 - fade((np.where(there, far, 90) - 12) / 78)), 0)

    return height


def ground(bare, roads, course):
    """posts every 11.25 m. they are level across each street, and meet the coarse grid at the edge."""
    n, e, s, w = BOUNDS
    x, z = np.arange(n, s + 1, POST), np.arange(w, e - 1, -POST)
    high = bare(x[:, None], z)
    posts = np.stack(np.meshgrid(x, z, indexing="ij"), -1).reshape(-1, 2)
    # the two banks of the river lie on one level too.
    points = np.array([p for line in [course.coords, *(r[-1] for r in roads)] for p in along(line, 7)])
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


def storeys(key, kind, levels, shape):
    """a few outlines name their floors. the others get the floors of a street in zahlé."""
    pick = Random(key)
    x, z = shape.centroid.coords[0]
    away, wide = hypot(x - CENTRE[0], z - CENTRE[1]), min(np.ptp(geo.get_coordinates(shape), axis=0))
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


def build(houses, roads, cut):
    streets = [geo.LineString(r[-1]).buffer(r[1] / 2 + 0.95) for r in roads if r[2] >= 0]
    near = geo.STRtree(streets)
    out, gone, tower = [], 0, geo.Point(SHRINE).buffer(20)
    for key, kind, levels, shape in houses:
        # the shrine has a model of its own.
        if tower.intersects(shape):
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
        high = storeys(key, kind, levels, shape) * STOREY + Random(key + 1).uniform(0.3, 1.2)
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


# ---- the river


def heading(line, s, reach=5):
    a, b = line.interpolate(max(0, s - reach)), line.interpolate(s + reach)
    return atan2(b.y - a.y, b.x - a.x)


def river(rivers, houses, roads):
    """the course of the berdawni from the gorge to the fields, and where the sky sees it."""
    course = max(geo.get_parts(linemerge([line for line, _ in rivers])), key=geo.length)
    if course.coords[0][0] > course.coords[-1][0]:
        course = course.reverse()
    n, e, s, w = BOUNDS
    course = max(geo.get_parts(course.intersection(geo.box(n + 900, e + 900, s - 900, w - 900))), key=geo.length)
    surface = [(geo.LineString(r[-1]), r[1]) for r in roads if r[2] >= 0]
    # its line on the map is drawn by hand. what stands at its side pushes it over, softly along some metres.
    marks = []
    for *_, shape in houses:
        if shape.distance(course) < WIDTH / 2 + 1.3:
            middle = shape.centroid.coords[0]
            marks += [(x, z, *middle, WIDTH / 2 + 1.3, 9) for x, z in shape.exterior.coords[:-1]]
    for line, wide in surface:
        clear = WIDTH / 2 + wide / 2 + 1.6
        if line.distance(course) > clear:
            continue
        for x, z in along(line.coords, 4):
            p = geo.Point(x, z)
            turn = heading(line, line.project(p)) - heading(course, course.project(p))
            if abs(sin(turn)) < 0.5 and p.distance(course) < clear:
                marks.append((x, z, x, z, clear, 7))
    offsets = []
    for x, z, u, v, clear, most in marks:
        s = course.project(geo.Point(x, z))
        p, angle = course.interpolate(s), heading(course, s)
        side = lambda a, b: (b - p.y) * cos(angle) - (a - p.x) * sin(angle)
        sign = 1 if side(u, v) > 0 else -1
        push = clear - side(x, z) * sign
        if push > 0:
            offsets.append((s, -sign * min(push, most)))
    offsets = np.array(offsets)
    path = []
    for s in [*np.arange(0, course.length, 3), course.length]:
        p, angle = course.interpolate(s), heading(course, s)
        pulls = offsets[:, 1] * np.exp(-(((s - offsets[:, 0]) / 18) ** 2))
        # houses on both banks share the way that is left.
        shift = pulls.max(initial=0) + pulls.min(initial=0)
        path.append((p.x - sin(angle) * shift, p.y + cos(angle) * shift))
    course = geo.LineString(path).simplify(0.2)
    crossings, roofed = 0, [line.buffer(6, cap_style="flat") for line, covered in rivers if covered]
    for line, wide in surface:
        over = line.buffer(wide / 2 + WIDTH / 2, cap_style="flat")
        for part in geo.get_parts(over.intersection(course)):
            if part.geom_type == "LineString" and part.length > 2.2 * (wide + WIDTH):
                # it flows below the street for a while.
                roofed.append(part.buffer(1, cap_style="square"))
        crossings += line.crosses(course)
    free = course.difference(geo.union_all(roofed))
    spans = []
    for part in geo.get_parts(free):
        a, b = sorted(course.project(geo.Point(q)) for q in (part.coords[0], part.coords[-1]))
        if b - a > 24:
            spans.append([round(a, 1), round(b, 1)])
    spans.sort()
    cut = geo.union_all([substring(course, a, b).buffer(WIDTH / 2 + 0.9, cap_style="flat") for a, b in spans])
    taken = [shape for *_, shape in houses if shape.intersects(cut)]
    print(round(course.length), "m of river,", round(sum(b - a for a, b in spans)), "m of it open in", len(spans), "spans,", end=" ")
    print(crossings, "crossings,", len(taken), "houses reach into it by", round(sum(t.intersection(cut).area for t in taken)), "m2")
    return course, spans, cut


def lines(shape, least=1.2):
    return [part for part in geo.get_parts(shape) if part.geom_type == "LineString" and part.length > least]


def fences(course, spans, roads):
    """the low walls that keep a car out of the river, and the decks that carry it over."""
    surface = [(geo.LineString(r[-1]), r[1]) for r in roads if r[2] >= 0]
    surface = [(line, wide) for line, wide in surface if line.distance(course) < 30]
    # the middle of a wall, seen from the middle of the river, and the edge of a deck, seen from its street.
    beside, edge = WIDTH / 2 + 0.24, 1
    free = geo.union_all([line.buffer(wide / 2 + edge - 0.15, cap_style="flat", join_style="mitre") for line, wide in surface])
    corridor = geo.union_all([substring(course, a, b).buffer(beside, cap_style="flat") for a, b in spans])
    walls, decks = [], []
    for a, b in spans:
        reach = substring(course, a, b)
        walls += [reach.offset_curve(side * beside, join_style="mitre") for side in (1, -1)]
        for s, inner in ((a, 0.2), (b, -0.2)):
            p, angle = course.interpolate(s + inner), heading(course, s + inner)
            out = [(p.x - sin(angle) * k, p.y + cos(angle) * k) for k in (-beside, beside)]
            walls.append(geo.LineString(out))
    for line, wide in surface:
        walls += [part for side in (1, -1) for part in lines(line.offset_curve(side * (wide / 2 + edge)).intersection(corridor))]
        # a round end closes the gap where the next piece of the street turns.
        decks.append(line.buffer(wide / 2 + edge + 0.2))
    walls = [part for wall in walls for part in lines(wall.difference(free))]
    over = geo.union_all(decks).intersection(corridor.buffer(0.5))
    over = [geo.Polygon(part.exterior).simplify(0.05) for part in geo.get_parts(over) if part.area > 2]
    flat = lambda points: [round(float(v), 2) for p in points for v in p]
    print(len(walls), "walls of", round(sum(w.length for w in walls)), "m and", len(over), "decks")
    return [flat(w.simplify(0.06).coords) for w in walls], [flat(o.exterior.coords[:-1]) for o in over]


def rows(wall):
    """a wall as boxes for the wheels, like the houses."""
    for a, b in pairwise(zip(wall[::2], wall[1::2])):
        long = dist(a, b)
        yield [round((a[0] + b[0]) / 2, 1), round((a[1] + b[1]) / 2, 1), round(long + 0.3, 1), 0.5, 0.9, round(atan2(b[1] - a[1], b[0] - a[0]), 4)]


def grove(course, spans, houses, roads, mapped):
    """planes and poplars along the water, and pines around the shrine, where there is room for a crown."""
    taken = [shape for *_, shape in houses] + [geo.LineString(r[-1]).buffer(r[1] / 2 + 1.2) for r in roads if r[2] >= 0]
    near, river, out = geo.STRtree(taken), course.buffer(WIDTH / 2 + 1), []

    def stand(x, z, kind, high, room):
        spot = geo.Point(x, z).buffer(room)
        if not len(near.query(spot, "intersects")) and (kind == "umbrellaPine" or not river.intersects(spot)):
            out.append([round(float(x), 1), round(float(z), 1), kind, round(high, 1)])

    for x, z in mapped:
        out.append([round(x, 1), round(z, 1), None, 0])
    for a, b in spans:
        for side in (-1, 1):
            random, s = Random(round(a) * 2 + side), a + 4
            while s < b - 4:
                p, angle = course.interpolate(s), heading(course, s)
                away = side * (WIDTH / 2 + random.uniform(2.2, 5.5))
                # a row of one kind is some hundred metres long.
                plane = Random(round(s // 140) * 2 + side).random() < 0.6
                kind, high = ("londonPlane", random.uniform(8, 14)) if plane else ("poplar", random.uniform(11, 19))
                stand(p.x - sin(angle) * away, p.y + cos(angle) * away, kind, high, 1.4)
                s += random.uniform(7, 15) if plane else random.uniform(4, 9)
    random = Random(7)
    for _ in range(420):
        turn, away = random.uniform(-3.15, 3.15), random.uniform(24, 105)
        stand(SHRINE[0] + cos(turn) * away, SHRINE[1] + sin(turn) * away, "umbrellaPine", random.uniform(6, 11), 2.2)
    print(len(out), "trees")
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pbf", type=Path)
    parser.add_argument("dem", type=Path, help="copernicus glo-30, the tile N33 E035")
    args = parser.parse_args()
    survey = json.loads(gzip.open(ROOT / "world.json.gz").read())
    roads = [[*r[:4], list(zip(r[4][::2], r[4][1::2]))] for r in survey["roads"]]
    roads = [r for r in roads if any(inside(*p, -100) for p in r[-1])]
    houses, rivers, trees = read(args.pbf)
    course, spans, cut = river(rivers, houses, roads)
    posts = ground(valley(relief(args.dem), course), roads, course)
    np.rint(posts * 10).astype("<i2").tofile(ROOT / "zahle.bin")
    boxes = build(houses, roads, cut)
    walls, decks = fences(course, spans, roads)
    out = {
        "bounds": BOUNDS,
        "cells": [posts.shape[0] - 1, posts.shape[1] - 1],
        "places": [[name, *at] for name, at in PLACES.items()],
        "driveStarts": STARTS,
        "buildings": boxes,
        "walls": [row for wall in walls for row in rows(wall)] + [[*SHRINE, 37, 15.2, 50, round(k * pi / 4, 4)] for k in range(4)],
        "shrine": SHRINE,
        "river": {
            "width": WIDTH,
            "course": [[round(x, 2), round(z, 2)] for x, z in course.coords],
            "open": spans,
            "walls": walls,
            "decks": decks,
        },
        "trees": grove(course, spans, houses, roads, trees),
    }
    data = json.dumps(out, separators=(",", ":")).encode()
    (ROOT / "zahle.json.gz").write_bytes(gzip.compress(data, 9, mtime=0))
    print({f: (ROOT / f).stat().st_size for f in ("zahle.json.gz", "zahle.bin")}, "bounds", BOUNDS)


if __name__ == "__main__":
    main()
