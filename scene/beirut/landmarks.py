"""local architectural details in metres south and east of the survey origin."""

import math
import random
from itertools import pairwise

import numpy as np
from shapely import LineString, Point, Polygon, box, prepare, union_all

from . import raouche

CORNICHE = ("Général de Gaulle Avenue", "Paris Avenue", "Avenue de Paris", "Corniche")


def custom_ids(data):
    return set()


def outcrop(b, base, radius, height, rng, material):
    # irregular ledges on the wave-cut platform and small salt-tolerant shrubs.
    ring = [
        b.radial(i * math.tau / 6) * rng.uniform(0.7, 1.1) * radius for i in range(6)
    ]
    prev = [base + p - b.up * 0.12 for p in ring]
    for z, scale in [(0.6, 0.9), (1, 0.58)]:
        upper = [
            base + p * scale + b.up * height * (z + rng.uniform(-0.12, 0.12))
            for p in ring
        ]
        for i, v in enumerate(upper):
            b.quad(material, prev[i - 1], prev[i], v, upper[i - 1], 2)
        prev = upper
    b.quad(material, *prev[:4], 2)
    b.quad(material, *prev[3:], prev[0], 2)


def shore(b, city, sea, rng):
    # the shelf between the railing and the surf: plates of limestone that the sea has broken
    # up, wet at the edge, and a little green where the wind leaves some soil. the surveyed
    # shoreline and the promenade stay clear.
    area = box(175, -3220, 900, -2400)
    water = area.intersection(sea)
    land = area.difference(
        union_all([Polygon(sea.exterior), city.asphalt, city.structures, city.walk])
    )
    shelf = union_all([part for part in city.parts(land) if part.dwithin(water, 1)])
    b.surface("limestone", shelf, -0.015, 38)
    b.surface("stone", shelf.intersection(water.buffer(5)), 0.005, 4)
    prepare(shelf)
    west, south, east, north = shelf.bounds
    for _ in range(1500):
        p = Point(rng.uniform(west, east), rng.uniform(south, north))
        if not shelf.contains(p):
            continue
        # most plates lie at the water, most shrubs under the railing.
        if rng.random() < p.distance(water) / 150:
            radius = rng.uniform(0.4, 1.1)
            for i in range(rng.randint(1, 3)):
                pos = b.point(p.coords[0]) + b.radial(i * 2.4) * i * radius
                outcrop(b, pos, radius, rng.uniform(0.3, 0.9), rng, "hedge")
            continue
        size, top, turn = rng.uniform(2, 8), 0, rng.uniform(0, math.tau)
        for _ in range(rng.randint(1, 3)):
            ring = [
                (p.x + r * math.cos(t), p.y + r * math.sin(t))
                for t in (turn + i * math.tau / 9 for i in range(9))
                for r in [size * rng.uniform(0.62, 1.1)]
            ]
            low, top = top, top + rng.uniform(0.16, 0.46)
            for plate in city.parts(Polygon(ring).buffer(0).intersection(shelf)):
                b.surface("limestone", plate, top, 7)
                b.edges("stone", plate, low - 0.03, top, 3)
            size *= rng.uniform(0.5, 0.8)
    # broken runs of pale surf on the water side only.
    for line in city.parts(area.intersection(sea.boundary), LineString):
        for d in range(0, int(line.length), 4):
            p = line.interpolate(d)
            if rng.random() < 0.35:
                continue
            foam = p.buffer(rng.uniform(0.8, 2.3), quad_segs=3).intersection(water)
            b.surface("ivory", foam, -0.78, 3)


def seaside(city, sea):
    # the outer edge of the pavement where nothing stands between it and the water.
    shore = sea.boundary
    walks = union_all(
        [
            line.buffer(width / 2 + 5.4)
            for name, width, _, line in city.roads
            if name in CORNICHE
        ]
    )
    for line in city.parts(city.walk.boundary.intersection(walks), LineString):
        run = []
        for d in np.arange(0, line.length, 1.5):
            p = line.interpolate(d)
            view = LineString([p, shore.interpolate(shore.project(p))])
            if (
                view.length > 70
                or view.intersects(city.asphalt)
                or view.intersects(city.structures)
            ):
                yield run
                run = []
            else:
                run.append((p.x, p.y))
        yield run


