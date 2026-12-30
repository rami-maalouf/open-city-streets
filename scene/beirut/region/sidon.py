# /// script
# requires-python = ">=3.12"
# dependencies = ["osmium==4.2.0", "numpy==2.5.5", "scipy==1.18.1", "shapely==2.2.0", "rasterio==1.5.2"]
# ///
"""survey sidon for its own district: every house, the old city wall by wall, the sea castle and the true coast."""

import argparse
import gzip
from itertools import pairwise
from math import atan2, cos, dist, pi, sin
from pathlib import Path
from random import Random

import numpy as np
import osmium
import shapely as geo
from scipy.ndimage import gaussian_filter, map_coordinates
from shapely.ops import linemerge, polygonize

import town
from town import POST, ROOT, STOREY, along, fade, position

BOUNDS = [*town.snap(32400, 6840), *town.snap(41760, 14220)]
CENTRE = (36750, 11850)
# the old city lies inside this line. its houses are drawn by their outlines, and no car gets in.
OLD = geo.Polygon([(36440, 12005), (36560, 12005), (36720, 12021), (36790, 12030), (36960, 12062), (37000, 12090), (37000, 12190), (36970, 12235), (36945, 12285), (36965, 12380), (36840, 12392), (36745, 12420), (36690, 12340), (36655, 12270), (36640, 12220), (36490, 12190), (36480, 12130), (36440, 12060)])
PLACES = {"Sidon Sea Castle": (36296, 12082), "Old Sidon": (36740, 12130), "Our Lady of Mantara": (40623, 11250), "Temple of Eshmun": (34262, 9546), "Kassir Sweets": (37325.8, 11713.8)}
STARTS = {"Sidon Sea Castle": (36410, 11985), "Old Sidon": (36640, 12300), "Our Lady of Mantara": (40650, 11270), "Temple of Eshmun": (34170, 9560), "Kassir Sweets": (37329, 11768)}
# where these streets lead the eye.
FACES = {"Sidon Sea Castle": (36470, 12120), "Old Sidon": (36560, 12230), "Our Lady of Mantara": (40623, 11250), "Temple of Eshmun": (34262, 9546), "Kassir Sweets": (37325.8, 11713.8)}
# the coast is a picture of distances to the shore: its cells, and how far it knows them, in metres.
CELL, KNOWN = 3, 63
SEA_WEST, SEA_EAST = 13680, 10260
# the platform of the castle and the causeway to it lie this high above the sea.
PLATFORM, CAUSEWAY = 2.3, 2.6
CASTLE = {"outline": 975007853, "tower": 661161078, "turret": 661161077, "annex": 661161085, "curtain": 661161083, "hall": 570195151, "ruin": 570195154, "mosque": 661161075, "bridge": 1464372139}
STUBS = [661161079, 661161080, 661161081, 661161082, 1524930115, 1524930116]
OMARI, OMARI_COURT, LAND_CASTLE, MANTARA = 1447180221, 1447180222, 570195220, 893667482
PODIUM = 1444561217
# a shop that everybody knows, the house it is in, and its name as it stands over the door.
SHOP, SHOP_HOUSE, SHOP_SIGNS = "Kassir Sweets", 935782986, ["Al Kassir", "حلويات القصير"]
# the block of flats behind it has a model of its own, see scene/beirut/deck/sidon-flats.js. its floors are an estimate.
FLATS, FLATS_FLOORS = 834737540, 6


def inside(x, z, margin=0):
    return town.inside(BOUNDS, x, z, margin)


def read(path):
    """everything the town is made of, with its tags. a house with a court has a ring for it."""
    houses, ways, nodes = [], {}, []
    keep = osmium.filter.KeyFilter("building", "natural", "highway", "man_made", "historic", "leisure", "tower:type", "ruins")
    source = osmium.FileProcessor(path).with_locations("flex_mem").with_areas(osmium.filter.KeyFilter("building"))
    for obj in source.with_filter(keep):
        tags = dict(obj.tags)
        if obj.is_node():
            at = position(obj.location)
            if tags.get("natural") == "tree" and inside(*at):
                nodes.append((tags, at))
        elif obj.is_way():
            points = [position(n) for n in obj.nodes if n.location.valid()]
            if len(points) == len(obj.nodes) > 1 and any(inside(*p, -3000) for p in points):
                ways[obj.id] = (tags, points)
        elif obj.is_area() and "building" in tags:
            for n, outer in enumerate(obj.outer_rings()):
                ring = [position(p) for p in outer]
                if not inside(*ring[0], 40):
                    continue
                shape = geo.Polygon(ring, [[position(p) for p in inner] for inner in obj.inner_rings(outer)])
                if shape.is_valid and shape.area < 40000:
                    houses.append((obj.orig_id() * 8 + n, obj.orig_id(), tags, shape))
    houses.sort(key=lambda house: house[0])
    return houses, ways, nodes


def ring_of(ways, key):
    return geo.make_valid(geo.Polygon(ways[key][1]))


# ---- the sea


