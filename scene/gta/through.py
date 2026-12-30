# /// script
# requires-python = ">=3.12"
# dependencies = ["shapely==2.2.0"]
# ///
"""join the through carriageways across the original downtown district."""

import json
import sys
from itertools import pairwise
from math import dist
from pathlib import Path

import shapely as sh

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scene"))
from gardiner import paths

GARDINER = "Gardiner Expressway"
DVP = "Don Valley Parkway"
DECK = 11.2


def blend(t):
    t = max(0, min(1, t))
    return t * t * (3 - 2 * t)


def lanes(cache, core):
    parts = {GARDINER: [], DVP: []}
    for row in (cache / "roads.jsonl").open():
        if GARDINER not in row and DVP not in row:
            continue
        _, tags, p = json.loads(row)
        name = tags.get("name")
        if name not in parts or tags["highway"] != "motorway":
            continue
        road = sh.LineString(p)
        for segment in sh.get_parts(road.intersection(core)):
            if segment.geom_type == "LineString" and segment.length > 0:
                parts[name].append(segment)
    for name, pieces in parts.items():
        paths = list(sh.get_parts(sh.line_merge(sh.MultiLineString(pieces), directed=True)))
        assert len(paths) == 2, name
        axis = 1 if name == GARDINER else 0
        for road in sorted(paths, key=lambda path: path.coords[0][axis], reverse=True):
            # the two directions on each road are monotone on the same axis.
            # the simulation uses this to find the deck under the car.
            direction = 1 if road.coords[-1][axis] > road.coords[0][axis] else -1
            assert all((b[axis] - a[axis]) * direction > 0 for a, b in pairwise(road.coords))
            title = ("Gardiner E", "Gardiner W") if axis else ("DVP N", "DVP S")
            yield name, title[direction > 0], road


def profile(name, road, streets, widths):
    points = list(road.segmentize(8).coords)
    crossings = [
        road.project(p)
        for line in streets
        if line.crosses(road)
        for p in sh.get_parts(line.intersection(road))
        if p.geom_type == "Point"
    ]
    width = [widths[tuple(round(v, 1) for v in p)] for p in (points[0], points[-1])]
    along = 0
    for i, p in enumerate(points):
        if i:
            along += dist(p, points[i - 1])
        edge = min(along, road.length - along)
        if name == GARDINER:
            # keep the original lake shore ramps, lamps and gantries clear.
            # the through lanes rise above them only over their shared length.
            rise = DECK + 10.5 * blend((edge - 740) / 390)
        else:
            # the city's cross streets are level with the valley floor here.
            # grade the parkway separately at each of the four crossings.
            near = min(abs(along - at) for at in crossings)
            rise = 7.9 * blend((230 - near) / 207)
        end = width[0 if along < road.length / 2 else 1] / 2
        half = end + (5.35 - end) * blend(edge / 155)
        yield [round(p[0], 1), round(p[1], 1), round(0.12 + rise, 2), round(half, 2)]


def shoulders(points, ends, other, buildings):
    # the regional road has a 40 cm median shoulder, two metres outside
    # and its parapet just beyond that. taper both shoulders independently.
    # the wider side of a four-lane to two-lane pair needs more of the median.
    for i, row in enumerate(points):
        end = 0 if i < len(points) / 2 else -1
        reach = blend(1 - dist(row[:2], points[end][:2]) / 145)
        span = sh.LineString([p[:2] for p in points[max(0, i - 1) : i + 2]])
        clear = span.distance(buildings.geometries[buildings.nearest(span)])
        share = 0.5 + 0.08 * (ends[end] - 3) * reach
        median = (span.distance(other) - 0.78) * share
        half = min(row[3], clear - 0.65)
        left = min(half + 0.53 * reach, clear - 0.65, median)
        right = min(half + 2.13 * reach, clear - 0.65)
        row[3:] = [round(left, 2), round(right, 2)]
        assert min(row[3:]) >= 3.5, row
    # taper the kerb over the adjacent sections in both directions.
    for rows in (points, reversed(points)):
        for a, b in pairwise(rows):
            for side in (3, 4):
                b[side] = min(b[side], round(a[side] + 0.045 * dist(a[:2], b[:2]), 2))


