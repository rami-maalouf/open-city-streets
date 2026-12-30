# /// script
# requires-python = ">=3.12"
# dependencies = ["shapely==2.2.0"]
# ///
"""highway shields, advance signs and barriers along the mapped carriageways."""

import json
import re
import sys
from collections import Counter, defaultdict
from itertools import pairwise
from math import atan2, ceil, dist, floor
from pathlib import Path

from bridges import points
from shapely import LineString, Point, STRtree

TILE = 1152
BARRIERS = {"guard_rail": 0, "cable_barrier": 1, "jersey_barrier": 2}
ROUTES = {
    "Queen Elizabeth Way": "QEW",
    "Gardiner Expressway": "Gardiner",
    "Don Valley Parkway": "DVP",
    "Conestoga Parkway": "Conestoga",
    "Red Hill Valley Parkway": "RHVP",
}


def route(name):
    match = re.match(r"Highway (4\d\d|7/8|8)\b", name)
    return match[1] if match else ROUTES.get(name)


def cell(x, z):
    return f"{floor(x / TILE)},{floor(z / TILE)}"


def sign_text(tags):
    # destinations may be duplicated in french or appear both as the
    # intersecting street and as a control city.
    names = []
    for key in ("destination:street", "destination"):
        for name in tags.get(key, "").split(";"):
            name = name.strip()
            if name and name not in names and len(name) <= 34:
                names.append(name)
    ref = tags.get("destination:ref:lang:en") or tags.get("destination:ref", "")
    ref = ref.split(";")[0].strip()
    if not re.fullmatch(r"(\d{1,3}|QEW|DVP)( (North|South|East|West))?", ref):
        ref = ""
    return [ref, *names[:2]] if names or ref else []