def dry_land(ways, roads):
    """the land has its coast on the right hand of the sea, so each line says which side of it is dry."""
    lines = [geo.LineString(p) for t, p in ways.values() if t.get("natural") == "coastline"]
    n, e, s, w = BOUNDS
    frame = geo.box(n - 400, e - 400, s + 400, w + 400)
    cut = geo.union_all([*(line.intersection(frame) for line in lines), frame.exterior])
    parts, land = list(polygonize(cut)), []
    tree = geo.STRtree(parts)
    votes = np.zeros(len(parts))
    for line in lines:
        for a, b in pairwise(line.coords):
            long = dist(a, b)
            if long < 0.5:
                continue
            for side, sign in ((0.2, 1), (-0.2, -1)):
                spot = geo.Point((a[0] + b[0]) / 2 + side * (b[1] - a[1]) / long, (a[1] + b[1]) / 2 - side * (b[0] - a[0]) / long)
                for k in tree.query(spot, "within"):
                    votes[k] += sign * long
    land = [part for part, vote in zip(parts, votes) if vote > 0]
    streets = [geo.LineString(r[-1]).buffer(r[1] / 2 + 2.5) for r in roads if r[2] >= 0]
    whole = geo.union_all(land)
    near = [s for s in streets if s.intersects(whole) and not s.within(whole)]
    print(len(parts), "pieces,", len(land), "of them dry,", round(geo.union_all(near).difference(whole).area), "m2 below streets added")
    return geo.union_all([whole, *near])


def shore_field(land):
    """how far each cell is from the shore: positive on land. and how open the sea is there."""
    n, e, s, w = BOUNDS
    rows, cols = int((s - n) / CELL) + 1, int((SEA_WEST - SEA_EAST) / CELL) + 1
    x, z = n + np.arange(rows) * CELL, SEA_WEST - np.arange(cols) * CELL
    u, v = np.meshgrid(x, z, indexing="ij")
    spots = np.stack([u.ravel(), v.ravel()], -1)
    geo.prepare(land)
    dry = geo.contains_xy(land, spots[:, 0], spots[:, 1])
    edges = []
    for part in geo.get_parts(land):
        for ring in [part.exterior, *part.interiors]:
            edges += [geo.LineString(pair) for pair in pairwise(ring.coords)]
    tree = geo.STRtree(edges)
    band = np.flatnonzero(geo.contains_xy(land.boundary.buffer(KNOWN + 1, 4), spots[:, 0], spots[:, 1]))
    away = np.full(len(spots), KNOWN + 1.0)
    (which, _), far = tree.query_nearest(geo.points(spots[band]), return_distance=True, all_matches=False)
    away[band[which]] = far
    away = np.where(dry, away, -away).reshape(rows, cols)
    # the waves come from the west. count the ways on which nothing stands before them.
    wide = 10
    small = dry.reshape(rows, cols)[::wide, ::wide]
    r, c = np.meshgrid(np.arange(small.shape[0]), np.arange(small.shape[1]), indexing="ij")
    free, total = np.zeros(small.shape), 0
    for angle in np.linspace(-80, 80, 25) * pi / 180:
        clear = np.ones(small.shape, bool)
        for k in range(1, 50):
            a, b = np.rint(r + sin(angle) * k).astype(int), np.rint(c - cos(angle) * k).astype(int)
            known = (a >= 0) & (a < small.shape[0]) & (b >= 0) & (b < small.shape[1])
            clear &= ~(known & small[np.clip(a, 0, small.shape[0] - 1), np.clip(b, 0, small.shape[1] - 1)])
        free += clear * cos(angle)
        total += cos(angle)
    open_sea = gaussian_filter(np.clip(free / total * 1.6 - 0.15, 0, 1), 1)
    return (x, z), away, open_sea


def save_coast(away, open_sea):
    steps = np.rint(np.clip(away, -KNOWN, KNOWN) * 2 + 128).astype(np.uint8)
    # a row begins with a number and goes on with what is added to it.
    steps = np.diff(steps, axis=1, prepend=np.uint8(0))
    calm = np.rint(open_sea * 255).astype(np.uint8)
    data = gzip.compress(steps.tobytes() + calm.tobytes(), 9, mtime=0)
    (ROOT / "sidon-coast.bin.gz").write_bytes(data)
    print("the coast needs", len(data), "bytes for", steps.shape)
    return {"at": [BOUNDS[0], SEA_WEST], "step": CELL, "cells": list(steps.shape), "open": list(calm.shape)}


def level(bare, houses, away, axes):
    """copernicus saw the roofs of the old city as one hill. take them away, and let the land begin at the sea."""
    n, e, s, w = BOUNDS
    x, z = np.arange(n, s + 1, POST), np.arange(w, e - 1, -POST)
    built = np.zeros((len(x), len(z)))
    fine = geo.STRtree([shape for *_, shape in houses])
    u, v = np.meshgrid(x, z, indexing="ij")
    spots = geo.points(u.ravel(), v.ravel())
    for spot, _ in fine.query(spots, "within").T:
        built.flat[spot] = 1
    built = gaussian_filter(built, 2.6)
    # one tall house in a garden is gone already. a whole quarter is not.
    roofs = 11 * np.clip(built - 0.3, 0, 1)

    def shore(a, b):
        r, c = (np.asarray(a) - axes[0][0]) / CELL, (axes[1][0] - np.asarray(b)) / CELL
        far = map_coordinates(away, np.broadcast_arrays(r, c), order=1, mode="nearest")
        return np.where(np.asarray(b) < SEA_EAST, KNOWN + 1, far)

    # further than the picture knows, the distance to the coast is close to the way to the west.
    line = np.array([z[np.argmax(row)] if row.any() else SEA_EAST for row in shore(u, v) > 0])

    def height(a, b):
        a, b = np.broadcast_arrays(np.asarray(a, float), np.asarray(b, float))
        h = bare(a, b) - map_coordinates(roofs, ((a - n) / POST, (w - b) / POST), order=1, mode="nearest")
        far = shore(a, b)
        far = np.where(far > KNOWN - 1, np.maximum(far, np.interp(a, x, line) - b), far) - 9
        # the hills begin some hundred metres inland.
        most = np.where(far < 30, 0.07 * far, 2.1 + 0.055 * (far - 30)) + np.maximum(0, far - 330)
        return np.where(far <= 0, 0, np.clip(h, np.minimum(1.4, 0.05 * far), np.maximum(most, 0)))

    return height


