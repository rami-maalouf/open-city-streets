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


def shore(b, city, sea, rng):
    # dalieh, the land between the promenade and the surf: a meadow, and pale limestone that
    # comes through it near the water. the surveyed shoreline and the promenade stay clear.
    area = box(175, -3220, 900, -2400)
    water = area.intersection(sea)
    land = area.difference(
        union_all([Polygon(sea.exterior), city.asphalt, city.structures, city.walk])
    )
    shelf = union_all([part for part in city.parts(land) if part.dwithin(water, 1)])
    # the sea has washed the soil away, here a few steps far and there a whole field.
    washed = union_all(
        [
            line.interpolate(d).buffer(rng.uniform(7, 36), quad_segs=5)
            for line in city.parts(area.intersection(sea.boundary), LineString)
            for d in range(0, int(line.length), 8)
        ]
    )
    bare = shelf.intersection(washed)
    # high enough over the ground of the city for the view from a plane.
    b.surface("grass", shelf.difference(washed), 0.06, 5)
    b.surface("limestone", bare, 0.06, 9)
    b.surface("stone", bare.intersection(water.buffer(4)), 0.09, 4)
    prepare(bare)
    west, south, east, north = bare.bounds
    for _ in range(1500):
        p = Point(rng.uniform(west, east), rng.uniform(south, north))
        if not bare.contains(p):
            continue
        # plates that the waves have broken up, one on the other.
        size, top, turn = rng.uniform(2, 8), 0.06, rng.uniform(0, math.tau)
        for _ in range(rng.randint(1, 3)):
            ring = [
                (p.x + r * math.cos(t), p.y + r * math.sin(t))
                for t in (turn + i * math.tau / 9 for i in range(9))
                for r in [size * rng.uniform(0.62, 1.1)]
            ]
            low, top = top, top + rng.uniform(0.16, 0.46)
            for plate in city.parts(Polygon(ring).buffer(0).intersection(bare)):
                b.surface("limestone", plate, top, 7)
                b.edges("limestone", plate, low - 0.03, top, 3)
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
    # the outer edge of the pavement, wherever a walker looks out over the water.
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
                view.length > 330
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