def supports(name, points, blocked, ramps, deck):
    # a column starts on the older deck or on empty ground. keep it off
    # the exit ramps and clear of every road that passes underneath.
    last = -100
    along = 0
    for i in range(1, len(points) - 1):
        x, z, y, half, _ = points[i]
        a, b = points[i - 1][:2], points[i + 1][:2]
        along += dist(a, (x, z))
        if along - last < 33:
            continue
        if name == DVP:
            if y > 2.2 and not blocked.query(sh.Point(x, z), predicate="dwithin", distance=2).size:
                yield [i, 0, 0]
                last = along
            continue
        if y < DECK + 2:
            continue
        for offset in (0, half - 1, 1 - half, half + 1, -half - 1):
            k = offset / dist(a, b)
            foot = sh.Point(x - (b[1] - a[1]) * k, z + (b[0] - a[0]) * k)
            if deck.distance(foot) < 5.95 and ramps.distance(foot) > 6.75:
                yield [i, round(offset, 2), DECK]
                last = along
                break


def build(cache):
    district = json.loads((ROOT / "deck/district.json").read_text())
    city = json.loads((ROOT / "scene/toronto.json").read_text())
    streets = [sh.LineString(street["points"]) for street in district["roads"]]
    blocked = sh.STRtree([line.buffer(road["width"] / 2) for line, road in zip(streets, district["roads"])])
    buildings = sh.STRtree(
        [
            sh.Polygon([(x, -z) for x, z in house["points"]])
            for house in city["buildings"]
            if house["height"] > DECK and len(house["points"]) >= 3
        ]
    )
    ramps = sh.MultiLineString([[p[:2] for p in path] for path in paths(city)])
    deck = sh.MultiLineString([[(x, -z) for x, z in path] for path in city["elevated"]])
    core = sh.box(*district["bounds"])
    widths = {}
    for name, width, _, one, line in json.loads((cache / "network.json").read_text())["roads"]:
        if name in (GARDINER, DVP) and one:
            for p in (line[:2], line[-2:]):
                if core.boundary.distance(sh.Point(p)) == 0:
                    widths[tuple(p)] = width
    rows = []
    directions = list(lanes(cache, core))
    for name, label, road in directions:
        points = list(profile(name, road, streets, widths))
        ends = [round((2 * p[3] - 1.8) / 3.5) for p in (points[0], points[-1])]
        opposite = next(line for route, title, line in directions if name == route and title != label)
        shoulders(points, ends, opposite, buildings)
        piers = list(supports(name, points, blocked, ramps, deck))
        rows.append({"name": name, "label": label, "points": points, "ends": ends, "piers": piers})
        print(label, round(road.length), "metres", points[0], points[-1])

    header = "// generated by scene/gta/through.py from © OpenStreetMap contributors, ODbL 1.0\n"
    lines = [header, "pub const LANES: [&[[f32; 4]]; 4] = [\n"]
    for row in rows:
        lines.append("    &[\n")
        for sample in row["points"]:
            lines.append("        " + str(sample[:4]) + ",\n")
        lines.append("    ],\n")
    lines.append("];\npub const RIGHT: [&[f32]; 4] = [\n")
    for row in rows:
        lines.append("    &[\n")
        widths = [p[4] for p in row["points"]]
        for i in range(0, len(widths), 12):
            lines.append("        " + ", ".join(map(str, widths[i : i + 12])) + ",\n")
        lines.append("    ],\n")
    (ROOT / "logic/src/through.rs").write_text("".join(lines) + "];\n")
    js = "export const through = " + json.dumps(rows, separators=(",", ":")) + ";\n"
    (ROOT / "deck/gta/through.js").write_text(header + js)


if __name__ == "__main__":
    build(Path(sys.argv[1]))
