"""the open land behind the pavements: lawns, dry earth, scrub, building sites and the tracks of a railway.

what the map does not name has the ground that its city has everywhere, see rest in the table of the city.
"""

import itertools
import json
import math
import random
import tomllib
from collections import defaultdict

import numpy as np
import shapely
import street_set
from area import FIRST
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
VERGES = {"earth": 0, "scrub": 1, "grass": 2, "ballast": 3}
# no ground ends in a line. so many metres inside and outside of its edge it thins out, see verge in deck/open-land.js.
THIN = {"earth": (1.1, 0.35), "scrub": (1.1, 0.35), "grass": (0.5, 0.2), "ballast": (1.1, 0)}
# grass lies on scrub and scrub on earth, and the lower one goes on so far below the upper one. nothing shows between them.
LEVELS, UNDER = {"earth": 0.006, "scrub": 0.01, "grass": 0.014, "ballast": 0.018}, 1.6
# the pavement lies higher than the land behind it. the strip rises to it and goes on over its stones.
PAVEMENT = 0.151
# dry earth leaves this much paving in front of a wall.
APRON = 1.6
# a wider street has shops and buses, and its pavement stays paved.
WIDEST = 12
# so far from the kerb lies the footpath between gardens, see footpath in deck/street-surface.js, and there a trunk can stand
# beside it. every trunk has this body.
FOOTPATH, BESIDE, TRUNK = (1.35, 3.25), (0.75, 3.75), 0.22


def known(city):
    path = city.tables / "street.json"
    return json.loads(path.read_text()).get("land", []) if path.exists() else []


def lay(b, city, trees, run_offs):
    named = known(city)
    if not named:
        city.leafy = shaded(city)
        off_the_footpath(city, trees, run_offs)
        return
    rest = tomllib.loads((city.tables / "styles.toml").read_text()).get("land", {}).get("rest")
    walks = union_all([LineString(p).buffer(1.3, quad_segs=1) for p in (*city.data["paths"], *(p for kind, *p in named if kind == "walk")) if len(p) > 1])
    plazas = union_all([Polygon(p).buffer(0) for p in city.data.get("plazas", [])])
    street = city.asphalt.buffer(BACK, quad_segs=2)
    kept = union_all([street, city.structures, city.lake.buffer(0.6, quad_segs=1), city.lots])
    free, count, grounds = city.extent.difference(union_all([kept, city.parks, plazas, walks])), {}, defaultdict(list)
    # what thins out may lie on a pavement, but not on a road or in a wall.
    clear = city.extent.difference(union_all([city.asphalt.buffer(BACK - 1, quad_segs=2), city.structures, city.lake, city.lots]))
    tracks = MultiLineString([p for kind, *p in named if kind == "rail"]).intersection(free)
    for i, line in enumerate(line for line in get_parts(tracks) if line.length > 3):
        # two tracks that join never lie at one height.
        track(b, line.simplify(0.1), 0.022 + 0.004 * (i % 7))
    if tracks.length:
        thin_out(b, "ballast", tracks.buffer(2.7, cap_style="flat").intersection(free), clear, city.walk)
    for kind, surface in KINDS.items():
        # an empty union is no area, and nothing can cut it.
        shape = union_all([Polygon(p).buffer(0) for what, *p in named if what == kind]).buffer(0).intersection(free).buffer(0)
        free = free.difference(shape).buffer(0)
        if surface in ("earth", "scrub"):
            shape = shape.difference(city.structures.buffer(APRON, quad_segs=1))
        shape = opened(shape, 1.2)
        count[kind] = shape.area
        if surface:
            grounds[surface].append(shape)
        if kind == "site":
            build(b, city, shape, trees, run_offs)
    if rest:
        near = union_all([shape.buffer(APART, quad_segs=1) for shape in (city.structures, walks, plazas)])
        if rest != "grass":
            near = near.union(city.parks.buffer(TENDED, quad_segs=2))
        grounds[rest].append(opened(free.difference(near), WIDE))
        count["rest"] = grounds[rest][-1].area
    grounds["grass"].append(city.parks.difference(kept))
    print("open land in hectares:", {kind: round(area / 1e4, 1) for kind, area in count.items() if area})
    above = Polygon()
    for surface in sorted(grounds, key=LEVELS.get, reverse=True):
        shape = union_all(grounds[surface])
        # what the edges of two outlines leave between them is no strip of paving.
        shape = shape.buffer(0.3, join_style="mitre").buffer(-0.3, join_style="mitre").difference(kept)
        lower = shape.buffer(UNDER, join_style="mitre").intersection(above.buffer(0.4)).difference(kept)
        above = above.union(shape)
        # every ground goes on up to a kerb or to the water. grass also grows up to a wall, and joins the grass on a pavement.
        firm = [city.lots, city.lake.buffer(0.6, quad_segs=1)]
        if surface == "grass":
            city.leafy = leafy(city, shape)
            firm += [city.structures, *(line.buffer(width / 2 + BACK + 0.1, quad_segs=2) for i, (_, width, _, line) in enumerate(city.roads) if i in city.leafy)]
        firm = union_all(firm)
        thin_out(b, surface, shape.union(lower).buffer(0), clear, city.walk, firm)
    off_the_footpath(city, trees, run_offs)


