# /// script
# requires-python = ">=3.12"
# dependencies = ["osmium==4.2.0", "shapely==2.2.0"]
# ///
"""extract midtown manhattan in metres south and east of times square.

uv run scene/nyc/collect.py /path/to/NewYork.osm.pbf
source: https://download.bbbike.org/osm/bbbike/NewYork/
"""

import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

import osmium
from shapely import (
    LineString,
    Point,
    Polygon,
    STRtree,
    box,
    get_parts,
    polygonize,
    union_all,
)

ORIGIN = (40.7579, -73.9855)
BOUNDS = (-1270, -1050, 1450, 1550)
MARGIN = 320
AREA = box(*BOUNDS)
EXTENT = AREA.buffer(MARGIN, join_style="mitre")
STREETS = {
    "primary",
    "secondary",
    "tertiary",
    "trunk",
    "unclassified",
    "residential",
    "living_street",
}
NORTH, WEST, SOUTH, EAST = EXTENT.bounds
LAT_MIN = ORIGIN[0] - SOUTH / 111100
LAT_MAX = ORIGIN[0] - NORTH / 111100
LON_MIN = ORIGIN[1] + WEST / 84440
LON_MAX = ORIGIN[1] + EAST / 84440


def inside(loc):
    return (
        loc.valid() and LAT_MIN <= loc.lat <= LAT_MAX and LON_MIN <= loc.lon <= LON_MAX
    )


def position(loc):
    return (
        round((ORIGIN[0] - loc.lat) * 111100, 2),
        round((loc.lon - ORIGIN[1]) * 84440, 2),
    )


def number(value):
    if not value:
        return 0
    match = re.match(r"\s*([0-9]+(?:\.[0-9]+)?)\s*(.*)", value)
    if not match:
        return 0
    amount, unit = match.groups()
    if unit.lower().startswith(("ft", "feet", "'")):
        return float(amount) * 0.3048
    return float(amount)


def street(way):
    tags = way.tags
    kind = tags.get("highway")
    name = tags.get("name")
    if not name or kind not in STREETS or tags.get("area") == "yes":
        return
    if any(tags.get(k, "no") != "no" for k in ("bridge", "tunnel")):
        return
    if tags.get("layer", "0") != "0" or tags.get("location") == "underground":
        return
    access = next(
        (
            tags[k]
            for k in ("motorcar", "motor_vehicle", "vehicle", "access")
            if k in tags
        ),
        "yes",
    )
    if access in ("private", "no", "emergency", "delivery", "permit", "customers"):
        return
    points = [position(n.location) for n in way.nodes if n.location.valid()]
    if len(points) < 2 or not AREA.intersects(LineString(points)):
        return
    one = tags.get("oneway") in ("yes", "1", "true", "-1")
    if tags.get("oneway") == "-1":
        points.reverse()
    lanes = int(number(tags.get("lanes"))) or (1 if one else 2)
    return {"id": way.id, "name": name, "lanes": lanes, "one": one, "points": points}


def connected(roads):
    # test connectivity in the playable rectangle, before retaining exterior stubs.
    at = defaultdict(list)
    for i, road in enumerate(roads):
        for x, y in road["points"]:
            if BOUNDS[0] <= x <= BOUNDS[2] and BOUNDS[1] <= y <= BOUNDS[3]:
                at[x, y].append(i)
    seed = min(at, key=lambda p: p[0] ** 2 + p[1] ** 2)
    queue = list(at[seed])
    seen = set()
    while queue:
        i = queue.pop()
        if i in seen:
            continue
        seen.add(i)
        for p in roads[i]["points"]:
            queue.extend(at.pop(p, ()))
    return [roads[i] for i in sorted(seen)]


def rivers(coast):
    # the coastlines and the edge of the survey enclose the land and the water. midtown lies on the land.
    edges = union_all([EXTENT.exterior, *map(LineString, coast)]).intersection(EXTENT)
    faces = get_parts(polygonize(get_parts(edges)))
    water = [
        f for f in faces if f.intersects(EXTENT.exterior) and not f.covers(Point(0, 0))
    ]
    if not water or union_all(water).area > EXTENT.area / 3:
        raise ValueError("the coastlines did not separate midtown from its rivers")
    return water


