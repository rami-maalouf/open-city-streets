# /// script
# requires-python = ">=3.12"
# dependencies = ["osmium==4.2.0", "numpy==2.5.5", "scipy==1.18.1", "shapely==2.2.0", "rasterio==1.5.2"]
# ///
"""survey zahlé for its own district: every house, the berdawni river and ground that a car can feel."""

import argparse
from math import atan2, cos, pi, sin
from pathlib import Path
from random import Random

import numpy as np
import osmium
import shapely as geo
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import KDTree
from shapely.ops import linemerge, substring

import town
from town import COARSE, along, fade, position, rows

CENTRE = (5227.3, -36961.2)
half = 26 * COARSE
corner = town.snap(*CENTRE)
BOUNDS = [corner[0] - half, corner[1] - half, corner[0] + half, corner[1] + half]
# the tower of our lady of zahlé on tel chiha, two metres further from the street than on the map.
SHRINE = (5857.5, -36968.5)
# names for the map, and where a car starts there: a place on a street and its heading.
PLACES = {"Berdawni": (5441, -37226), "Our Lady of Zahlé": SHRINE}
STARTS = {"Berdawni": (5422.2, -37145.7, 0.262), "Our Lady of Zahlé": (5905, -37027.6, -2.374)}
# the river runs between walls through the town, and nobody has measured its width.
WIDTH = 7.5


def inside(x, z, margin=0):
    return town.inside(BOUNDS, x, z, margin)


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
    roads = town.survey_roads(BOUNDS)
    houses, rivers, trees = read(args.pbf)
    course, spans, cut = river(rivers, houses, roads)
    posts = town.ground(valley(town.relief(args.dem, BOUNDS), course), roads, BOUNDS, [course.coords])
    boxes = town.build(houses, roads, lambda *house: town.storeys(*house, CENTRE), cut, geo.Point(SHRINE).buffer(20))
    walls, decks = fences(course, spans, roads)
    out = {
        "bounds": BOUNDS,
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
    town.save("zahle", posts, out)


if __name__ == "__main__":
    main()