def railing(b, city, sea):
    # blocks of pale stone with three white tubes between them.
    for run in seaside(city, sea):
        if len(run) < 12:
            continue
        line = LineString(run).simplify(0.12)
        bays = round(line.length / 8.6)
        for i in range(bays + 1):
            p, angle = city.pose(line, line.length * i / bays)
            b.box("limestone", b.point(p, 0.56), 0.46, 0.86, 1.12, angle, 2)
            b.box("stone", b.point(p, 1.15), 0.54, 0.94, 0.07, angle, 2)
        posts = 4 * bays
        steps = [
            line.interpolate(i / posts, normalized=True).coords[0]
            for i in range(posts + 1)
        ]
        for a, c in pairwise(steps):
            for high, thick in ((1.02, 0.035), (0.68, 0.022), (0.36, 0.022)):
                b.tube("white", b.point(a, high), b.point(c, high), thick, 4)
        for i, p in enumerate(steps):
            if i % 4:
                b.tube("white", b.point(p), b.point(p, 1.0), 0.026, 4)
        # a car meets it as one long rail.
        for d in np.arange(0, line.length, 0.9):
            city.add_obstacle(line.interpolate(d).coords[0], 0.4)


def build(b, city):
    rng = random.Random(961)
    detail = random.Random(1952)
    sea = union_all([Polygon(p) for p in city.data["water"]])
    raouche.build(b, sea)
    shore(b, city, sea, detail)
    railing(b, city, sea)
    for name, width, _, line in city.roads:
        if name not in CORNICHE:
            continue
        for s in range(9, int(line.length) - 5, 18):
            p, _ = city.pose(line, s, width / 2 + 2.6)
            if not city.clear(p, 1) or city.near_crossing(Point(p), 9):
                continue
            city.tree(p, "fanPalm", rng.uniform(9, 14.5))
            city.add_obstacle(p, 0.27)
    # stone balconies, canvas shades and recessed storefronts along the coastal road.
    coast = union_all([line for name, _, _, line in city.roads if "Gaulle" in name])
    for shape, height, key in city.buildings:
        if not shape.dwithin(coast, 48) or height < 8:
            continue
        for a, c in pairwise(shape.exterior.coords):
            edge = LineString([a, c])
            if edge.length < 9 or not edge.dwithin(coast, 35):
                continue
            mid = edge.interpolate(0.5, normalized=True)
            angle = math.atan2(c[1] - a[1], c[0] - a[0])
            out = b.radial(angle + (-1 if shape.exterior.is_ccw else 1) * math.pi / 2)
            pivot = b.point(mid.coords[0])
            if not Point((pivot + out)[:2]).distance(coast) < mid.distance(coast):
                continue
            if city.structures.contains(Point((pivot + out * 1.46)[:2])):
                continue
            span = min(25, edge.length - 1)
            for z in range(5, int(height), 4):
                b.box("ivory", pivot + out * 0.52 + b.up * z, span, 1.3, 0.24, angle)
                b.box(
                    "balustrade",
                    pivot + out * 1.1 + b.up * (z + 0.55),
                    span,
                    0.06,
                    0.93,
                    angle,
                )
            b.box(
                "awning" if key % 2 else "red",
                pivot + out * 0.7 + b.up * 3.52,
                span,
                1.5,
                0.19,
                angle,
            )
            n = (
                b.radial(angle)
                * min(3.8, span / 2)
                * (1 if shape.exterior.is_ccw else -1)
            )
            q = pivot + out * 1.46
            b.wall("shop" + str(key % 4), q - n, q + n, 2.48, 3.55, fit=True)
