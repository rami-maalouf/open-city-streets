# /// script
# requires-python = ">=3.12"
# dependencies = ["osmium==4.2.0", "shapely==2.2.0", "numpy==2.5.5"]
# ///
"""what stands beside the highway to the mountains: rails, fences, masts and signs. and the single models out there.

usage: roadside.py <alberta.osm.pbf>     run it after build.py, because all of it stands beside the roads of the game.

rails, masts, speed signs, exits and their names come from openstreetmap. the fence of the right of way is only mapped
in places, and nobody has mapped the green signs. so the fence runs along the road at one distance, and the signs stand
where alberta sets them before each mapped exit.
"""

import gzip
import json
import sys
from collections import defaultdict
from itertools import pairwise
from math import atan2, dist, hypot
from pathlib import Path

import osmium
from avenue import TOWN, avenue
from coordinates import CITY, EAST, LAT, LON, SOUTH, VALLEY
from shapely import LineString, Point, STRtree, unary_union

ROOT = Path(__file__).parent
HIGHWAY = "Trans-Canada Highway"
# the fields begin here, west of the last streets of the city.
OPEN = 11500
# the national park begins at its gate. its exits have names and no numbers, and a high fence keeps the animals off.
PARK = 94000
# the strips of the valley are cut into these squares, see ../../editions/strips.mjs.
CELL = 1152
# the paved shoulders beside the mapped width of the highway, see roads.js.
LEFT, RIGHT = 0.4, 2.0
RAILS = {"guard_rail": 0, "cable_barrier": 1, "jersey_barrier": 2}


def local(lat, lon):
    return (LAT - lat) * SOUTH, (LON - lon) * EAST


def read(source):
    south, north = LAT - CITY[2] / SOUTH, LAT - CITY[0] / SOUTH
    west, east = LON - VALLEY[3] / EAST, LON - OPEN / EAST
    keys = osmium.filter.KeyFilter("highway", "barrier", "power", "waterway", "traffic_sign", "natural", "amenity")
    nodes, ways = [], []
    for item in osmium.FileProcessor(source).with_locations("flex_mem").with_filter(keys):
        tags = dict(item.tags)
        if item.is_node():
            lat, lon = item.location.lat, item.location.lon
            if not (south < lat < north and west < lon < east):
                continue
            x, z = local(lat, lon)
            town = TOWN[0] < x < TOWN[2] and TOWN[1] < z < TOWN[3]
            if tags.get("highway") == "motorway_junction" or "maxspeed" in tags.get("traffic_sign", "") or (town and (tags.get("natural") == "tree" or tags.get("amenity") == "bench")):
                nodes.append((tags, (x, z)))
        elif item.is_way():
            if not (tags.get("barrier") in (*RAILS, "fence", "wire_fence") or tags.get("power") in ("line", "minor_line") or tags.get("highway") == "motorway_link" or tags.get("waterway") in ("river", "stream")):
                continue
            path = [local(node.lat, node.lon) for node in item.nodes if node.location.valid()]
            if len(path) > 1 and any(west < LON - z / EAST < east and south < LAT - x / SOUTH < north for x, z in path):
                ways.append((tags, path))
    return nodes, ways


class Course:
    """one of the two roads of the highway as a single line. a place on it is the distance from its start."""

    def __init__(self, roads, west):
        mine = [list(zip(r[4][::2], r[4][1::2])) for r in roads if r[0] == HIGHWAY and r[3] and (r[4][-1] > r[4][1]) == west]
        starts = defaultdict(list)
        for path in mine:
            starts[path[0]].append(path)
        # the longest way to the end of the road, from the last piece back to the first. so the lanes that only lead
        # to the booths of the park are left out.
        far, onward = {}, {}
        for path in sorted(mine, key=lambda p: p[0][1], reverse=west):
            (a, b), (c, d) = path[-2:]
            ahead = [p for p in starts[path[-1]] if (c - a) * (p[1][0] - c) + (d - b) * (p[1][1] - d) > 0.7 * dist((a, b), (c, d)) * dist(*p[:2])]
            onward[id(path)] = max(ahead, key=lambda p: far[id(p)], default=None)
            far[id(path)] = LineString(path).length + far.get(id(onward[id(path)]), 0)
        path = max(mine, key=lambda p: far[id(p)])
        line = path[:1]
        while path:
            line += path[1:]
            path = onward[id(path)]
        self.line = LineString(line)

    def at(self, s):
        """a place on the road and the direction of travel there."""
        a, b = (self.line.interpolate(max(0, min(self.line.length, s + d))) for d in (-6, 6))
        p, long = self.line.interpolate(s), dist((a.x, a.y), (b.x, b.y))
        return p.x, p.y, (b.x - a.x) / long, (b.y - a.y) / long

    def beside(self, s, right):
        """a place on the right of the road, and the heading of a driver who comes to it."""
        x, z, dx, dz = self.at(s)
        return round(x - dz * right, 1), round(z + dx * right, 1), round(atan2(dx, -dz), 3)


