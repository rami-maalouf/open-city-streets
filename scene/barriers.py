"""the fences, walls and hedges that the city has measured, open where people and cars go through.

deck/barriers.js draws each as a row of straight pieces. the simulation knows it as a thin outline.
"""

import json
import math
import tomllib
from collections import defaultdict

import numpy as np
from shapely import LineString, MultiLineString, Point, Polygon, STRtree, clip_by_rect, get_parts, line_merge, union_all

# the height of each kind when nobody has measured it, and how thick it is, in metres.
KINDS = {
    "chain": (1.8, 0.06), "bars": (1.3, 0.06), "planks": (1.8, 0.08), "stone": (0.9, 0.4), "concrete": (1.1, 0.24),
    "brick": (1.3, 0.24), "hedge": (1.1, 0.7),
}  # fmt: skip
# the back of a pavement. what the map has closer to the kerb moves there, see walk in district.py.
BACK = 4.7


def ways_through(city, known):
    """whatever leads through a fence, each with the room that it needs."""
    data = city.data
    for line in [*data["paths"], *data.get("trails", [])]:
        if len(line) > 1:
            yield LineString(line).buffer(1.5, quad_segs=1)
    for line in data.get("aisles") or known.get("aisles", []):
        if len(line) > 1:
            yield LineString(line).buffer(3.2, quad_segs=1)
    for _, line in data.get("rails", []):
        yield LineString(line).buffer(2.4, quad_segs=1)
    for gate in known.get("gates", []):
        yield Point(gate).buffer(2.6, quad_segs=2)


def behind(pavement, line):
    """a line beside a street moves to the back of the pavement."""
    long = line.length
    count = max(2, math.ceil(long / 2) + 1)
    # the corners stay, so a straight wall keeps its shape.
    at = np.unique(np.round([*np.linspace(0, long, count), *(line.project(Point(p)) for p in line.coords)], 3))
    spots = np.array([line.interpolate(s).coords[0] for s in at])
    way = np.gradient(spots, axis=0)
    way /= np.maximum(np.hypot(*way.T), 1e-6)[:, None]
    _, out, away = pavement.kerb(spots)
    near = (away > -3) & (away < BACK) & (np.abs(np.sum(way * out, 1)) < 0.5)
    spots[near] += out[near] * (BACK - away[near])[:, None]
    return LineString(spots).simplify(0.12)


def raise_lines(pavement):
    city = pavement.city
    path = city.tables / "street.json"
    known = json.loads(path.read_text()) if path.exists() else {}
    usual = tomllib.loads((city.tables / "styles.toml").read_text()).get("barriers", {})
    through = STRtree(list(ways_through(city, known)))
    count, lines = defaultdict(float), known.get("lines", [])
    # around a building site goes a fence, where the map has nothing.
    if sites := [Polygon(ring).buffer(-0.5, quad_segs=1) for kind, *ring in known.get("land", []) if kind == "site"]:
        there = union_all([LineString(spots).buffer(4, quad_segs=1) for _, _, *spots in lines if len(spots) > 1])
        edge = union_all(sites).boundary.simplify(0.3).difference(there)
        lines += [["chain", 2, *part.coords] for part in getattr(edge, "geoms", [edge]) if part.length > 6]
    # and where a railway comes to a street, nobody walks in.
    if tracks := [LineString(spots).buffer(4.5, cap_style="flat") for kind, *spots in known.get("land", []) if kind == "rail" and len(spots) > 1]:
        there = union_all([LineString(spots).buffer(3, quad_segs=1) for _, _, *spots in lines if len(spots) > 1])
        edge = city.asphalt.buffer(BACK + 0.2, quad_segs=2).boundary.intersection(union_all(tracks)).difference(there)
        ends = line_merge(MultiLineString([part for part in get_parts(edge) if part.geom_type == "LineString" and part.length]))
        lines += [["chain", 1.8, *part.coords] for part in get_parts(ends) if part.length > 2]
    for kind, height, *spots in lines:
        if kind == "guard" or len(spots) < 2:
            continue
        line = LineString(spots).intersection(city.extent)
        for part in getattr(line, "geoms", [line]):
            if part.geom_type != "LineString" or part.length < 1.5:
                continue
            # nobody says what most fences are made of. a park has iron around it.
            made = kind or ("bars" if city.parks.dwithin(part, 3) else "chain")
            high, thick = KINDS[made]
            part = behind(pavement, part)
            x0, y0, x1, y1 = part.bounds
            box = (x0 - 6, y0 - 6, x1 + 6, y1 + 6)
            closed = [
                clip_by_rect(city.asphalt, *box).buffer(BACK - 0.1, quad_segs=2),
                clip_by_rect(city.structures, *box).buffer(0.1 + thick / 2, quad_segs=1),
            ]
            closed += [clip_by_rect(city.lake, *box), *through.geometries.take(through.query(part, predicate="intersects"))]
            rest = part.difference(union_all(closed))
            for piece in getattr(rest, "geoms", [rest]):
                if piece.length < 1.2:
                    continue
                tall = min(height or usual.get(made, high), 3.2)
                city.barriers.append((made, round(tall, 2), piece.simplify(0.1)))
                count[made] += piece.length
    print("fences and walls:", {kind: round(long) for kind, long in count.items()}, "m in", len(city.barriers), "lines")
    pavement.fences = STRtree([line for *_, line in city.barriers])