def collect(path):
    roads, buildings, parts = [], [], []
    parks, trees, paths = [], [], []
    coast, tunnels = [], []
    pedestrian, plazas, pois, retail = [], [], [], []
    source = osmium.FileProcessor(path).with_locations("flex_mem").with_areas()
    source = source.with_filter(
        osmium.filter.KeyFilter(
            "natural",
            "highway",
            "building",
            "building:part",
            "leisure",
            "landuse",
            "tourism",
            "place",
            "area:highway",
            "shop",
            "amenity",
        )
    )
    for obj in source:
        if obj.is_node():
            if inside(obj.location):
                tags = obj.tags
                food = tags.get("amenity") in (
                    "cafe",
                    "restaurant",
                    "fast_food",
                    "bar",
                    "pub",
                    "ice_cream",
                )
                shop = tags.get("shop") not in (None, "no", "vacant", "mall", "closed")
                if (
                    (food or shop)
                    and tags.get("level", "0") == "0"
                    and tags.get("location") != "underground"
                ):
                    x, y = position(obj.location)
                    if NORTH <= x <= SOUTH and WEST <= y <= EAST:
                        retail.append([x, y, "food" if food else "shop"])
                if obj.tags.get("natural") == "tree":
                    trees.append(position(obj.location))
                elif obj.tags.get("name") and obj.tags.get("tourism") in (
                    "museum",
                    "attraction",
                    "viewpoint",
                ):
                    pois.append(
                        {"name": obj.tags["name"], "point": position(obj.location)}
                    )
        elif obj.is_way():
            if obj.tags.get("natural") == "coastline":
                coast.append([position(n.location) for n in obj.nodes])
                continue
            if obj.tags.get("tunnel") == "yes" and obj.tags.get("highway") in (
                "motorway",
                "trunk",
                "primary",
            ):
                tunnels.append([position(n.location) for n in obj.nodes])
                continue
            if (
                not obj.nodes
                or "highway" not in obj.tags
                or not inside(obj.nodes[0].location)
            ):
                continue
            if (
                obj.tags["highway"] == "pedestrian"
                and obj.tags.get("name")
                and obj.tags.get("area") != "yes"
            ):
                pedestrian.append(
                    {
                        "id": obj.id,
                        "name": obj.tags["name"],
                        "points": [position(n.location) for n in obj.nodes],
                    }
                )
            elif (
                obj.tags["highway"] in ("path", "footway", "pedestrian")
                and obj.tags.get("footway") not in ("crossing", "sidewalk")
                and not obj.tags.get("indoor")
                and obj.tags.get("tunnel", "no") == "no"
                and obj.tags.get("layer", "0") == "0"
                and len(obj.nodes) >= 2
            ):
                paths.append([position(n.location) for n in obj.nodes])
            elif (road := street(obj)) is not None:
                roads.append(road)
        elif obj.is_area():
            for ring in obj.outer_rings():
                if not inside(ring[0].location):
                    continue
                tags = obj.tags
                points = [position(n.location) for n in ring][:-1]
                if len(points) < 3:
                    continue
                name = tags.get("name", "")
                if (
                    tags.get("leisure") in ("park", "garden")
                    or tags.get("landuse") == "grass"
                ):
                    parks.append(points)
                    if tags.get("leisure") == "park" and name:
                        pois.append({"name": name, "point": position(ring[0].location)})
                elif (
                    tags.get("place") == "square"
                    or tags.get("highway") == "pedestrian"
                    or tags.get("area:highway") == "pedestrian"
                ):
                    plazas.append(points)
                elif "building" in tags or "building:part" in tags:
                    if tags.get("location") == "underground" or tags.get(
                        "building"
                    ) in ("no", "bridge", "roof"):
                        continue
                    part = "building" not in tags
                    if not part and number(tags.get("min_height")) > 2:
                        continue
                    ident = obj.orig_id() if obj.from_way() else -obj.orig_id()
                    height = number(tags.get("height"))
                    levels = number(tags.get("building:levels"))
                    item = {"id": ident, "points": points, "height": round(height, 2)}
                    if not part or name:
                        item["name"] = name
                    if levels:
                        item["levels"] = levels
                    if part:
                        item["base"] = round(
                            number(tags.get("min_height"))
                            or number(tags.get("building:min_level")) * 3.25,
                            2,
                        )
                    for key, field in (
                        ("building:material", "material"),
                        ("building:colour", "colour"),
                        ("roof:shape", "roof"),
                        ("building", "type"),
                    ):
                        value = tags.get(key)
                        if value and value not in ("flat", "yes"):
                            item[field] = value
                    (parts if part else buildings).append(item)

    buildings = unique(buildings)
    parts = unique(parts)
    outlines = [Polygon(b["points"]).buffer(0) for b in buildings]
    index = STRtree(outlines)
    # process the podium before its crown. a cantilever can overhang another building.
    for part in sorted(parts, key=lambda p: p["base"]):
        if not part["height"] and part.get("levels"):
            part["height"] = round(3.25 * part["levels"], 1)
        point = Polygon(part["points"]).representative_point()
        candidates = index.query(point, predicate="within")
        if len(candidates):
            i = min(candidates, key=lambda i: outlines[i].area)
            parent = buildings[i]
            if parent["height"] and part["base"] > parent["height"] + 4:
                continue
            part["parent"] = parent["id"]
            if part["height"] > parent["height"]:
                parent["height"] = part["height"]
                parent["source"] = "part"
    for item, poly in zip(buildings, outlines):
        if not item["height"]:
            if "levels" in item:
                item.update(height=round(item["levels"] * 3.25, 1), source="levels")
            else:
                item.update(
                    height=5 if poly.area < 90 else 16 if poly.area < 450 else 26,
                    source="estimate",
                )
    parks_index = STRtree([Polygon(p) for p in parks])
    water = rivers(coast)
    below = union_all(water).intersection(AREA)
    print("building heights", Counter(b.get("source", "tag") for b in buildings))
    return {
        "attribution": "© OpenStreetMap contributors, ODbL 1.0. https://www.openstreetmap.org/copyright",
        "origin": ORIGIN,
        "bounds": BOUNDS,
        "roads": connected(roads),
        "buildings": buildings,
        "parks": parks,
        "trees": trees,
        "paths": [
            p
            for p in paths
            if len(parks_index.query(LineString(p), predicate="intersects"))
        ],
        "pedestrian": pedestrian,
        "plazas": plazas,
        "pois": pois,
        "retail": retail,
        "parts": parts,
        "water": [list(w.exterior.coords) for w in water],
        "tunnels": [t for t in tunnels if below.intersects(LineString(t))],
    }


def unique(items):
    # the same ring may be tagged both as a building way and as a multipolygon.
    seen = {}
    for item in sorted(items, key=lambda b: b["id"]):
        key = tuple(sorted(item["points"]))
        if key not in seen:
            seen[key] = item
    return list(seen.values())


if __name__ == "__main__":
    result = collect(sys.argv[1])
    print({k: len(v) for k, v in result.items() if isinstance(v, list)})
    Path(__file__).with_name("midtown.json").write_text(
        json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n"
    )