def exits(course, nodes, ways):
    """each exit with its number, where its ramp begins, and what the map says about the place behind it. in the park
    a dash stands for the number."""
    links = {path[0]: tags for tags, path in ways if tags.get("highway") == "motorway_link"}
    found = []
    for tags, place in nodes:
        known = "ref" in tags or place[1] > PARK
        if tags.get("highway") != "motorway_junction" or not known or course.line.distance(Point(place)) > 4:
            continue
        link = links.get(place, {})
        names = [name.replace(" Des ", " des ") for key in ("destination:street", "destination") for name in link.get(key, "").split(";") if name]
        if names == ["Norquay Road"]:
            names = ["Banff", *names]
        found.append((course.line.project(Point(place)), tags.get("ref", "-"), link.get("destination:ref", ""), names[: 2 if "ref" in tags else 3]))
    return sorted(found)


# places that the green signs count down to, by the exit of the highway at which they lie, and the way from there.
AHEAD = {
    True: [("Canmore", "89", 1.5), ("Banff", "Banff Avenue", 4.6), ("Lake Louise", "Sunshine", 48)],
    False: [("Canmore", "89", 1.5), ("Calgary", "172", 14)],
}
# the map does not know what lies behind these exits.
KNOWN = {"137": ["Bear Hill Road"], "124": ["Morley Road"], "114A": ["Exshaw"], "156": ["Jumping Pound Road"], "91": ["Canmore"], "1A": ["Bow Valley Parkway"]}