def ground(bare, roads):
    posts = town.ground(bare, roads, BOUNDS)
    n, e, s, w = BOUNDS
    x, z = np.arange(n, s + 1, POST), np.arange(w, e - 1, -POST)
    edge = np.minimum(np.minimum(x - n, s - x)[:, None], np.minimum(w - z, z - e))
    wet = bare(x[:, None], z) <= 0
    # the sea is flat, also where a street runs along it.
    return np.where(wet, posts * (1 - fade(edge / 700)), posts)


# ---- the old city


def flat(points, digits=2):
    return [round(float(v), digits) for p in points for v in p]


def rings(shape):
    return [geo.orient_polygons(shape).exterior.coords[:-1], *(r.coords[:-1] for r in geo.orient_polygons(shape).interiors)]


def pieces(shape, least=1.5):
    return [part for part in geo.get_parts(geo.make_valid(shape)) if part.geom_type == "Polygon" and part.area > least]


def old_city(houses, ways):
    """each house by its outline: from where to where it stands, and which of its walls touch a neighbour."""
    lanes, passages = [], []
    for tags, points in ways.values():
        line = geo.LineString(points)
        if tags.get("highway") in ("footway", "pedestrian", "steps", "living_street") and tags.get("area") != "yes" and line.intersects(OLD):
            covered = tags.get("tunnel") in ("building_passage", "yes") or tags.get("covered") == "yes"
            for part in geo.get_parts(line.intersection(OLD.buffer(12))):
                if part.length > 2:
                    lanes.append([int(covered), flat(part.simplify(0.1).coords, 1)])
                    passages.append(part)
    # a lane that the map draws through a house runs below it.
    ways_free = geo.union_all([line.buffer(1.25, cap_style="flat", join_style="mitre") for line in passages])
    middle = geo.union_all(passages)
    shapes = geo.STRtree([shape for *_, shape in houses])
    out, arches, rows, vaulted = [], [], [], 0
    for key, _, tags, shape in houses:
        pick = Random(key)
        floors = 1 if shape.area < 28 else pick.choice([1, 2, 2]) if shape.area < 70 else pick.choice([2, 2, 3, 3, 3, 4])
        high = floors * 3.3 + pick.uniform(0.4, 1.3)
        if "school" in tags.get("building", ""):
            high = 9.5
        tone, arch = pick.randrange(256), 2.9 + pick.uniform(0, 0.35)
        below = middle.intersection(shape.buffer(-0.7)).length
        parts = [(0, high, shape)]
        if below > 1.5 and high > 5:
            vaulted += 1
            parts = [(0, arch, part) for part in pieces(shape.difference(ways_free))] + [(arch, high, shape)]
            # an arch of stone at each mouth of the passage.
            for line in passages:
                for part in geo.get_parts(line.intersection(shape)):
                    if part.geom_type != "LineString" or part.length < 1.2:
                        continue
                    for s in (0.25, part.length - 0.25):
                        p, a, b = part.interpolate(s), part.interpolate(max(0, s - 0.4)), part.interpolate(s + 0.4)
                        arches.append([round(p.x, 2), round(p.y, 2), round(atan2(b.y - a.y, b.x - a.x), 3), round(arch, 2)])
        for low, top, part in parts:
            loops = []
            for ring in rings(part.simplify(0.05)):
                marks = []
                for a, b in pairwise([*ring, ring[0]]):
                    long = dist(a, b) or 1
                    # what stands behind this wall: a neighbour or the sky.
                    out_x, out_z = -(b[1] - a[1]) / long, (b[0] - a[0]) / long
                    probe = [geo.Point(a[0] + (b[0] - a[0]) * t + side * out_x * 0.7, a[1] + (b[1] - a[1]) * t + side * out_z * 0.7) for t in (0.25, 0.5, 0.75) for side in (1, -1)]
                    beyond = [p for p in probe if not part.contains(p)]
                    hidden = beyond and all(any(shapes.geometries[k] is not shape for k in shapes.query(p, "within")) for p in beyond)
                    marks.append(1 if hidden else 0)
                    if not hidden and low == 0 and long > 0.7:
                        rows.append([round((a[0] + b[0]) / 2, 1), round((a[1] + b[1]) / 2, 1), round(long, 1), 0.4, round(top, 1), round(atan2(b[1] - a[1], b[0] - a[0]), 4)])
                loops.append([flat(ring), "".join(map(str, marks))])
            out.append([round(low, 2), round(top, 2), tone, loops])
        # a roof that an eye from the air or a wheel can rest on.
        rows += [[round(float(v), 1) for v in (x, z, 0.86 * w, 0.86 * d, high)] + [round(float(turn), 4)] for x, z, w, d, turn in town.boxes(shape) if below <= 1.5]
    print(len(houses), "houses in the old city,", vaulted, "of them over a lane,", len(lanes), "lanes,", len(rows), "walls")
    return out, lanes, arches, rows


# ---- mosques and churches


def faith_of(tags):
    kind, religion = tags.get("building"), tags.get("religion")
    if kind == "mosque" or religion == "muslim" and kind:
        return "mosque"
    if kind in ("church", "cathedral", "chapel") or religion == "christian" and kind:
        return "church"


def number(text, other):
    try:
        return float(text)
    except (TypeError, ValueError):
        return other


