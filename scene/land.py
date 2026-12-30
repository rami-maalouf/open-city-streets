"""the open land behind the pavements: lawns, dry earth, scrub, building sites and the tracks of a railway.

what the map does not name has the ground that its city has everywhere, see rest in the table of the city.
"""

import itertools
import json
import math
import random
import tomllib

import numpy as np
import street_set
from parking import SEEN
from shapely import (
    LineString,
    MultiLineString,
    Point,
    Polygon,
    STRtree,
    get_parts,
    union_all,
)

# the surface of each kind. where two overlap the first one counts, and what is paved keeps its paving.
KINDS = {"site": "earth", "square": None, "green": "grass", "scrub": "scrub", "earth": "earth", "paved": None, "lawn": "grass"}
# from the kerb to the back of the pavement.
BACK = 4.85
# ground that nobody named starts this far from a wall and from a way, and it is nowhere narrower than this.
# nobody leaves dry earth beside a garden, so that stays further away from one.
APART, WIDE, TENDED = 3.5, 10, 24


def known(city):
    path = city.tables / "street.json"
    return json.loads(path.read_text()).get("land", []) if path.exists() else []


def lay(b, city, trees, run_offs):
    named = known(city)
    if not named:
        return
    rest = tomllib.loads((city.tables / "styles.toml").read_text()).get("land", {}).get("rest")
    walks = union_all([LineString(p).buffer(1.3, quad_segs=1) for p in (*city.data["paths"], *(p for kind, *p in named if kind == "walk")) if len(p) > 1])
    plazas = union_all([Polygon(p).buffer(0) for p in city.data.get("plazas", [])])
    kept = union_all([city.asphalt.buffer(BACK, quad_segs=2), city.structures, city.lake.buffer(0.6, quad_segs=1), city.parks, city.lots, plazas, walks])
    free, count = city.extent.difference(kept), {}
    tracks = MultiLineString([p for kind, *p in named if kind == "rail"]).intersection(free)
    for i, line in enumerate(line for line in get_parts(tracks) if line.length > 3):
        # two tracks that join never lie at one height.
        track(b, line.simplify(0.1), 0.02 + 0.004 * (i % 7))
    for kind, surface in KINDS.items():
        # an empty union is no area, and nothing can cut it.
        shape = union_all([Polygon(p).buffer(0) for what, *p in named if what == kind]).buffer(0).intersection(free).buffer(0)
        free = free.difference(shape).buffer(0)
        count[kind] = draw(b, surface, shape, 1.2)
        if kind == "site":
            build(b, city, shape, trees, run_offs)
    if rest:
        near = union_all([shape.buffer(APART, quad_segs=1) for shape in (city.structures, walks, plazas)])
        if rest != "grass":
            near = near.union(city.parks.buffer(TENDED, quad_segs=2))
        count["rest"] = draw(b, rest, free.difference(near), WIDE)
    print("open land in hectares:", {kind: round(area / 1e4, 1) for kind, area in count.items() if area})


def draw(b, surface, shape, wide):
    """one kind of ground, without the strips that are too narrow for it."""
    shape = shape.buffer(-wide / 2, join_style="mitre").buffer(wide / 2, join_style="mitre", mitre_limit=2).intersection(shape).simplify(0.2)
    if surface:
        b.surface(surface, shape, 0.006, 5)
        return shape.area
    return 0


def track(b, line, height, wide=3.4, long=2.6):
    """stones, sleepers and rails: one picture of so many metres, again and again along a line. see deck/open-land.js."""
    spots = np.array(line.coords)
    steps = np.diff(spots, axis=0)
    metres = np.hypot(*steps.T)
    ways = steps / metres[:, None]
    # both pieces at a bend end on the same line across it.
    turns = np.vstack([ways[:1], ways[:-1] + ways[1:], ways[-1:]])
    turns /= np.hypot(*turns.T)[:, None]
    side = np.column_stack([turns[:, 1], -turns[:, 0]]) * wide / 2
    along = np.concatenate([[0], np.cumsum(metres)]) / long
    for i in range(len(steps)):
        j, start, end = i + 1, along[i] % 1, along[i] % 1 + metres[i] / long
        corners = [b.point(p, height) for p in (spots[i] - side[i], spots[i] + side[i], spots[j] + side[j], spots[j] - side[j])]
        b.quad("track", *corners, uv=[(start, 0), (start, 1), (end, 1), (end, 0)])


def build(b, city, sites, trees, run_offs):
    """heaps of earth and the cabins of the workers, where a driver sees them."""
    rng, streets = random.Random(41), STRtree([line for *_, line in city.roads])
    things = [Point(x, -z) for x, z, *_ in trees]
    for site in get_parts(sites.buffer(-6)):
        x0, y0, x1, y1 = site.bounds if site.area > 120 else (0, 0, 0, 0)
        for _ in range(int(site.area / 700)):
            p, cabin = Point(rng.uniform(x0, x1), rng.uniform(y0, y1)), rng.random() < 0.3
            wide = 3.4 if cabin else rng.uniform(2.2, 4.6)
            if not site.contains(p) or not streets.query(p, predicate="dwithin", distance=SEEN).size or street_set.runs_wide(run_offs, (p.x, p.y), wide):
                continue
            if any(p.dwithin(other, wide + 3) for other in things):
                continue
            things.append(p)
            if cabin:
                turn = rng.uniform(0, math.tau)
                for floor in range(rng.choice((1, 1, 2))):
                    stack(b, b.point((p.x, p.y), 2.7 * floor), turn)
                for d in (-1.85, 0, 1.85):
                    b.add_obstacle(b.point((p.x, p.y)) + b.radial(turn) * d, 1.2)
            else:
                heap(b, b.point((p.x, p.y)), wide, rng)
                b.add_obstacle(b.point((p.x, p.y)), round(wide * 0.8, 1))


def heap(b, middle, wide, rng, sides=11):
    """what a digger left. each ring has its own bumps, and the top is flat."""
    rings = []
    for share, high in ((1, -0.05), (0.72, 0.21), (0.36, 0.44), (0.1, 0.5)):
        rings.append([middle + b.radial(math.tau * i / sides) * (wide * share * rng.uniform(0.88, 1.12)) + b.up * (wide * high * rng.uniform(0.9, 1.1)) for i in range(sides)])
    for low, top in itertools.pairwise(rings):
        for i in range(sides):
            j = (i + 1) % sides
            b.quad("earth", low[i], low[j], top[j], top[i], 3)
    for i in range(1, sides - 1):
        b.batches["earth"].append(((rings[-1][0], rings[-1][i], rings[-1][i + 1]), [(0, 0), (1, 0), (1, 1)]))


def stack(b, base, turn):
    """one cabin: white walls, a blue edge, two windows on each long side and a door at one end."""
    along, across = b.radial(turn), b.radial(turn + math.tau / 4)
    b.box("ivory", base + b.up * 1.33, 6, 2.4, 2.6, turn)
    b.box("navy", base + b.up * 2.56, 6.06, 2.46, 0.2, turn)
    for side in (-1, 1):
        for d in (-1.5, 1.4):
            b.box("dark", base + along * d + across * (1.2 * side) + b.up * 1.55, 1.3, 0.05, 0.95, turn)
    b.box("navy", base + along * 3 + b.up * 1.08, 0.05, 0.9, 2, turn)
