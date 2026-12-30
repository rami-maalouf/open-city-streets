"""the open parking lots of a city: asphalt with a kerb around it, white bays along each way, and the cars in them.

the lots and most of the ways between the cars come from the map. a lot without a way gets some of its own.
"""

import json
import math
import random

import numpy as np
import shapely
import street_set
from shapely import LineString, MultiLineString, Point, Polygon, STRtree, union_all

# a bay in metres, half of the way that leads to it, and the two rows with the way between them.
WIDE, DEEP, WAY = 2.65, 5.2, 3.05
MODULE = 2 * (DEEP + WAY)
# how far from a street a driver still sees that cars stand there.
SEEN = 85


def lines(shape):
    return [line for line in shapely.get_parts(shape) if isinstance(line, LineString)]


def ground(city):
    """the lots without everything that is in their way, and the ways on them."""
    path = city.tables / "street.json"
    known = json.loads(path.read_text()) if path.exists() else {}
    lots, aisles = (city.data.get(key) or known.get(key, []) for key in ("lots", "aisles"))
    taken = union_all([city.structures, city.asphalt.buffer(4.85, quad_segs=3), city.lake, city.parks, *(Polygon(p).buffer(0) for p in city.data.get("plazas", []))])
    free = union_all([Polygon(p).buffer(0) for p in lots]).intersection(city.area).difference(taken)
    # what is narrower than a car is no part of a lot.
    free = free.buffer(-1.3, join_style="mitre").buffer(1.3, join_style="mitre").simplify(0.1)
    return [lot for lot in shapely.get_parts(free) if isinstance(lot, Polygon) and lot.area > 130], MultiLineString([p for p in aisles if len(p) > 1])


def own_ways(lot):
    """ways for a lot of which the map knows none: side by side along its longer side."""
    a, b, c = [np.array(p) for p in lot.minimum_rotated_rectangle.exterior.coords[:3]]
    if np.hypot(*(b - a)) < np.hypot(*(c - b)):
        a, b, c = b, c, b + b - a
    across = c - b
    deep = np.hypot(*across)
    across = across / deep
    count = int(deep // MODULE)
    first = (deep - count * MODULE) / 2 + MODULE / 2 if count else DEEP + WAY
    return [LineString([a + across * s, b + across * s]) for s in (first + MODULE * k for k in range(max(1, count)))]


def bays(lot, ways, walks):
    """the middle of each bay of a lot, and the way from the lane into it."""
    room, lanes = lot.buffer(-0.3), union_all([way.buffer(WAY - 0.15, cap_style="flat") for way in ways])
    shapely.prepare(room)
    found, shapes = [], []
    for way in ways:
        for a, b in zip(way.coords, way.coords[1:]):
            a, long = np.array(a), math.dist(a, b)
            u = (np.array(b) - a) / max(long, 1e-6)
            for v in (np.array([-u[1], u[0]]), np.array([u[1], -u[0]])):
                for k in range(int(long / WIDE)):
                    near = a + u * ((k + 0.5) * WIDE + (long % WIDE) / 2) + v * WAY
                    side = u * (WIDE / 2 - 0.02)
                    bay = Polygon([near - side, near + side, near + side + v * DEEP, near - side + v * DEEP])
                    if not room.contains(bay) or bay.intersects(lanes) or bay.intersects(walks):
                        continue
                    if any(bay.intersects(other) for other in shapes):
                        continue
                    shapes.append(bay)
                    found.append((near + v * DEEP / 2, v))
    return found


def line(b, start, end, half=0.17):
    """one line beside a bay, in a strip that knows how far its middle is. see roadPaint in deck/street-finish.js."""
    u = (end - start) / math.dist(start, end) * half
    side = np.array([u[1], -u[0]])
    b.quad("white", *(b.point(p, 0.02) for p in (start - side, start + side, end + side, end - side)), uv=[(0, 8 - half), (0, 8 + half), (1, 8 + half), (1, 8 - half)])


def lay(b, city, trees, run_offs):
    """draw all lots. the cars in them come after those of the streets, so that a saved drive finds each car again."""
    lots, aisles = ground(city)
    city.lots = union_all(lots)
    streets = STRtree([line for *_, line in city.roads])
    walks = union_all([*(LineString(p).buffer(0.9) for p in city.data.get("paths", []) if len(p) > 1), *(line.buffer(0.4) for *_, line in city.barriers)])
    things = STRtree([Point(x, -z) for x, z, *_ in [*trees, *city.obstacles, *((p["x"], p["z"]) for p in city.props)]])
    # the cars along the streets came first.
    cars = STRtree([Point(x - math.sin(a) * d, y + math.cos(a) * d) for (x, y), a in city.cars for d in (-1.3, 0, 1.3)])
    rng, before, count = random.Random(2077), len(city.cars), 0
    for lot in lots:
        b.surface("asphalt", lot, 0.006, 5)
        floor = lot.buffer(-0.16, join_style="mitre")
        b.surface("concrete", lot.difference(floor), 0.13, 3)
        b.edges("concrete", floor, 0, 0.13)
        shapely.prepare(lot)
        ways = [line for line in lines(aisles.intersection(lot)) if line.length > 9] or [line for way in own_ways(lot) for line in lines(way.intersection(lot))]
        full, painted = rng.uniform(0.3, 0.75), set()
        for middle, into in bays(lot, ways, walks.intersection(lot.envelope)):
            room = LineString([middle - into * 1.6, middle + into * 1.6])
            if things.query(room, predicate="dwithin", distance=1.4).size or cars.query(room, predicate="dwithin", distance=2.15).size:
                continue
            count += 1
            side = np.array([into[1], -into[0]]) * WIDE / 2
            for edge in (middle - side, middle + side):
                key = tuple(np.round(edge / 0.4).astype(int))
                if key not in painted:
                    painted.add(key)
                    line(b, edge - into * DEEP / 2, edge + into * DEEP / 2)
            if rng.random() > full or not streets.query(Point(middle), predicate="dwithin", distance=SEEN).size or street_set.runs_wide(run_offs, tuple(middle), 2.6):
                continue
            # most drive in forwards, and nobody stands quite straight.
            nose = into if rng.random() < 0.7 else -into
            spot = middle + into * rng.uniform(-0.25, 0.2) + side * rng.uniform(-0.1, 0.1)
            city.cars.append((tuple(spot), math.atan2(-nose[0], nose[1]) + rng.uniform(-0.025, 0.025)))
    print(len(lots), "parking lots with", count, "bays and", len(city.cars) - before, "cars")
    return city.cars[before:]