def shrines(houses):
    """halls of stone with their domes and towers. where the map has none, one is guessed."""
    halls, domes, towers = [], [], []
    for _, way, tags, shape in houses:
        middle, r = shape.centroid, (shape.area / pi) ** 0.5
        if tags.get("tower:type") in ("minaret", "bell_tower", "clock"):
            most = {"minaret": 26, "bell_tower": 17, "clock": 16}[tags["tower:type"]]
            towers.append([round(middle.x, 1), round(middle.y, 1), round(min(r, 2.6), 2), number(tags.get("height"), most), tags["tower:type"], way])
        elif tags.get("roof:shape") == "dome" and shape.area > 8 and way != 1524930125:
            domes.append([round(middle.x, 1), round(middle.y, 1), round(r, 2), number(tags.get("min_height"), 0)])
    used = {t[-1] for t in towers}
    for key, way, tags, shape in houses:
        faith = faith_of(tags)
        if not faith or way in used or tags.get("roof:shape") == "dome" or way in CASTLE.values() or way == MANTARA or shape.area < 30:
            continue
        pick, small = Random(key), shape.area < 160
        high = number(tags.get("height"), 6 if small else 8.5 if faith == "mosque" else 9.5)
        halls.append([round(high, 1), faith, way, shape])
    # what the map leaves out, a hall of its own gets by its size.
    for high, faith, way, shape in halls:
        if any(shape is not other and other.contains(shape.centroid) for *_, other in halls):
            continue
        middle, pick = shape.representative_point(), Random(way)
        around = lambda list_, far: any(shape.distance(geo.Point(x, z)) < far for x, z, *_ in list_)
        box = np.array(geo.oriented_envelope(shape).exterior.coords[:4])
        side = min(dist(box[0], box[1]), dist(box[1], box[2]))
        if faith == "mosque":
            if not around(domes, 3):
                domes.append([round(middle.x, 1), round(middle.y, 1), round(min(6, max(1.8, 0.27 * side)), 2), high])
            if not around(towers, 24):
                corner = min(box, key=lambda p: pick.random())
                corner = corner + (np.array(middle.coords[0]) - corner) * min(0.4, 2.4 / dist(corner, middle.coords[0]))
                towers.append([*(round(float(v), 1) for v in corner), 1.35, 18 if shape.area < 200 else 25, "minaret", way])
        elif not around(towers, 24):
            long = box[1] - box[0] if dist(box[0], box[1]) > dist(box[1], box[2]) else box[2] - box[1]
            end = np.array(middle.coords[0]) + long * 0.42 * pick.choice([-1, 1])
            towers.append([*(round(float(v), 1) for v in end), 1.9, high + 6.5, "bell_tower", way])
    out = []
    for high, faith, way, shape in halls:
        gable = None
        if faith == "church" and shape.area / geo.oriented_envelope(shape).area > 0.8 and way not in (1445454998,):
            x, z, w, d, turn = town.boxes(shape)[0]
            gable = [round(float(v), 3) for v in ((x, z, w, d, turn) if w >= d else (x, z, d, w, turn + pi / 2))]
        out.append({"high": high, "faith": faith, "way": way, "ring": [flat(r) for r in rings(shape)], "gable": gable})
    # a dome without a height sits on the hall below it.
    for dome in domes:
        if not dome[3]:
            spot = geo.Point(dome[:2])
            dome[3] = max((high for high, _, _, shape in halls if shape.buffer(1).contains(spot)), default=8)
    rows = []
    for *_, shape in halls:
        for ring in rings(shape):
            rows += edges(ring, 8)
    for x, z, r, high, *_ in towers:
        rows.append([x, z, round(1.8 * r, 1), round(1.8 * r, 1), high, 0])
    print(len(out), "halls,", len(domes), "domes and", len(towers), "towers")
    return out, domes, [t[:5] for t in towers], rows


def edges(ring, high, thick=0.4):
    rows = []
    for a, b in pairwise([*ring, ring[0]]):
        long = dist(a, b)
        if long > 0.5:
            rows.append([round((a[0] + b[0]) / 2, 1), round((a[1] + b[1]) / 2, 1), round(long + 0.2, 1), thick, high, round(atan2(b[1] - a[1], b[0] - a[0]), 4)])
    return rows


def opened(row, free):
    """a wall without the part that would close a lane."""
    x, z, w, d, high, turn = row
    c, s = cos(turn), sin(turn)
    if not town.plan(x, z, w, d, turn).intersects(free):
        return [row]
    # the roof of a house over a lane rests on its walls alone.
    if d > 1:
        return []
    line = geo.LineString([(x - c * w / 2, z - s * w / 2), (x + c * w / 2, z + s * w / 2)]).difference(free.buffer(d / 2))
    return [
        [round(part.centroid.x, 1), round(part.centroid.y, 1), round(part.length, 1), d, high, turn]
        for part in geo.get_parts(line)
        if part.geom_type == "LineString" and part.length > 0.4
    ]


# ---- the castle in the sea


