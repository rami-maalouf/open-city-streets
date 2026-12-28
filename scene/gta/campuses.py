# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy==2.6.0", "shapely==2.2.0"]
# ///
"""two walkable campuses, using the same ground and building layers as calgary."""

import json
import random
import sys
from math import cos, sin
from pathlib import Path

import shapely
from coordinates import SITES, STEP
from shapely import LineString, Point, Polygon, box, get_parts, union_all
from shapely.ops import linemerge

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from calgary.region.campus import WALKS, rings, surface
from editions.network import flat, number

SHORT = {
    "William G. Davis Computer Research Centre": "Davis Centre",
    "Engineering Technology Building": "Engineering Technology",
    "McMaster University Student Centre": "Student Centre",
    "McMaster University Medical Centre": "Medical Centre",
    "David Braley Athletic Centre": "Braley Athletic Centre",
    "Mathematics and Computer": "Math & Computer",
    "Centre for Environmental and Information Technology": "Environmental IT",
    "J. R. Coutts Engineering Lecture Hall": "Engineering Lecture Hall",
}
HALL_PASSAGE = box(41911, 42446.3, 41926, 42450.5)
GATES = {"mcmaster": (42015.9, 42253.6, 2.82), "waterloo": (19070.9, 92410.7, 2.44)}
LABELS = {
    "mcmaster": [["University Hall", 41905, 42447], ["Mills Library", 41985, 42355]],
    "waterloo": [["Dana Porter Library", 18996, 92635], ["South Campus Hall", 19053, 92469]],
}


def areas(survey):
    ways = survey["ways"]
    used = set()
    for tags, members in survey["relations"]:
        lines = {True: [], False: []}
        for w, role in members:
            lines[role == "inner"].append(ways[str(w)][1])
            used.add(str(w))
        holes = union_all([Polygon(p).buffer(0) for p in get_parts(linemerge(lines[True])) if p.is_ring])
        for ring in get_parts(linemerge(lines[False])):
            if ring.is_ring:
                yield tags, Polygon(ring).buffer(0).difference(holes)
    for way, (tags, points) in ways.items():
        if way not in used and len(points) > 3 and points[0] == points[-1]:
            yield tags, Polygon(points).buffer(0)


def pieces(shape, minimum=3):
    for p in get_parts(shapely.set_precision(shape, 0.1)):
        if p.geom_type == "Polygon" and p.area > minimum:
            yield p


def style(tags, name, base):
    material = tags.get("building:material")
    if (
        base
        or material == "glass"
        or any(word in name for word in ("Davis Centre", "Engineering 7", "Health Sciences", "Quantum"))
    ):
        return "glass"
    if name == "Dana Porter Library":
        return "ivory"
    if name == "University Hall":
        return "limestone"
    if material == "concrete" or any(word in name for word in ("Medical", "Mills", "Math & Computer")):
        return "tower"
    if (
        material == "brick"
        or tags["building"] in ("detached", "house", "residential", "dormitory", "apartments")
        or name.endswith(("Residence", "Centre", "Hall"))
    ):
        return "brick"
    return "stone"


