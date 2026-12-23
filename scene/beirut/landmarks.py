"""local architectural details in metres south and east of the survey origin."""

import math
import random
from itertools import pairwise

from shapely import LineString, Point, Polygon, box, prepare, union_all


def custom_ids(data):
    return set()


def arch(b, centre, rng):
    # sweep an open vault through the southern stack. its mouth faces the
    # corniche. keep both portals open, including below the water line.
    along = b.radial(1.09)
    across = b.radial(1.09 - math.pi / 2)
    prev = None
    for i in range(27):
        t = (i - 13) / 13
        profile = []
        for j in range(33):
            s = (j - 16) / 16
            rim = math.sqrt(max(0, 1 - s * s))
            ceiling = 26 * rim**1.15 - 1.6
            top = (51 + 3.4 * s + 1.8 * math.sin(7 * s)) * rim**0.45 - 1.6
            x = s * (12.5 + 12.5 * (1 - t**4))
            # recess the spring line and expose horizontal beds on both faces.
            z = ceiling + (top - ceiling) * (1 - t**6)
            relief = math.sin(z * 1.4) + 0.45 * math.sin(z * 3.8)
            x += relief * s + 0.9 * math.sin(i * 0.54 + j * 0.27)
            y = 29 * t + 2.3 * math.sin(j * 0.36) + relief * t
            p = centre + across * x + along * y + b.up * (z + rng.uniform(-0.6, 0.6))
            profile.append(p)
        if prev:
            for j in range(1, len(profile)):
                b.quad("limestone", prev[j - 1], prev[j], profile[j], profile[j - 1], 6)
        prev = profile
    # buttresses and loose slabs at the waterline break up the arch silhouette.
    for side in (-1, 1):
        for depth in (-15, 0, 14):
            root = centre + across * (side * 19) + along * depth
            loop = [
                across * (7 * math.cos(t)) + along * (13 * math.sin(t))
                for t in (i * math.pi / 8 for i in range(16))
            ]
            stack(b, root, loop, rng.uniform(21, 35), rng)
            for _ in range(5):
                p = (
                    root
                    + across * (side * rng.uniform(6, 12))
                    + along * rng.uniform(-12, 12)
                )
                outcrop(
                    b,
                    p - b.up,
                    rng.uniform(2, 5.8),
                    rng.uniform(2, 5.5),
                    rng,
                    "limestone",
                )


def stack(b, centre, loop, height, rng):
    prev = [centre + p - b.up for p in loop]
    steps = 21 if height > 20 else 7
    for j in range(1, steps + 1):
        t = j / steps
        level = []
        for i, p in enumerate(loop):
            taper = 1 - 0.68 * t**2.7
            ledge = 0.04 * math.sin(3 * i + 6 * t) + rng.uniform(-0.028, 0.028)
            z = height * t + math.sin(i * 1.9 + t * 2) * 0.66 + rng.uniform(-0.36, 0.36)
            level.append(centre + p * (taper + ledge) + b.up * z)
        for i, v in enumerate(level):
            b.quad(
                "stone" if j == 1 else "limestone",
                prev[i - 1],
                prev[i],
                v,
                level[i - 1],
                5,
            )
        prev = level
    for i, v in enumerate(prev):
        b.batches["limestone"].append(
            ((prev[i - 1], v, centre + b.up * height), [(0, 0), (1, 0), (0.5, 1)])
        )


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


def rocks(b, sea, rng):
    for ring in sea.interiors:
        shape = Polygon(ring)
        centre = b.point(shape.centroid.coords[0])
        # continue the sea beneath the arch over the flat island basemap.
        b.surface("lake", shape.buffer(2), 0.025, 3.5)
        if shape.area > 1500:
            arch(b, centre, rng)
            continue
        loop = [b.point(p) - centre for p in list(ring.coords)[:-1]]
        stack(b, centre, loop, 42 if shape.area > 200 else 7, rng)


def shore(b, city, sea, rng):
    # leave the surveyed shoreline and the promenade clear. vary the colour
    # and scale of the exposed limestone between the pavement and the surf.
    area = box(175, -3220, 900, -2400)
    water = area.intersection(sea)
    rock = (
        area.difference(Polygon(sea.exterior))
        .difference(city.asphalt)
        .difference(city.structures)
    )
    beach = rock.difference(city.walk)
    b.surface("limestone", beach, -0.015, 38)
    b.surface("stone", beach.intersection(water.buffer(5)), 0.005, 4)
    prepare(beach)
    for _ in range(1650):
        p = Point(rng.uniform(175, 900), rng.uniform(-3150, -2450))
        if not beach.contains(p):
            continue
        shrub = rng.random() < 0.47
        radius = rng.uniform(0.45, 1.2) if shrub else rng.uniform(0.6, 3.4)
        if shrub:
            patch = p.buffer(radius * 2.1, quad_segs=2).intersection(beach)
            b.surface("grass", patch, 0.012, 4)
        for i in range(rng.randint(2, 5)):
            pos = b.point(p.coords[0]) + b.radial(i * 2.4) * i * radius * 0.78
            if not beach.contains(Point(pos[:2])):
                continue
            h = rng.uniform(0.25, 0.96)
            material = (
                rng.choice(("frond", "hedge"))
                if shrub
                else rng.choice(("limestone", "stone", "concrete"))
            )
            outcrop(b, pos, radius * rng.uniform(0.45, 1), h, rng, material)
            if shrub:
                for j in range(6):
                    a = b.radial(j * 2.4)
                    across = b.radial(j * 2.4 + math.pi / 2) * 0.11
                    tip = pos + a * radius * 0.8 + b.up * (h + 0.19)
                    b.quad(
                        "frond", pos - across, pos + across, tip + across * 0.1, tip, 2
                    )
    # broken runs of pale surf on the water side only.
    for line in city.parts(area.intersection(sea.boundary), LineString):
        for d in range(0, int(line.length), 4):
            p = line.interpolate(d)
            if rng.random() < 0.35:
                continue
            foam = p.buffer(rng.uniform(0.8, 2.3), quad_segs=3).intersection(water)
            b.surface("ivory", foam, -0.78, 3)


def build(b, city):
    rng = random.Random(961)
    detail = random.Random(1952)
    sea = union_all([Polygon(p) for p in city.data["water"]])
    rocks(b, sea, detail)
    shore(b, city, sea, detail)
    for name, width, _, line in city.roads:
        if name not in (
            "Général de Gaulle Avenue",
            "Paris Avenue",
            "Avenue de Paris",
            "Corniche",
        ):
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