def castle(ways):
    parts = {name: flat(ring_of(ways, key).exterior.coords[:-1]) for name, key in CASTLE.items() if name != "curtain"}
    parts["stubs"] = [flat(ring_of(ways, key).exterior.coords[:-1]) for key in STUBS]
    # a walkway: its two ends, half its width and the height of both.
    z0, z1 = 12081.5, 12081.5
    walks = [
        [36427, 12038.3, 36415.5, 12036.6, 2.1, 0.7, CAUSEWAY],
        [36415.9, 12035.9, 36329, 12069, 2.1, CAUSEWAY, CAUSEWAY],
        [36331.8, 12064.8, 36329.8, 12079, 3.6, CAUSEWAY, CAUSEWAY],
        [36332, 12073.9, 36317.5, 12077.9, 1.35, CAUSEWAY, CAUSEWAY],
        [36318.8, 12077.6, 36312, 12078.3, 1.35, CAUSEWAY, PLATFORM],
        [36257, z0, 36314.5, z1, 43, PLATFORM, PLATFORM],
    ]
    # nobody falls off: the edge of all that carries a foot, but for its beginning on the land.
    strip = lambda w: geo.LineString([w[:2], w[2:4]]).buffer(w[4], cap_style="flat")
    outline = geo.make_valid(ring_of(ways, CASTLE["outline"]))
    free = geo.union_all([*(strip(w) for w in walks[:-1]), outline]).buffer(0.05)
    whole = max(geo.get_parts(free), key=geo.area)
    start = geo.Point(walks[0][:2]).buffer(2.6)
    rows = []
    for a, b in pairwise(whole.simplify(0.1).exterior.coords):
        line = geo.LineString([a, b]).difference(start)
        for part in geo.get_parts(line):
            if part.length > 0.3:
                p, q = part.coords[0], part.coords[-1]
                rows.append([round((p[0] + q[0]) / 2, 1), round((p[1] + q[1]) / 2, 1), round(part.length + 0.2, 1), 0.3, 3.4, round(atan2(q[1] - p[1], q[0] - p[0]), 4)])
    # its walls. the gate and the vault behind it stay open.
    for name, high in (("tower", 16), ("annex", 7), ("ruin", 7)):
        rows += edges(ring_of(ways, CASTLE[name]).exterior.coords[:-1], high + PLATFORM)
    for stub in STUBS:
        rows += edges(ring_of(ways, stub).exterior.coords[:-1], 1.6 + PLATFORM)
    gate = geo.box(36280, 12076.6, 36320, 12080)
    passage = geo.LineString([(36286.6, 12068.7), (36285.7, 12053.8)]).buffer(1.6)
    for row in edges(ring_of(ways, CASTLE["hall"]).exterior.coords[:-1], 8.8):
        x, z, w, *_, turn = row
        line = geo.LineString([(x - cos(turn) * w / 2, z - sin(turn) * w / 2), (x + cos(turn) * w / 2, z + sin(turn) * w / 2)])
        if not line.intersects(passage):
            rows.append(row)
    for a, b in (((36311.5, 12050), (36312.6, 12076.6)), ((36312.6, 12080), (36311, 12101.6))):
        line = geo.LineString([a, b]).difference(gate)
        rows += edges(list(line.coords), 6)[:1]
    # posts beside the street keep the cars off the ramp.
    posts = [[round(36428.1 + k * 0.55, 2), round(12038.5 + k * 1.4, 2)] for k in (-1.5, -0.5, 0.5, 1.5)]
    rows += [[x, z, 0.3, 0.3, 1, 0] for x, z in posts]
    parts["walks"], parts["posts"], parts["platform"] = walks, posts, PLATFORM
    return parts, walks, rows


# ---- along the water


def edge_of_town(land, ways, open_at):
    """what the land ends in: a quay, rocks before a promenade, or the sand of a beach."""
    beach = geo.union_all([geo.make_valid(geo.Polygon(p)).buffer(14) for t, p in ways.values() if t.get("natural") == "beach" and len(p) > 3])
    walks = geo.STRtree([geo.LineString(p) for t, p in ways.values() if t.get("highway") in ("footway", "pedestrian")])
    castle = ring_of(ways, CASTLE["outline"]).buffer(3)
    out, reach = [], geo.box(33950, 10700, 38050, 13200)
    for part in geo.get_parts(land):
        line = geo.LineString(part.exterior.coords).intersection(reach).difference(beach).difference(castle)
        line = linemerge(line) if line.geom_type == "MultiLineString" else line
        for piece in geo.get_parts(line):
            if piece.geom_type != "LineString" or piece.length < 6:
                continue
            island = part.area < 60000
            spots, kinds = list(along(piece.coords, 5)), []
            for x, z in spots:
                kinds.append("reef" if island else "rocks" if open_at(x, z) > 0.3 else "quay")
            begin = 0
            for k in range(1, len(spots) + 1):
                if k < len(spots) and (kinds[k] == kinds[begin] or k - begin < 4):
                    continue
                some = geo.LineString(spots[begin : min(k + 1, len(spots))]) if min(k + 1, len(spots)) - begin > 1 else None
                if some:
                    rail = len(walks.query(some.interpolate(0.5, normalized=True), "dwithin", 16)) > 0 and not island
                    # the land lies to one side, and a quay needs to know which.
                    p, q = some.interpolate(0.5, normalized=True), some.interpolate(min(some.length, some.length / 2 + 0.5))
                    side = 1 if land.contains(geo.Point(p.x - (q.y - p.y) * 1.2, p.y + (q.x - p.x) * 1.2)) else -1
                    out.append([kinds[begin], int(rail), side, flat(some.simplify(0.15).coords, 1)])
                begin = k
    print(len(out), "edges of", round(sum(geo.LineString(np.reshape(e[-1], (-1, 2))).length for e in out)), "m")
    return out