def campus(cache, name, roads):
    survey = json.loads((cache / f"{name}.json").read_text())
    grid = SITES[name]
    site = box(*grid)
    n, e, s, w = grid
    land, paths, links, trees, buildings, walls = [], [], [], [], [], []
    x, z, angle = gate = GATES[name]
    walls.append(
        flat(
            [
                (round(x + u * cos(angle) + v * sin(angle), 2), round(z - u * sin(angle) + v * cos(angle), 2))
                for u, v in [(-4.35, -0.62), (4.35, -0.62), (4.35, 0.62), (-4.35, 0.62)]
            ]
        )
    )
    pavement, ring = [], []
    for i, (street, width, layer, _, line) in enumerate(roads):
        if layer or not any(
            n - 100 <= x <= s + 100 and e - 100 <= z <= w + 100 for x, z in zip(line[::2], line[1::2])
        ):
            continue
        road = LineString(zip(line[::2], line[1::2]))
        if not road.intersects(site):
            continue
        if street == "Ring Road":
            ring.append(road)
        if width <= 10 and site.contains(road.centroid):
            links.append(i)
        pavement.append(road.buffer(width / 2 + 1.2))
    # continuous turf under the individual lawns and paved paths. waterloo's
    # south campus sits inside the loop. mcmaster has a surveyed perimeter.
    if name == "waterloo":
        loops = shapely.polygonize(get_parts(union_all(ring)))
        grounds = max(get_parts(loops), key=lambda p: p.area)
    else:
        grounds = next(
            Polygon(points).buffer(0)
            for tags, points in survey["ways"].values()
            if tags.get("amenity") == "university" and tags.get("name") == "McMaster University"
        )
    assert grounds.area > 300000 and grounds.covers(Point(*LABELS[name][0][1:]))
    for parcel in pieces(grounds.intersection(site)):
        land.append(["grounds", "", rings(parcel)])
    streets = union_all(pavement)
    avoid = [streets]
    for tags, points in survey["ways"].values():
        kind = tags.get("highway")
        if kind not in WALKS or tags.get("area") == "yes" or tags.get("indoor"):
            continue
        path = LineString(points)
        width = round(min(9, max(1, number(tags, "width", WALKS[kind]))), 1)
        if tags.get("tunnel"):
            # the ground-level path under university hall runs between the two jambs.
            if tags["tunnel"] != "building_passage" or not HALL_PASSAGE.covers(path):
                continue
            width = 4.2
        line = path.intersection(site).simplify(0.28)
        for part in get_parts(shapely.set_precision(line, 0.1)):
            if part.geom_type == "LineString" and part.length > 1:
                paths.append([width, flat(part.coords)])
                avoid.append(part.buffer(width / 2 + 0.45, quad_segs=2))

    footprints, parts, planting = [], [], []
    for tags, area in areas(survey):
        kind = surface(tags)
        if tags.get("building:part"):
            parts.extend((p, tags) for p in pieces(area, 12))
        elif tags.get("building") not in (None, "no", "shed", "roof", "garage", "carport", "construction"):
            footprints.extend((p, tags) for p in pieces(area, 22) if site.contains(p.centroid))
        elif kind:
            for p in pieces(area.intersection(site).simplify(0.3), 6):
                if kind in ("wood", "grass"):
                    planting.append((p, kind))
                if kind == "water":
                    for wet in pieces(p.difference(streets)):
                        walls.extend(solid_rings(wet))
                land.append([kind, tags.get("name", ""), rings(p)])
    for shape, tags in footprints:
        title = tags.get("name", "")
        title = SHORT.get(title, title)
        base = max(number(tags, "min_height"), 3.5 * number(tags, "building:min_level"))
        if tags.get("bridge") == "yes":
            base = max(5, base)
        top = number(tags, "height") or 3.7 * number(tags, "building:levels", 3 if title else 2)
        top = min(160, max(top, base + 3))
        sections = []
        for part, t in parts:
            if not shape.contains(part.representative_point()) or part.area > shape.area * 1.05:
                continue
            h = number(t, "height") or 3.7 * number(t, "building:levels")
            if h > base:
                sections.append((part, h))
        remaining = shape if base else shape.difference(streets)
        if title == "University Hall":
            # the arch through the tower is open on foot at ground level.
            remaining = remaining.difference(HALL_PASSAGE)
        volumes = []
        for part, h in sorted(sections, key=lambda pair: -pair[1]) + [(shape, top)]:
            for p in pieces(remaining.intersection(part).simplify(0.2)):
                volumes.append([round(h, 1), rings(p)])
                if base < 2.5:
                    walls.extend(solid_rings(p))
                    avoid.append(p.buffer(1.5))
            remaining = remaining.difference(part)
        if volumes:
            x, z = shape.centroid.coords[0]
            buildings.append(
                [
                    title,
                    round(x, 1),
                    round(z, 1),
                    tags["building"],
                    round(base, 1),
                    volumes,
                    style(tags, title, base),
                ]
            )

    # retain surveyed trees and fill woods that have only an outline.
    excluded = union_all(avoid)
    shapely.prepare(excluded)
    occupied = set()

    def plant(x, z):
        key = round(x / 4), round(z / 4)
        if abs(z - gate[1]) < 10 and abs(x - gate[0]) < 7:
            return
        if key in occupied or not site.contains(Point(x, z)) or shapely.contains_xy(excluded, x, z):
            return
        occupied.add(key)
        trees.append([round(x, 1), round(z, 1)])

    # the survey lists very few individual trees east of mills. fill the
    # two verges without planting in the footpaths, roads or entrance.
    if name == "mcmaster":
        for k in range(12):
            for x in (42014.2, 42051.8):
                z = 42222.6 + 11.55 * k
                plant(x + k * 0.39, z)
        for x in (41999.2, 42061.6):
            for k in range(8):
                plant(x + 0.5 * k, 42224 + 15.7 * k)
    for x, z in survey["trees"]:
        plant(x, z)
    rng = random.Random(name)
    for area, kind in planting:
        a, b, c, d = area.bounds
        for _ in range(round((c - a) * (d - b) / (103 if kind == "wood" else 1100))):
            x, z = rng.uniform(a, c), rng.uniform(b, d)
            if shapely.contains_xy(area, x, z):
                plant(x, z)
    print(name, "buildings, paths, trees, walls", len(buildings), len(paths), len(trees), len(walls))
    assert len(buildings) > 80 and len(paths) > 200 and len(trees) > 100
    return {
        "id": name,
        "gate": gate,
        "grid": grid,
        "step": STEP,
        "buildings": buildings,
        "walls": walls,
        "trees": trees,
        "paths": paths,
        "land": land,
        "links": links,
        "labels": LABELS[name],
        "stops": ["University Hall", "Mills Memorial Library", "Dana Porter Library", "South Campus Hall"],
    }


def solid_rings(poly):
    # the physics format describes solid faces. preserve open courtyards.
    shapes = get_parts(shapely.constrained_delaunay_triangles(poly)) if poly.interiors else [poly]
    for face in shapes:
        yield flat(list(face.exterior.coords)[:-1])


if __name__ == "__main__":
    cache = Path(sys.argv[1])
    roads = json.loads((cache / "network.json").read_text())["roads"]
    sites = [campus(cache, name, roads) for name in SITES]
    (cache / "campuses.json").write_text(json.dumps(sites, ensure_ascii=False, separators=(",", ":")))