def signs(course, westbound, nodes, ways):
    board = 11.5
    out, found = [], exits(course, nodes, ways)
    where = {names[0] if ref == "-" and names else ref: s for s, ref, _, names in found}
    clear = []

    def put(s, right, *what):
        if all(abs(s - other) > 70 for other in clear) and 0 < s < course.line.length:
            clear.append(s)
            out.append([*course.beside(s, right), *what])

    for k, (s, ref, route, names) in enumerate(found):
        names = names or KNOWN.get(route if ref == "-" else ref, [])
        before = found[k - 1][0] if k else -1e9
        # the exit itself, and the sign at the tip between the ramp and the road.
        put(s - 30, board, "exit", ref, route, *names)
        out.append([*course.beside(s + 95, 9.2), "gore", ref])
        for far in (2000, 1000):
            if s - far > before + 500:
                put(s - far, board, "ahead", ref, route, *names, far // 1000)
    for k, (s, *_) in enumerate(found):
        after = found[k + 1][0] if k + 1 < len(found) else course.line.length
        if after - s < 3600:
            continue
        put(s + 1250, 9.6, "route", "West" if westbound else "East")
        rows = [[name, round((where[exit_] + 1000 * more - s - 1500) / 1000)] for name, exit_, more in AHEAD[westbound] if exit_ in where and where[exit_] > s + 4000]
        if rows:
            put(s + 1500, board, "far", *sum(rows, []))
    for tags, place in nodes:
        limit = tags.get("maxspeed", "")
        s = course.line.project(Point(place))
        x, z, dx, dz = course.at(s)
        right = (place[1] - z) * dx - (place[0] - x) * dz
        if limit.isdigit() and 3 < right < 20:
            put(s, 9.4, "speed", int(limit))
    for tags, path in ways:
        name = tags.get("name")
        if "waterway" not in tags or not name:
            continue
        hit = course.line.intersection(LineString(path))
        for point in getattr(hit, "geoms", [hit]):
            if point.geom_type == "Point":
                put(course.line.project(point) - 110, 9.6, "water", name)
    return out


def rails(ways, roads):
    """a rail stands beside the shoulder, and has its road on the left. the map draws some of them closer to the
    lanes than the shoulder is wide."""
    main = [r for r in roads if r[1] > 7 and r[2] >= 0]
    pieces, owner = [], []
    for road in main:
        path = list(zip(road[4][::2], road[4][1::2]))
        for k, (a, b) in enumerate(pairwise(path)):
            if a != b:
                pieces.append(LineString((a, b)))
                owner.append((road, k))
    tree, out = STRtree(pieces), []
    for tags, path in ways:
        kind = RAILS.get(tags.get("barrier"))
        if kind is None:
            continue
        line, moved, left = LineString(path).segmentize(16), [], 0
        ahead = [*line.coords[1:], line.coords[-1]]
        for (x, z), (u, v), (p, q) in zip(line.coords, ahead, [line.coords[0], *line.coords]):
            lift, best = 0, 9
            for i in tree.query(Point(x, z).buffer(9)):
                (a, b), (c, d) = pieces[i].coords
                road, k = owner[i]
                long = dist((a, b), (c, d))
                dx, dz = (c - a) / long, (d - b) / long
                t = max(0, min(long, (x - a) * dx + (z - b) * dz))
                far, right = hypot(x - a - t * dx, z - b - t * dz), (z - b) * dx - (x - a) * dz
                wide = road[1] / 2 + 0.55
                if road[0] == HIGHWAY and road[3]:
                    wide += RIGHT if right > 0 else LEFT
                if far < wide and 0 < t < long:
                    push = (wide - far) * (1 if right > 0 else -1)
                    x, z = x - dz * push, z + dx * push
                if far < best:
                    best = far
                    left_here = (u - p) * (b + t * dz - z) - (v - q) * (a + t * dx - x)
                if far < 14 and len(road) > 5:
                    lift = max(lift, road[5][k] + t / long * (road[5][k + 1] - road[5][k]))
            if best < 9:
                left += 1 if left_here < 0 else -1
            moved.append((round(x, 1), round(z, 1), round(lift)))
        if left < 0:
            moved.reverse()
        if LineString([p[:2] for p in moved]).length > 6:
            out.append((kind, moved))
    return out


def fences(ways, roads, courses):
    """the wire along the edge of the right of way, wherever no other road comes close. in the park it is high."""
    mapped = [LineString(path) for tags, path in ways if tags.get("barrier") in ("fence", "wire_fence")]
    out = [line for line in mapped if any(course.line.distance(line) < 260 for course in courses)]
    others = unary_union([LineString(list(zip(r[4][::2], r[4][1::2]))).buffer(r[1] / 2 + 16) for r in roads if r[0] != HIGHWAY and max(r[4][1::2]) > OPEN and len(r[4]) > 3])
    known = unary_union([line.buffer(30) for line in out])
    middle = unary_union([course.line.buffer(33) for course in courses])
    for course in courses:
        side = course.line.simplify(1).offset_curve(37).simplify(0.8)
        side = side.difference(middle).difference(others).difference(known)
        for piece in getattr(side, "geoms", [side]):
            # canmore and the towns before it have no pasture beside the road.
            if piece.length > 120 and not 82000 < piece.centroid.y < PARK:
                out.append(piece)
    return [(int(line.centroid.y > PARK), [(round(x, 1), round(z, 1)) for x, z in line.simplify(0.4).coords]) for line in out]


def masts(ways, courses, roads):
    near = STRtree([LineString(list(zip(r[4][::2], r[4][1::2]))) for r in roads if max(r[4][1::2]) > OPEN])
    out = []
    for tags, path in ways:
        kind = {"line": 0, "minor_line": 1}.get(tags.get("power"))
        reach = [1500, 500][kind] if kind is not None else 0
        line = LineString(path)
        if not reach or min(course.line.distance(line) for course in courses) > reach:
            continue
        run = []
        for x, z in path:
            if min(course.line.distance(Point(x, z)) for course in courses) < reach:
                # no mast stands in a road. its wires go on to the next one.
                free = not len(near.query(Point(x, z).buffer(6), predicate="intersects"))
                run.append((round(x, 1), round(z, 1), int(free)))
            elif run:
                out.append((kind, run))
                run = []
        if run:
            out.append((kind, run))
    return [(kind, run) for kind, run in out if len(run) > 1]


def cell(x, z):
    return f"{int(x // CELL)},{int((z - CITY[3]) // CELL)}"


def cut(cells, name, things, long):
    """share the lines out among the squares. a piece belongs to the square of its middle, and is this long at most.

    its first number says what it is: 4 more for a piece that begins the line, and 8 more for one that ends it.
    """
    for kind, path in things:
        first = 0
        for k in range(1, len(path)):
            ends = k == len(path) - 1
            if ends or k - first >= long or cell(*path[k - 1][:2]) != cell(*path[k][:2]):
                run = path[first : k + 1]
                what = kind + 4 * (first == 0) + 8 * ends
                cells[cell(*run[len(run) // 2][:2])].setdefault(name, []).append([what, *(v for p in run for v in p)])
                first = k


def build(source):
    world = json.loads(gzip.open(ROOT / "world.json.gz").read())
    roads = world["roads"]
    nodes, ways = read(source)
    courses = [Course(roads, True), Course(roads, False)]
    print("highway", [round(course.line.length) for course in courses], flush=True)
    cells = defaultdict(dict)
    cut(cells, "rails", rails(ways, roads), 40)
    cut(cells, "fences", fences(ways, roads, courses), 40)
    cut(cells, "masts", masts(ways, courses, roads), 12)
    for course, westbound in zip(courses, (True, False)):
        for sign in signs(course, westbound, nodes, ways):
            if sign[1] > OPEN:
                cells[cell(*sign[:2])].setdefault("signs", []).append(sign)
    for name, about in [*world["models"], ["avenue", avenue(nodes, world)]]:
        cells[cell(*about["at"])].setdefault("models", []).append([name, about])
    raw = json.dumps(dict(sorted(cells.items())), separators=(",", ":"), ensure_ascii=False).encode()
    (ROOT / "roadside.json.gz").write_bytes(gzip.compress(raw, 9, mtime=0))
    for name in ("rails", "fences", "masts", "signs", "models"):
        print(name, sum(len(c.get(name, [])) for c in cells.values()))


if __name__ == "__main__":
    build(sys.argv[1])