def storefront(ways, roads):
    """a shop in the wall of its house: its place and where it looks, the paving before it, and what stops a car."""
    spot, ring = geo.Point(PLACES[SHOP]), ring_of(ways, SHOP_HOUSE)
    a, b = min(pairwise(ring.exterior.coords), key=lambda ab: geo.LineString(ab).distance(spot))
    long = dist(a, b)
    dx, dz = (b[0] - a[0]) / long, (b[1] - a[1]) / long
    s = (spot.x - a[0]) * dx + (spot.y - a[1]) * dz
    x, z = a[0] + dx * s, a[1] + dz * s
    out = (-dz, dx) if not ring.contains(geo.Point(x - dz, z + dx)) else (dz, -dx)
    at = lambda u, v: (x + dx * u + out[0] * v, z + dz * u + out[1] * v)
    yard = geo.Polygon([at(-11, 0), at(11, 0), at(11, 16), at(-11, 16)]).difference(geo.union_all([geo.LineString(r[-1]).buffer(r[1] / 2 + 0.7) for r in roads if r[2] >= 0]))
    yard = max(pieces(yard, 1), key=lambda part: -part.distance(spot))
    shop = [SHOP, round(x, 2), round(z, 2), round(atan2(*out), 4)]
    return shop, flat(yard.exterior.coords[:-1], 1), [*(round(v, 1) for v in at(0, 0.2)), 15, 0.9, 4, round(atan2(dz, dx), 4)]


def flats(ways, roads):
    """a block of flats by its outline from the front at the street: the paving around it, its trees and what stops a car."""
    points, clear = ring_of(ways, FLATS).exterior.coords[:-1], [geo.LineString(r[-1]) for r in roads if r[2] >= 0]
    street = geo.union_all(clear)
    first = min(range(len(points)), key=lambda k: street.distance(geo.LineString([points[k], points[k - 1]]).centroid))
    ring = [points[(first - 1 + k) % len(points)] for k in range(len(points))]
    # around the house the way the page has it: the front runs from west to east.
    if ring[0][1] < ring[1][1]:
        ring = [ring[1], ring[0], *ring[:1:-1]]
    (ax, az), (bx, bz) = ring[:2]
    long = dist(*ring[:2])
    ux, uz = (bx - ax) / long, (bz - az) / long
    at = lambda u, v: (ax + ux * u - uz * v, az + uz * u + ux * v)
    streets = geo.union_all([geo.LineString(r[-1]).buffer(r[1] / 2 + 0.7) for r in roads if r[2] >= 0])
    yard = geo.Polygon([at(-9.2, -9), at(28.4, -9), at(28.4, 1.2), at(26, 1.2), at(0, 0), at(0.2, 17.7), at(-6.4, 17.7), at(-9.2, 3.8)]).difference(streets)
    yard = max(pieces(yard, 1), key=geo.area)
    spots = [(-3.5, 20.6, "ficus", 6.5), (1.2, 21.4, "montereyCypress", 8.5), (5.6, 21.2, "ficus", 7.2), (10.2, 21.8, "poinciana", 6.4), (14.8, 21.6, "ficus", 7.6), (18.6, 19.2, "montereyCypress", 7.8), (22.4, 16.6, "ficus", 6.2), (26.4, 14.6, "jacaranda", 6.6), (31.5, 4.6, "ficus", 7)]
    # a small one stands in each pot at the door.
    spots += [(10.1, -1.1, "montereyCypress", 1.9), (16.3, -1.1, "montereyCypress", 1.9)]
    trees = [[*(round(v, 1) for v in at(u, v)), kind, high] for u, v, kind, high in spots]
    high = 3.9 + 3.2 * (FLATS_FLOORS - 1) + 1.2
    core = geo.Polygon(ring).buffer(-1.6, join_style="mitre")
    stops = edges(ring, high) + [[round(float(v), 1) for v in row[:4]] + [round(high, 1), round(float(row[4]), 4)] for row in town.boxes(core)]
    turn = atan2(uz, ux)
    for u, v, w, d, tall in ((-8.3, 3.9, 0.5, 0.5, 2), (-0.5, 3.9, 0.5, 0.5, 2), (-6.3, 3.9, 3.5, 0.2, 1.6), (-3.05, 17.8, 6.1, 0.3, 1.5)):
        stops.append([*(round(c, 1) for c in at(u, v)), w, d, tall, round(turn, 4)])
    plot = flat([at(-9, -5), at(33, -5), at(33, 14), at(17, 24), at(-6, 24)], 1)
    return {"ring": flat(ring), "floors": FLATS_FLOORS, "plot": plot}, flat(yard.exterior.coords[:-1], 1), trees, stops


