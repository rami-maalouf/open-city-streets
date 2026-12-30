# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy==2.6.0", "shapely==2.2.0", "osmium==4.2.0"]
# ///
"""local surveys around the regional destinations, including multipolygon buildings."""

import json
import random
import sys
from collections import defaultdict
from math import atan2, cos, dist, sin
from pathlib import Path

import numpy as np
import osmium
import shapely as sh
from campuses import WALKS, areas, pieces, rings, solid_rings, surface
from coordinates import EAST, LAT, LON, SOUTH, STEP, local
from editions.network import flat, number
from extract import AREA, KEEP
from roads import TOWNS


def grids(network):
    for name, x, z in network["places"]:
        if name in TOWNS:
            a, b = round(x / STEP) * STEP, round(z / STEP) * STEP
            yield name, [a - 512, b - 512, a + 512, b + 512]


def survey(source, cache, network):
    # bin the search, with an apron for long ways and buildings crossing the edge.
    bounds = list(grids(network))
    bins = defaultdict(list)
    for name, (n, e, s, w) in bounds:
        for a in range((n - 800) // 1024, (s + 800) // 1024 + 1):
            for b in range((e - 800) // 1024, (w + 800) // 1024 + 1):
                bins[a, b].append(name)

    def near(node):
        i = int((LAT - node.lat) * SOUTH // 1024)
        j = int((LON - node.lon) * EAST // 1024)
        return bins.get((i, j), ())

    rows = {name: {"grid": box, "trees": [], "ways": {}, "relations": []} for name, box in bounds}
    members, relations = set(), []
    for rel in osmium.FileProcessor(source, osmium.osm.RELATION).with_filter(
        osmium.filter.TagFilter(("type", "multipolygon"), ("type", "building"))
    ):
        if not any(k in rel.tags for k in AREA):
            continue
        ways = [(m.ref, m.role) for m in rel.members if m.type == "w" and m.role in ("", "outer", "inner")]
        if ways:
            relations.append(({k: v for k, v in rel.tags if k in KEEP}, ways))
            members.update(i for i, _ in ways)
    for node in osmium.FileProcessor(source, osmium.osm.NODE).with_filter(
        osmium.filter.TagFilter(("natural", "tree"))
    ):
        for name in near(node):
            rows[name]["trees"].append(local(node.lat, node.lon))
    ways = osmium.FileProcessor(source, osmium.osm.NODE | osmium.osm.WAY).with_locations("flex_mem")
    for way in ways.with_filter(osmium.filter.EntityFilter(osmium.osm.WAY)):
        if len(way.nodes) < 2 or not way.nodes[0].location.valid():
            continue
        names = near(way.nodes[0])
        if not names:
            continue
        tags = way.tags
        if way.id not in members and tags.get("highway") not in WALKS and not any(k in tags for k in AREA):
            continue
        points = [local(n.lat, n.lon) for n in way.nodes if n.location.valid()]
        if len(points) != len(way.nodes):
            continue
        for name in names:
            rows[name]["ways"][way.id] = [{k: v for k, v in tags if k in KEEP}, points]
    by_member = defaultdict(list)
    for row in rows.values():
        for i in row["ways"]:
            if i in members:
                by_member[i].append(row)
    for tags, parts in relations:
        for row in by_member[parts[0][0]]:
            if all(i in row["ways"] for i, _ in parts):
                row["relations"].append([tags, parts])
    (cache / "localities.json").write_text(json.dumps(rows, separators=(",", ":"), ensure_ascii=False))
    print(
        len(rows),
        "localities,",
        sum(len(row["ways"]) for row in rows.values()),
        "mapped ways",
        flush=True,
    )


def frontage(tags, height):
    material = tags.get("building:material")
    if material == "glass" or tags.get("aeroway") == "terminal":
        return "glass"
    if material == "brick" or tags["building"] in ("church", "school", "university"):
        return "brick"
    if material == "stone":
        return "limestone"
    if height > 32:
        return "glass" if tags["building"] == "office" else "tower"
    if tags.get("amenity") in ("library", "townhall", "arts_centre", "courthouse"):
        return "ivory"
    return "brick" if height < 10 else "stone"


def height(tags, default=0):
    return number(tags, "height") or 3.5 * number(tags, "building:levels", default)


def street_names(site, roads, links, blocked):
    # only streets with a shared node form a junction. the two blades on
    # each post run parallel to the actual streets meeting at the corner.
    arms = defaultdict(list)
    for link in links:
        label, width, _, _, line = roads[link]
        if label.lower() in (
            "local road",
            "local street",
            "main road",
            "access road",
            "airport access",
            "unnamed road",
        ):
            continue
        points = list(zip(line[::2], line[1::2]))
        for i, (x, z) in enumerate(points):
            for j in (i - 1, i + 1):
                if 0 <= j < len(points):
                    a, b = points[j]
                    arms[x, z].append((atan2(b - z, a - x), label, width))
    posts = []
    for (x, z), sides in arms.items():
        if len(sides) < 3 or not sh.contains_xy(site, x, z):
            continue
        sides.sort()
        count = 0
        for (a, first, w), (b, second, d) in zip(sides, sides[1:] + sides[:1]):
            cross = sin(b - a)
            if first == second or cross < 0.84:
                continue
            # intersect two lines parallel to the curbs. step back slightly
            # if the first point lies in the middle of a footpath.
            for setback in (2.1, 3.2, 4.0):
                u, v = (d / 2 + setback) / cross, (w / 2 + setback) / cross
                px = round(x + cos(a) * u + cos(b) * v, 1)
                pz = round(z + sin(a) * u + sin(b) * v, 1)
                if not blocked.query(sh.Point(px, pz), predicate="dwithin", distance=0.35).size:
                    break
            else:
                continue
            if any(dist((px, pz), post[:2]) < 16 for post in posts):
                continue
            posts.append([px, pz, first, round(a, 4), second, round(b, 4)])
            count += 1
            if count == 2:
                break
    return posts


def centre(name, row, roads, index):
    grid = row["grid"]
    site = sh.box(*grid)
    margin = site.buffer(350)
    landmarks, parts, land, walks, planting = [], [], [], [], []
    excluded = []
    for tags, poly in areas(row):
        if not site.intersects(poly):
            continue
        kind = tags.get("building")
        if tags.get("building:part") not in (None, "no") and height(tags):
            parts.extend((p, height(tags)) for p in pieces(poly, 20))
        if kind and kind not in (
            "no",
            "construction",
            "ruins",
            "roof",
            "shed",
            "carport",
            "garage",
        ):
            for p in pieces(poly, 90):
                # the local houses keep their pitched roofs and street-facing doors.
                civic = tags.get("amenity") in (
                    "library",
                    "arts_centre",
                    "townhall",
                    "school",
                    "courthouse",
                )
                if site.covers(p.centroid) and (p.area >= 460 or height(tags) >= 14 or civic):
                    landmarks.append((p, tags))
                excluded.append(p)
        elif kind is None and (use := surface(tags)):
            if use not in (
                "grass",
                "wood",
                "water",
                "plaza",
                "parking",
                "soccer",
                "field_hockey",
                "tennis",
            ):
                use = "field"
            for p in pieces(poly.intersection(site).simplify(0.65), 70):
                land.append([use, "", rings(p)])
                if use in ("wood", "grass"):
                    planting.append((use, p))
                else:
                    excluded.append(p)

    # clip to the drivable road, including flyovers. a bounding rectangle
    # would remove the entire terminal or shopping centre at a curved street.
    pads, avenues, links = [], [], []
    for i in sorted(index.query(margin, predicate="intersects")):
        label, width, layer, _, _ = roads[i]
        if layer < 0:
            continue
        line = index.geometries[i]
        pads.append(line.buffer(width / 2 + 1.55, quad_segs=3))
        if (
            layer
            or not line.intersects(site)
            or label in ("Interchange", "Ramp")
            or label.startswith("Highway ")
        ):
            continue
        if width >= 5.1:
            links.append(int(i))
            avenues.append((line, width))
    streets = sh.union_all(pads)
    excluded.append(streets)
    buildings, walls = [], []
    sections = sh.STRtree([part for part, _ in parts])
    # towers and their podiums can be tagged both as standalone buildings
    # and parts. assign each piece of land to the tallest volume just once.
    solids = []
    for owner, (shape, tags) in enumerate(landmarks):
        top = height(tags, 2 if tags["building"] in ("retail", "commercial", "industrial") else 3)
        remaining = sh.set_precision(shape.simplify(0.55).difference(streets), 0.1)
        wings = [
            parts[i]
            for i in sorted(sections.query(shape, predicate="intersects"))
            if shape.contains(parts[i][0].representative_point())
        ]
        for wing, h in sorted(wings, key=lambda pair: -pair[1]):
            part = sh.set_precision(wing.simplify(0.55), 0.1)
            solids.append((h, owner, remaining.intersection(part)))
            remaining = remaining.difference(part)
        solids.append((top, owner, remaining))
    solids.sort(key=lambda part: -part[0])
    occupied = sh.STRtree([poly for _, _, poly in solids])
    storeys = defaultdict(list)
    for i, (h, owner, shape) in enumerate(solids):
        for j in sorted(occupied.query(shape, predicate="intersects")):
            if j >= i:
                break
            shape = shape.difference(solids[j][2])
        h = round(min(350, max(3.5, h)), 1)
        storeys[owner, h].append(shape)
    by_owner = defaultdict(list)
    for (owner, h), shapes in storeys.items():
        for p in pieces(sh.union_all(shapes), 18):
            by_owner[owner].append([h, rings(sh.orient_polygons(p, exterior_cw=True))])
            if p.interiors:
                walls.extend(solid_rings(p))
    for owner, volumes in by_owner.items():
        shape, tags = landmarks[owner]
        title = tags.get("name", "")
        kind = tags["building"]
        top = max(h for h, _ in volumes)
        if len(title) > 38 or title[0:1].isdigit():
            title = ""
        buildings.append(
            [
                title,
                round(shape.centroid.x),
                round(shape.centroid.y),
                kind,
                0,
                volumes,
                frontage(tags, top),
            ]
        )

    no_post = list(excluded)
    for tags, points in row["ways"].values():
        kind = tags.get("highway")
        if kind not in WALKS or tags.get("area") == "yes" or tags.get("tunnel") or tags.get("bridge"):
            continue
        width = round(min(8, max(1, number(tags, "width", WALKS[kind]))), 1)
        line = sh.LineString(points).intersection(site).simplify(0.55)
        for part in sh.get_parts(sh.set_precision(line, 0.1)):
            if part.geom_type == "LineString" and part.length >= 5:
                walks.append([width, flat(part.coords)])
                excluded.append(part.buffer(width / 2 + 0.35, quad_segs=2))
                no_post.append(part.buffer(0.55, quad_segs=2))

    posts = street_names(site, roads, links, sh.STRtree(no_post))
    excluded.extend(sh.Point(x, z).buffer(1.6) for x, z, *_ in posts)

    # keep mapped trees first. fill gaps on the verge and in wooded areas
    # only where there is room for the trunk and the surrounding canopy.
    planted = set()
    trees = []
    reserved = sh.STRtree(excluded)
    rng = random.Random(name)

    def plant(x, z):
        pt = sh.Point(x, z)
        i, j = round(x / 4), round(z / 4)
        if not site.contains(pt) or (i, j) in planted:
            return
        if reserved.query(pt, predicate="dwithin", distance=1.1).size:
            return
        planted.add((i, j))
        trees.append([round(x, 1), round(z, 1)])

    for x, z in row["trees"]:
        plant(x, z)
    for line, width in avenues:
        for side in (-1, 1):
            for edge in sh.get_parts(line.offset_curve(side * (width / 2 + 5.8)).intersection(site)):
                if edge.length < 15:
                    continue
                for along in np.arange(9 + rng.random() * 5, edge.length - 5, 19 + rng.random() * 8):
                    point = edge.interpolate(along)
                    plant(point.x, point.y)
    for use, patch in planting:
        n, e, s, w = patch.bounds
        for _ in range(round((s - n) * (w - e) / (95 if use == "wood" else 610))):
            x, z = rng.uniform(n, s), rng.uniform(e, w)
            if sh.contains_xy(patch, x, z):
                plant(x, z)
    print(
        name,
        "buildings, walks, trees",
        len(buildings),
        len(walks),
        len(trees),
        flush=True,
    )
    return {
        "id": name,
        "grid": grid,
        "step": STEP,
        "buildings": buildings,
        "walls": walls,
        "posts": posts,
        "land": land,
        "paths": walks,
        "trees": trees,
        "links": links,
        "labels": [],
        "stops": [],
    }


def build(cache, network):
    rows = json.loads((cache / "localities.json").read_text())
    assert {name: row["grid"] for name, row in rows.items()} == dict(grids(network))
    roads = network["roads"]
    index = sh.STRtree([sh.LineString(zip(p[::2], p[1::2])) for *_, p in roads])
    centres = [centre(name, row, roads, index) for name, row in rows.items()]
    (cache / "sites.json").write_text(json.dumps(centres, separators=(",", ":"), ensure_ascii=False))


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    network = json.loads((folder / "network.json").read_text())
    if len(sys.argv) > 2:
        survey(sys.argv[2], folder, network)
    build(folder, network)