def build(cache):
    data = json.loads((cache / "network.json").read_text())
    n, e, s, w = data["core"]
    roads = data["roads"]
    heights = {}
    for i, line, up in json.loads((cache / "bridges.json").read_text()):
        roads[i][4] = line
        heights[i] = up
    lanes = [LineString(points(road)) for road in roads]
    streets = STRtree(lanes)
    junctions, exits, speeds = {}, {}, {}
    mapped = []
    for row in (cache / "corridors.jsonl").open():
        kind, tags, line = json.loads(row)
        if kind == "motorway_junction":
            junctions[tuple(line[0])] = tags.get("ref", "-")
        elif kind == "motorway_link":
            words = sign_text(tags)
            if words:
                exits[tuple(line[0])] = words
        elif kind == "motorway" and tags.get("maxspeed", "").isdigit():
            for p in line:
                speeds[tuple(p)] = int(tags["maxspeed"])
        elif kind in BARRIERS and len(line) > 1:
            mapped.append((BARRIERS[kind], LineString(line)))
    stream, incoming = [], defaultdict(list)
    for i, road in enumerate(roads):
        name, wide, layer, one, _ = road
        number = route(name)
        if not number or not one or wide < 7 or layer < 0:
            continue
        for k, (a, b) in enumerate(pairwise(points(road))):
            length = dist(a, b)
            if length < 0.1:
                continue
            dx, dz = (b[0] - a[0]) / length, (b[1] - a[1]) / length
            piece = (i, k, a, b, length, dx, dz)
            incoming[b].append(piece)
            stream.append(piece)
    squares = defaultdict(dict)
    count = Counter()
    placed = defaultdict(list)

    def clear(x, z, margin, skip=None):
        if max(n - x, e - z, x - s, z - w) < 32:
            return False
        here = Point(x, z)
        return not any(
            r != skip and roads[r][2] >= 0 and lanes[r].distance(here) < roads[r][1] / 2 + margin
            for r in streets.query(here, predicate="dwithin", distance=18 + margin)
        )

    def sign(piece, along, kind, *words):
        i, k, (a, b), _, _, dx, dz = piece
        if roads[i][2] or (i in heights and max(heights[i][k : k + 2]) > 50):
            return False
        large = kind in {"exit", "ahead"}
        offset = roads[i][1] / 2 + (7 if large else 4.3)
        x, z = round(a + dx * along - dz * offset, 1), round(b + dz * along + dx * offset, 1)
        radius = {"speed": 460, "marker": 1200, "exit": 80, "ahead": 140}[kind]
        for u in range(-1, 2):
            for v in range(-1, 2):
                for p, key, head, ax, az in placed.get((floor(x / 1350) + u, floor(z / 1350) + v), ()):
                    same = key == kind and head == words[0] and dx * ax + dz * az > 0
                    if dist((x, z), p) < (radius if same else 38):
                        return False
        if not clear(x, z, 3.3 if large else 2.5 if kind == "marker" else 1.5):
            return False
        placed[floor(x / 1350), floor(z / 1350)].append(((x, z), kind, words[0], dx, dz))
        squares[cell(x, z)].setdefault("signs", []).append([x, z, round(atan2(dx, -dz), 5), kind, *words])
        count[kind] += 1
        return True

    def before(p, lead):
        # follow the actual approach back from the split. stop if the road
        # ends, instead of putting a sign on a neighbouring carriageway.
        if p not in incoming:
            return
        piece = max(incoming[p], key=lambda r: roads[r[0]][1])
        while lead > piece[4]:
            i, _, a, _, length, dx, dz = piece
            lead -= length
            choices = [r for r in incoming[a] if route(roads[r[0]][0]) == route(roads[i][0])]
            if not choices:
                return
            piece = max(choices, key=lambda r: dx * r[5] + dz * r[6])
            if dx * piece[5] + dz * piece[6] < 0.65:
                return
        return piece, piece[4] - lead

    for p, ref in junctions.items():
        if p not in exits:
            continue
        for lead in (105, 150, 210, 270):
            approach = before(p, lead)
            if approach and sign(*approach, "exit", ref, *exits[p]):
                break
        if ref != "-":
            approach = before(p, 1000)
            if approach:
                sign(*approach, "ahead", ref, *exits[p], "1")

    # route markers have the signed direction of the highway. the qew
    # names its ends because the road turns around the head of the lake.
    for piece in stream:
        i, _, a, b, length, dx, dz = piece
        name = roads[i][0]
        number = route(name)
        if number == "QEW":
            along = dx + dz if a[0] < 39000 else -dz
            direction = "Toronto" if along < 0 else "Niagara"
        elif number in {"400", "404", "406", "410", "412", "418", "427", "DVP", "RHVP"}:
            direction = "North" if dx < 0 else "South"
        else:
            direction = "West" if dz > 0 else "East"
        limit = speeds.get(a, speeds.get(b, 0))
        for j in range(max(1, ceil(length / 600))):
            d = min(length * 0.5, 180) + j * 600
            if d >= length:
                continue
            if not sign(piece, d, "marker", number, direction, name.split()[-1]) and 70 <= limit <= 110:
                sign(piece, d, "speed", limit)

    def rail(kind, line):
        if len(line) < 2 or dist(line[0][:2], line[-1][:2]) < 9:
            return
        first = 0
        for k in range(1, len(line)):
            end = k + 1 == len(line)
            if end or k - first >= 38:
                part = line[first : k + 1]
                bits = kind + 4 * (first == 0) + 8 * end
                squares[cell(*part[len(part) // 2][:2])].setdefault("rails", []).append(
                    [bits, *(value for point in part for value in point)]
                )
                count["rails"] += 1
                first = k

    # the safety rails of the survey. skip the parts on a carriageway
    # where the game has a wider road than the source map.
    for kind, line in mapped:
        part = []
        for x, z in line.segmentize(16).coords:
            if clear(x, z, 0.25):
                part.append((round(x, 1), round(z, 1), 0))
            elif part:
                rail(kind, part)
                part = []
        rail(kind, part)

    # protect the inside shoulder on long runs between interchanges. do
    # not run a median through a merge or over a crossing road.
    barriers = STRtree([line for _, line in mapped])
    for i in sorted({r[0] for r in stream}):
        name, width, layer, _, _ = roads[i]
        if layer != 0 or lanes[i].length < 80:
            continue
        path = points(roads[i])
        part = []
        for k, (a, b) in enumerate(pairwise(path)):
            length = dist(a, b)
            if length < 0.2:
                continue
            dx, dz = (b[0] - a[0]) / length, (b[1] - a[1]) / length
            # follow the paved inside shoulder.
            left = width / 2 + 0.64
            steps = ceil(length / 24)
            for j in range(steps + 1):
                if j == 0 and part:
                    continue
                t = j / steps
                x, z = (
                    round(a[0] + t * (b[0] - a[0]) + dz * left, 1),
                    round(a[1] + t * (b[1] - a[1]) - dx * left, 1),
                )
                if not clear(x, z, 0.25, i) or len(
                    barriers.query(Point(x, z), predicate="dwithin", distance=5)
                ):
                    rail(2, part)
                    part = []
                    continue
                up = heights[i][k] * (1 - t) + heights[i][k + 1] * t if i in heights else 0
                part.append((x, z, round(up + 8)))
        rail(2, part)
    print(len(squares), dict(count))
    (cache / "roadside.json").write_text(json.dumps(squares, separators=(",", ":"), ensure_ascii=False))


if __name__ == "__main__":
    build(Path(sys.argv[1]))