def quays(land, ways, roads, houses, lines, walks):
    """the paved ground along the water and around the old city, in pieces without holes."""
    port = ring_of(ways, 570195176)
    beside = [geo.LineString(np.reshape(flat_, (-1, 2))).buffer(24) for kind, rail, _, flat_ in lines if rail and kind != "reef"]
    green = geo.union_all([ring_of(ways, LAND_CASTLE).buffer(14), *(geo.Polygon(points).buffer(0) for tags, points in ways.values() if tags.get("leisure") in ("park", "garden", "pitch") and len(points) > 3)])
    paved = geo.union_all([*beside, port.buffer(34), OLD.buffer(45).difference(green)]).intersection(land.buffer(-0.5)).intersection(geo.box(34300, 10700, 37300, 12620))
    paved = paved.difference(geo.union_all([geo.LineString(r[-1]).buffer(r[1] / 2 + 0.7) for r in roads if r[2] >= 0])).difference(OLD)
    paved = paved.difference(geo.union_all([shape for *_, shape in houses if shape.intersects(paved)]))
    # it would climb on a walkway.
    paved = paved.difference(geo.union_all([geo.LineString([w[:2], w[2:4]]).buffer(w[4] + 0.1, cap_style="flat") for w in walks]))
    out, size = [], 128
    x0, z0, x1, z1 = paved.bounds
    for i in range(int(x0 // size), int(x1 // size) + 1):
        for j in range(int(z0 // size), int(z1 // size) + 1):
            todo = pieces(paved.intersection(geo.box(i * size, j * size, (i + 1) * size, (j + 1) * size)), 6)
            while todo:
                part = todo.pop()
                if not part.interiors:
                    out.append(flat(part.simplify(0.15).exterior.coords[:-1], 1))
                    continue
                x = geo.Polygon(part.interiors[0]).centroid.x
                a, b, c, d = part.bounds
                todo += pieces(part.intersection(geo.box(a - 1, b - 1, x, d + 1)), 2) + pieces(part.intersection(geo.box(x, b - 1, c + 1, d + 1)), 2)
    print(len(out), "pieces of paving")
    return out


def boats(land, ways):
    """wooden boats lie side by side at the quays of the fishermen, and some ride at a rope."""
    port, random, out, taken = ring_of(ways, 570195176), Random(12), [], []
    water = port.buffer(3).difference(land.buffer(0.4))
    for part in geo.get_parts(land.intersection(port.buffer(30))):
        for ring in [part.exterior]:
            s = 0
            while s < ring.length:
                p, q = ring.interpolate(s), ring.interpolate(s + 0.6)
                turn, long = atan2(q.y - p.y, q.x - p.x), random.choice([5.5, 6, 6.5, 7, 8, 9.5])
                for side in (1, -1):
                    ahead = turn + side * pi / 2 + random.uniform(-0.12, 0.12)
                    x, z = p.x + cos(ahead) * (long / 2 + 1), p.y + sin(ahead) * (long / 2 + 1)
                    hull = town.plan(x, z, long, long * 0.34, ahead)
                    if water.contains(hull) and not any(hull.intersects(o) for o in taken) and random.random() < 0.86:
                        taken.append(hull.buffer(0.25))
                        out.append([round(x, 1), round(z, 1), round(ahead, 2), long, random.randrange(6)])
                s += 2.6
    tries = 0
    while tries < 400 and len(out) < 130:
        tries += 1
        x, z = random.uniform(36480, 36640), random.uniform(12225, 12390)
        long, turn = random.choice([5.5, 7, 9.5]), 2.2 + random.uniform(-0.3, 0.3)
        hull = town.plan(x, z, long, long * 0.34, turn)
        if water.contains(hull) and not any(hull.buffer(3).intersects(o) for o in taken):
            taken.append(hull)
            out.append([round(x, 1), round(z, 1), round(turn, 2), long, random.randrange(6)])
    print(len(out), "boats")
    return out


def grove(nodes, ways, land, houses, roads):
    """the mapped trees and rows of trees. palms line the sea."""
    taken = geo.STRtree([shape for *_, shape in houses] + [geo.LineString(r[-1]).buffer(r[1] / 2 + 0.4) for r in roads if r[2] >= 0])
    coast, out = land.boundary, []
    kinds = {"Phoenix dactylifera": "datePalm", "Delonix regia": "poinciana", "olive": "plum", "Olea": "plum", "Tipuana tipu": "honeyLocust", "Araucaria columnaris": "pine"}
    spots = [(tags, at) for tags, at in nodes]
    for tags, points in ways.values():
        if tags.get("natural") == "tree_row":
            spots += [(tags, p) for p in along(points, 9)]
    # the garden of the rest house and the park at the old city.
    for ring, count in (([(36330, 12003), (36395, 12000), (36372, 11930), (36345, 11965)], 26),):
        area, random = geo.Polygon(ring), Random(3)
        while count:
            p = geo.Point(random.uniform(36320, 36400), random.uniform(11920, 12010))
            if area.contains(p):
                spots.append(({"species": "Phoenix dactylifera"}, (p.x, p.y)))
                count -= 1
    for tags, (x, z) in spots:
        if not inside(x, z, 20) or len(taken.query(geo.Point(x, z).buffer(0.5), "intersects")) or not land.contains(geo.Point(x, z)):
            continue
        random, by_sea = Random(round(x * 7 + z * 13)), coast.distance(geo.Point(x, z)) < 70
        kind = kinds.get(tags.get("species", tags.get("genus"))) or (random.choice(["fanPalm", "datePalm"]) if by_sea else random.choice(["ficus"] * 6 + ["poinciana", "poinciana", "montereyCypress", "honeyLocust", "umbrellaPine", "jacaranda"]))
        high = random.uniform(7, 12) if "Palm" in kind else random.uniform(5, 9)
        out.append([round(x, 1), round(z, 1), kind, round(high, 1)])
    print(len(out), "trees")
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pbf", type=Path)
    parser.add_argument("dem", type=Path, help="copernicus glo-30, the tile N33 E035")
    args = parser.parse_args()
    roads = town.survey_roads(BOUNDS)
    houses, ways, nodes = read(args.pbf)
    print(len(houses), "outlines")
    land = dry_land(ways, roads)
    axes, away, open_sea = shore_field(land)
    coast = save_coast(away, open_sea)
    posts = ground(level(town.relief(args.dem, BOUNDS), houses, away, axes), roads)

    mine = {*CASTLE.values(), *STUBS, 1524930125, OMARI, OMARI_COURT, MANTARA, FLATS}
    halls, domes, towers, hall_rows = shrines(houses)
    mine |= {hall["way"] for hall in halls}
    special = lambda tags: tags.get("tower:type") or tags.get("man_made") in ("lighthouse", "tower") or tags.get("roof:shape") == "dome"
    plain = [h for h in houses if h[1] not in mine and not special(h[2]) and h[2]["building"] not in ("roof", "ruins", "greenhouse", "construction")]
    old = [h for h in plain if OLD.contains(h[3].centroid) and h[3].area > 9]
    old_houses, lanes, arches, old_rows = old_city(old, ways)
    in_old = {h[0] for h in old}

    def floors(key, kind, levels, shape):
        guess = town.storeys(key, kind, levels, shape, CENTRE)
        x, z = shape.centroid.coords[0]
        # tall blocks of flats line the road along the beach.
        if not levels and shape.area > 220 and 34700 < x < 36350 and z > 11050 - (36350 - x) * 0.45 and kind in ("yes", "apartments", "residential"):
            return Random(key + 5).choice([5, 6, 7, 8, 9, 10, 11])
        return guess

    rest = []
    for key, _, tags, shape in plain:
        if key in in_old or shape.area < 18:
            continue
        stories = tags.get("building:levels", "")
        stories = int(stories) if stories.isdigit() else round(number(tags.get("height"), 0) / STOREY)
        rest.append((key, tags["building"], stories, geo.Polygon(shape.exterior)))
    boxes = town.build(rest, roads, floors, geo.union_all([OLD.buffer(-14), *(geo.Polygon(np.reshape(h["ring"][0], (-1, 2))) for h in halls)]), geo.Polygon())
    fort, walks, fort_rows = castle(ways)

    def open_at(x, z):
        r, c = (x - BOUNDS[0]) / CELL / 10, (SEA_WEST - z) / CELL / 10
        return float(map_coordinates(open_sea, [[r], [c]], order=1, mode="nearest", output=float)[0])

    area = lambda key, simple=0.05: flat(ring_of(ways, key).simplify(simple).exterior.coords[:-1])
    ruins = []
    for key, (tags, points) in sorted(ways.items()):
        middle = np.mean(points, axis=0)
        if tags.get("historic") in ("ruins", "temple") and tags.get("area") == "yes" and 34150 < middle[0] < 34300 and 9450 < middle[1] < 9700:
            ruins.append([4.5 if key == PODIUM else 1.6 if tags["historic"] == "temple" else 0.55, area(key)])
    fort_land = [area(LAND_CASTLE), *(flat(rings(shape)[0]) for _, way, tags, shape in houses if tags["building"] == "ruins" and 36980 < shape.centroid.x < 37110 and 12000 < shape.centroid.y < 12220)]
    starts = {}
    for name, spot in STARTS.items():
        point, best = geo.Point(spot), None
        for r in roads:
            if r[2] == 0 and (r[0] == "Sea Road" or name != "Sidon Sea Castle"):
                line = geo.LineString(r[-1])
                if best is None or line.distance(point) < best.distance(point):
                    best = line
        s = best.project(point)
        s = min(max(s, min(6, best.length / 2)), best.length - min(6, best.length / 2))
        for a, b in pairwise(best.coords):
            if s <= dist(a, b):
                break
            s -= dist(a, b)
        x, z = (a[k] + (b[k] - a[k]) * s / dist(a, b) for k in (0, 1))
        dx, dz = b[0] - a[0], b[1] - a[1]
        if dx * (FACES[name][0] - x) + dz * (FACES[name][1] - z) < 0:
            dx, dz = -dx, -dz
        starts[name] = [round(x, 1), round(z, 1), round(atan2(dx, -dz), 3)]
    print(starts)
    tower_rows = [[*PLACES["Our Lady of Mantara"], 13, 7.6, 30, round(k * pi / 3, 4)] for k in range(3)]
    ruin_rows = [row for high, ring in ruins for row in edges(np.reshape(ring, (-1, 2)).tolist(), high) if high > 1]
    land_rows = [row for ring in fort_land for row in edges(np.reshape(ring, (-1, 2)).tolist(), 3)]
    clear = [r for r in roads if r[2] >= 0]
    streets = geo.STRtree([geo.LineString(r[-1]).buffer(r[1] / 2 + 0.3) for r in clear])
    walls = [row for row in [*old_rows, *hall_rows, *fort_rows, *tower_rows, *ruin_rows, *land_rows] if not len(streets.query(town.plan(*row[:4], row[5]), "intersects"))]
    # the lanes of the old city stay open, whatever the map draws across them.
    free = geo.union_all([geo.LineString(np.reshape(line, (-1, 2))) for _, line in lanes]).buffer(0.75)
    walls = [part for row in walls for part in opened(row, free)]
    print(len(walls), "walls")
    shores = edge_of_town(land, ways, open_at)
    shop, yard, front = storefront(ways, roads)
    block, forecourt, planted, stops = flats(ways, roads)
    walls += [front, *stops]
    out = {
        "bounds": BOUNDS,
        "places": [[name, *at] for name, at in PLACES.items()],
        "driveStarts": starts,
        "buildings": boxes,
        "walls": walls,
        "walks": walks,
        "coast": coast,
        "old": flat(OLD.exterior.coords[:-1]),
        "houses": old_houses,
        "lanes": lanes,
        "arches": arches,
        "halls": halls,
        "domes": domes,
        "towers": towers,
        "castle": fort,
        "ruins": ruins,
        "landCastle": fort_land,
        "edges": shores,
        "quays": [*quays(land, ways, roads, houses, shores, walks), yard, forecourt],
        "shop": {"at": shop, "signs": SHOP_SIGNS, "yard": yard},
        "flats": block,
        "boats": boats(land, ways),
        "mantara": [*PLACES["Our Lady of Mantara"], area(MANTARA)],
        "lighthouse": [35783.7, 12389.7],
        "trees": grove(nodes, ways, land, houses, roads) + planted,
    }
    town.save("sidon", posts, out)


if __name__ == "__main__":
    main()