def between_gardens(city, share, enough):
    """the streets with gardens behind most of their pavements. deck/street-look.js gives them grass at the kerb too, where a city has that."""
    found = set()
    for i, (_, width, _, line) in enumerate(city.roads):
        beside = [city.pose(line, s, side * (width / 2 + BACK + 1))[0] for s in np.arange(4, max(line.length - 3, 5), 8) for side in (1, -1)]
        if width < WIDEST and share(*np.array(beside).T).mean() > enough:
            found.add(i)
    return found


def leafy(city, lawn):
    near = lawn.buffer(1, quad_segs=1)
    shapely.prepare(near)
    return between_gardens(city, lambda x, y: shapely.contains_xy(near, x, y), 0.4)


def shaded(city, cell=512, side=96, margin=180, around=9):
    """toronto has no map of its gardens, but the survey of its trees, see ground_cover in scene/massing.py. between gardens they hide a third of the ground."""
    import bpy

    image = bpy.data.images.load(str(city.SOURCE / "cover.webp"))
    wide, high = image.size
    trees = np.array(image.pixels[:]).reshape(high, wide, 4)[::-1, :, 1]
    south, west = (math.floor((edge - margin) / cell) for edge in (city.area.bounds[0], -city.area.bounds[3]))
    sums = np.pad(trees, ((around // 2 + 1, around // 2), (around // 2 + 1, around // 2)), "edge").cumsum(0).cumsum(1)
    # the mean of the fifty metres around each square.
    mean = (sums[around:, around:] - sums[:-around, around:] - sums[around:, :-around] + sums[:-around, :-around]) / around**2

    def share(x, y):
        column, row = (np.floor((metres / cell - first) * side).astype(int) for metres, first in ((x, south), (-y, west)))
        return mean[row.clip(0, high - 1), column.clip(0, wide - 1)]

    return between_gardens(city, share, 0.32)


def off_the_footpath(city, trees, run_offs):
    """the lists know a tree to a metre or two, and the footpath between gardens is ours. so a tree in it moves to the grass beside it."""
    kerb, fences = street_set.Kerbs(city).near, STRtree([line for *_, line in city.barriers])
    streets, half = STRtree([line for *_, line in city.roads]), [width / 2 for _, width, *_ in city.roads]
    around, bodies = defaultdict(list), {}
    for body in (*city.obstacles, *([p["x"], p["z"], 0.2] for p in city.props)):
        around[body[0] // 4, body[1] // 4].append(body)
        bodies.setdefault((body[0], body[1]), body)

    def free(x, z, own):
        p, close = Point(x, -z), (body for i in (-1, 0, 1) for j in (-1, 0, 1) for body in around.get((x // 4 + i, z // 4 + j), ()))
        if any(body is not own and math.hypot(x - body[0], z - body[1]) < body[2] + (1.4 if body[2] == TRUNK else 0.4) for body in close):
            return False
        return not (city.structures.dwithin(p, 0.5) or fences.query(p, predicate="dwithin", distance=0.4).size or street_set.runs_wide(run_offs, p.coords[0], 0.3))

    count, shut = 0, 0
    for tree, foot, out, far in zip(trees, *kerb([(x, -z) for x, z, *_ in trees])):
        if not FOOTPATH[0] - 0.2 < far < FOOTPATH[1] + 0.2:
            continue
        beside = streets.query(Point(foot), predicate="dwithin", distance=WIDEST)
        if not len(beside) or min(beside, key=lambda i: streets.geometries[i].distance(Point(foot)) - half[i]) not in city.leafy:
            continue
        # the races of the first map know its trees, so there a tree rather moves away from the road.
        first = not city.midtown and FIRST[0] <= tree[0] <= FIRST[2] and FIRST[1] <= -tree[1] <= FIRST[3]
        own = bodies.get((tree[0], tree[1]))
        for deep, step in itertools.product(sorted(BESIDE, key=lambda deep: -deep if first else abs(deep - far)), (0, 1.5, -1.5)):
            x, z = city.local(foot + out * deep + np.array([-out[1], out[0]]) * step)
            # round a corner the next kerb is nearer, and nothing stands outside of the city.
            if city.area.contains(Point(x, -z)) and abs(kerb([(x, -z)])[2][0] - deep) < 0.15 and free(x, z, own):
                break
        else:
            shut += 1
            continue
        count += 1
        tree[:2] = x, z
        if own:
            around[own[0] // 4, own[1] // 4].remove(own)
            own[:2] = x, z
            around[x // 4, z // 4].append(own)
    print(count, "trees moved from the footpaths between gardens,", shut, "found no place")


def opened(shape, wide):
    """a ground without the strips that are too narrow for it."""
    return shape.buffer(-wide / 2, join_style="mitre").buffer(wide / 2, join_style="mitre", mitre_limit=2).intersection(shape).simplify(0.2)


def thin_out(b, surface, shape, clear, walk, firm=None):
    """the middle of a ground, and around it two strips that know how far it is to the end of it. it does not thin out along what is firm."""
    kind, height, (wide, outside) = VERGES[surface], LEVELS[surface], THIN[surface]
    for part in get_parts(shape):
        if part.geom_type != "Polygon":
            continue
        # a narrow piece needs a narrow strip, or nothing would be left of it.
        inside = next((w for w in (wide, 0.6) if w <= wide and part.buffer(-w).buffer(w + 0.1).area > 0.9 * part.area), 0.3)
        core = part.buffer(-inside, join_style="mitre", mitre_limit=2)
        if core.is_empty:
            continue
        if surface == "ballast":
            strip(b, core, kind, height, walk, lambda spots: np.ones(len(spots)))
        else:
            b.surface(surface, core, height, 5)
        # one at the core, nought where the last of it lies, and this at the edge between the two strips.
        edge, firmly = outside / (inside + outside), firm and shapely.clip_by_rect(firm, *part.buffer(1).bounds)

        def deep(spots, core=core, edge=edge, firmly=firmly):
            full = shapely.distance(core, spots) < 1e-6
            return np.where(full | shapely.dwithin(firmly, spots, 0.05) if firmly else full, 1, edge)

        strip(b, part.difference(core).intersection(clear), kind, height, walk, deep)
        if outside:
            around = part.buffer(outside, join_style="mitre", mitre_limit=2).difference(part).intersection(clear)
            strip(b, around, kind, height, walk, lambda spots: edge * np.maximum(1 - shapely.distance(part, spots) / outside, 0))


def strip(b, shape, kind, height, walk, deep):
    if shape.is_empty:
        return
    x0, y0, x1, y1 = shape.bounds
    near = shapely.clip_by_rect(walk, x0 - 1, y0 - 1, x1 + 1, y1 + 1)
    shapely.prepare(near)
    corners = np.array(list(b.triangles(shape))).reshape(-1, 2)
    spots = shapely.points(corners)
    shares, high = deep(spots), np.where(shapely.dwithin(near, spots, 0.12), PAVEMENT + 0.002 * kind, height)
    for i in range(0, len(corners), 3):
        three = slice(i, i + 3)
        b.batches["verge"].append((tuple(b.point(p, h) for p, h in zip(corners[three], high[three])), [(kind, share) for share in shares[three]]))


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
