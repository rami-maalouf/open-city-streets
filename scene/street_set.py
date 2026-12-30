"""dress the pavements: what the city has measured, and what gathers in front of the shops.

a pavement has three strips. bins, hydrants, racks and boxes stand beside the kerb. tables, chairs
and boards stand at the houses. nothing stands between them, because people walk there. and
nothing stands where a car runs wide in a race, see run-offs.mjs.
"""

import json
import math
import random
import subprocess
import tomllib
from collections import defaultdict

import numpy as np
from barriers import raise_lines
from footways import stripes
from park_set import BESIDE, furnish, in_park
from shapely import LineString, STRtree, contains_xy, linestrings, points, prepare

# how far a thing reaches from its middle across the pavement, in metres.
ROOM = {
    "bin": 0.4, "hydrant": 0.2, "bench": 0.32, "rack": 0.2, "bike": 0.3, "moped": 0.5, "newsbox": 0.3, "postbox": 0.35,
    "planter": 0.5, "table": 0.42, "chair": 0.3, "board": 0.3, "cart": 0.5, "meter": 0.1, "shelter": 0.6, "generator": 0.52,
    "crates": 0.36,
}  # fmt: skip
# how far a long one reaches along it.
LONG = {"bench": 0.9, "cart": 1, "shelter": 2.1, "generator": 1.1, "crates": 0.62}
# what only some shops bring out. anything else in the mix of a city may stand in front of all of them.
TRADES = {"tables": ("cafe", "cakes"), "crates": ("fruit", "greens"), "pots": ("plants",)}
# no car can knock these down. each is some discs: along, away from the kerb, and the radius.
SOLID = {
    "shelter": [(-1.88, -0.42, 0.06), (-1.88, 0.44, 0.06), (1.84, -0.3, 0.2), (1.84, 0.3, 0.2), (0, 0.44, 0.06)],
    "generator": [(-0.6, 0, 0.5), (0, 0, 0.5), (0.6, 0, 0.5)],
}
# people walk between these distances from the kerb, see footways.py.
WALK = (1.31, 3.1)
# where a thing of the kerb has its middle.
KERB = {"hydrant": 0.75, "rack": 0.85, "bike": 0.85, "bin": 0.85, "newsbox": 0.8, "postbox": 0.85, "planter": 0.78, "bench": 0.9, "meter": 0.5, "moped": 0.75, "cart": 0.78, "shelter": 0.7, "generator": 0.72}  # fmt: skip


def run_offs(city):
    """the ground that a racing car may need outside of a bend, as a tree. the router of the game finds the courses."""
    found = subprocess.run(
        ["bun", city.checkout / "scene/run-offs.mjs", city.town],
        input=json.dumps(city.streets()), stdout=subprocess.PIPE, text=True, check=True,
    )  # fmt: skip
    # the game counts to the west, and this map to the east.
    return STRtree([LineString([(x, -z) for x, z in way]).buffer(reach, single_sided=True) for way, reach in json.loads(found.stdout)])


def runs_wide(run_offs, p, room):
    """whether a car that runs wide would meet a thing here."""
    return run_offs.query(points(p), predicate="dwithin", distance=room).size > 0


class Kerbs:
    """the edges of all streets of a map."""

    def __init__(self, city):
        self.asphalt = city.asphalt
        lines = [np.asarray(ring.coords) for part in city.parts(city.asphalt) for ring in (part.exterior, *part.interiors)]
        self.a = np.concatenate([line[:-1] for line in lines])
        self.b = np.concatenate([line[1:] for line in lines])
        keep = np.hypot(*(self.b - self.a).T) > 0.05
        self.a, self.b = self.a[keep], self.b[keep]
        self.tree = STRtree(linestrings(np.stack([self.a, self.b], 1)))

    def near(self, spots):
        """the closest kerb of many places at once: a point of it, the way from there to the houses, and how far. in the road that is below nought."""
        spots = np.asarray(spots, float).reshape(-1, 2)
        near = self.tree.nearest(points(spots))
        a, way = self.a[near], self.b[near] - self.a[near]
        t = np.clip(np.sum((spots - a) * way, 1) / np.sum(way * way, 1), 0, 1)
        foot = a + way * t[:, None]
        out = np.stack([-way[:, 1], way[:, 0]], 1) / np.hypot(*way.T)[:, None]
        # the road lies on one side of its edge.
        probe = foot + out * 0.3
        out[contains_xy(self.asphalt, *probe.T)] *= -1
        return foot, out, np.sum((spots - foot) * out, 1)


class Pavement:
    """what stands beside the kerbs of a map already."""

    def __init__(self, city, run_offs):
        self.city, self.run_offs = city, run_offs
        self.kerb = Kerbs(city).near
        self.crossings = STRtree([zebra(*stripe) for stripe in stripes()])
        self.taken = defaultdict(list)
        self.fences = STRtree([])
        for shape in (city.walk, city.asphalt, city.structures):
            prepare(shape)
        for x, z, r in city.obstacles:
            self.take(x, -z, r)
        for p in city.props:
            self.take(p["x"], -p["z"], 0.25)
        for x, z, *_ in city.planted:
            self.take(x, -z, 0.35)

    def take(self, x, y, room):
        self.taken[int(x // 4), int(y // 4)].append((x, y, room))

    def clear(self, x, y, room, apart=0.25):
        """nothing else stands here."""
        around = (self.taken.get((int(x // 4) + i, int(y // 4) + j), ()) for i in (-1, 0, 1) for j in (-1, 0, 1))
        return all(math.hypot(x - u, y - v) >= room + r + apart for things in around for u, v, r in things)

    def free(self, x, y, room, apart=0.25):
        if not contains_xy(self.city.walk, x, y) or not self.clear(x, y, room, apart):
            return False
        spot = points(x, y)
        if self.fences.query(spot, predicate="dwithin", distance=room + 0.2).size:
            return False
        return not (self.city.structures.dwithin(spot, room) or self.crossings.query(spot, predicate="dwithin", distance=room + 1.1).size)

    def put(self, kind, x, y, angle, apart=0.25):
        """whether it stands there now, or None without room. in a run-off its place stays empty, so all others keep theirs."""
        room, long = ROOM[kind], LONG.get(kind, 0)
        out, way = (math.cos(angle), math.sin(angle)), (math.sin(angle), -math.cos(angle))
        reach = max(0, long - room)
        body = [(x + way[0] * s, y + way[1] * s) for s in ((-reach, 0, reach) if reach else (0,))]
        if not all(self.free(*spot, room, apart) for spot in body):
            return None
        # around a corner the other kerb may be too close, or the walk of the people.
        _, _, away = self.kerb([(x, y)])
        if away[0] - room < 0.08 or away[0] + room > WALK[0] and away[0] - room < WALK[1]:
            return None
        for spot in body:
            self.take(*spot, room)
        if runs_wide(self.run_offs, (x, y), max(long, room)):
            return False
        self.city.prop(kind, (x, y), angle)
        for a, o, r in SOLID.get(kind, ()):
            self.city.add_obstacle((x + way[0] * a + out[0] * o, y + way[1] * a + out[1] * o), r)
        return True


def surveyed(pavement, folder, styles, rng):
    """move what the city has measured to its strip. what has no pavement close by is left out, or it stands in a park."""
    path = folder / "street.json"
    if not path.exists():
        return furnish(pavement, [], rng)
    known = json.loads(path.read_text())
    rows = np.array(known["things"], float).reshape(-1, 3)
    foot, out, away = pavement.kerb(rows[:, :2])
    green, parks = in_park(pavement, rows[:, :2]), []
    raise_flags(pavement, rows[rows[:, 2] == known["kinds"].index("flag"), :2], styles.get("flags", ["nations"]), rng)
    for (x, y, k), q, n, far, inside in zip(rows, foot, out, away, green):
        kind = known["kinds"][int(k)]
        if inside and kind in BESIDE:
            parks.append((kind, x, y))
            continue
        if kind in ("bikes", "flag") or abs(far) > 14:
            continue
        angle = math.atan2(n[1], n[0])
        # the lists of some cities name the address, so the point lies in the house.
        along = q + n * KERB[kind]
        way = np.array([-n[1], n[0]])
        for step in (0, 1.2, -1.2, 2.4, -2.4, 3.8, -3.8):
            spot = along + way * step
            stands = pavement.put(kind, *spot, angle + (math.pi if kind == "bench" and rng.random() < 0.6 else 0))
            if stands is None:
                continue
            if kind == "rack" and rng.random() < 0.4:
                turn = rng.uniform(-0.1, 0.1)
                if stands:
                    pavement.city.prop("bike", tuple(spot - n * 0.2), angle + turn)
            break
    furnish(pavement, parks, rng)


def raise_flags(pavement, spots, own, rng):
    """the flagpoles of the survey, each with a flag of its city. a long row of them has the flags of the world, see deck/flags.js."""
    if not len(spots):
        return
    _, _, away = pavement.kerb(spots)
    for p, far in zip(spots, away):
        row = np.hypot(*(spots - p).T) < 40
        # not in a house, in the road or on the way of the people.
        if far < 0.4 or WALK[0] - 0.2 < far < WALK[1] + 0.2 or not pavement.clear(*p, 0.15, 0.1) or pavement.city.structures.dwithin(points(p), 0.4):
            continue
        if runs_wide(pavement.run_offs, p, 0.15):
            continue
        pavement.city.prop("lamp", tuple(p), 0, look="flag", sign="nations" if row.sum() > 9 else rng.choice(own))
        pavement.take(*p, 0.15)


def vents(pavement, wants, rng):
    """the striped pipes that lead steam away over the heads of the people, see deck/steam.js. now and then one stands at the kerb."""
    for name, width, _, line in pavement.city.roads:
        if name not in wants["streets"]:
            continue
        for s in np.arange(rng.random() * wants["every"], line.length, wants["every"]):
            for step in (0, 3, -3, 6, -6):
                p, _ = pavement.city.pose(line, min(max(0, s + step), line.length), rng.choice((1, -1)) * (width / 2 + 0.78))
                _, out, away = pavement.kerb([p])
                if 0.6 < away[0] < 1 and pavement.free(*p, 0.42) and not runs_wide(pavement.run_offs, p, 0.42):
                    pavement.city.prop("lamp", tuple(p), math.atan2(out[0][1], out[0][0]), look="stack")
                    pavement.take(*p, 0.42)
                    break


class Front:
    """the wall of one shop, from its left end, with the stretches beside its door that are still free."""

    def __init__(self, a, b, door):
        self.a, self.long = np.array(a), math.dist(a, b)
        self.way = (np.array(b) - self.a) / self.long
        self.out = np.array([self.way[1], -self.way[0]])
        self.angle = math.atan2(-self.out[1], -self.out[0])
        low, high = (self.long * d for d in door) if door else (self.long / 2, self.long / 2)
        self.free = [[0.25, low - 0.35], [high + 0.35, self.long - 0.25]]

    def spot(self, along, out):
        return self.a + self.way * along + self.out * out

    def room(self, wide, many):
        """the middles of so many free stretches of this width, or of as many as there are."""
        for span in self.free:
            while many and span[1] - span[0] >= wide:
                span[0] += wide
                many -= 1
                yield span[0] - wide / 2


def gather(pavement, table, rng):
    """what the shops bring out in the morning, and what gathers at the kerb in front of them."""
    trades = [trade for group in table["names"].values() for trade, names in group.items() for _ in names]
    for a, b, name, bay in pavement.city.shops:
        front, trade = Front(a, b, bay.get("door")), trades[name]
        if not contains_xy(pavement.city.walk, *front.spot(front.long / 2, 1.2)):
            continue
        foot, toward, away = pavement.kerb([front.spot(front.long / 2, 0)])
        if not 1.5 < away[0] < 16:
            continue
        for what, share in table["pavement"].items():
            if rng.random() >= share / 10 or trade not in TRADES.get(what, (trade,)):
                continue
            # behind its shutters a shop has nothing on the pavement.
            if what not in KERB or what in ("planter", "bench"):
                if "closed" not in bay["name"]:
                    bring_out(pavement, what, front, 4 if trade == "cafe" and what == "tables" else 1, rng)
            else:
                park(pavement, what, foot[0], toward[0], rng)


def bring_out(pavement, what, front, tables, rng):
    if what in ("tables", "chairs"):
        # two people look at each other across a table, with the wall beside them.
        side = math.atan2(front.way[1], front.way[0])
        for s in front.room(1.75, tables):
            stands = pavement.put("table", *front.spot(s, 0.62), front.angle)
            if stands is None:
                continue
            for turn in (1, -1):
                spot, angle = front.spot(s + 0.64 * turn, 0.62), side + (0 if turn > 0 else math.pi) + rng.uniform(-0.25, 0.25)
                if stands:
                    pavement.city.prop("chair", tuple(spot), angle)
                pavement.take(*spot, 0.25)
        return
    kind, wide, out, many = {
        "crates": ("crates", 1.3, 0.45, 2),
        "pots": ("planter", 1.05, 0.55, 4),
        "planter": ("planter", 1.05, 0.55, 2),
        "board": ("board", 0.7, 0.5, 1),
        "bench": ("bench", 1.95, 0.4, 1),
    }[what]
    for s in front.room(wide, many):
        # a board and a bench look at the street.
        pavement.put(kind, *front.spot(s, out), front.angle + (math.pi if what == "board" else 0), 0.02)


def park(pavement, what, foot, toward, rng):
    kerb = math.atan2(toward[1], toward[0])
    along, line = np.array([-toward[1], toward[0]]), foot + toward * KERB[what]
    if what == "newsbox":
        for i in range(rng.randint(2, 4)):
            pavement.put("newsbox", *(line + along * 0.58 * i), kerb, -0.06)
    elif what == "moped":
        turn = rng.choice((0.42, -0.42))
        for i in range(rng.randint(1, 5)):
            pavement.put("moped", *(line + along * 1.25 * i), kerb + turn + rng.uniform(-0.08, 0.08), 0.1)
    else:
        pavement.put(what, *line, kerb + (rng.uniform(-0.1, 0.1) if what == "bike" else 0))


def zebra(pose, width):
    ((x, y), angle), half = pose, width / 2 + 1.7
    dx, dy = half * math.cos(angle), half * math.sin(angle)
    return LineString([(x - dx, y - dy), (x + dx, y + dy)])


def dress(city, run_offs):
    before, rng = len(city.props), random.Random(416)
    pavement = Pavement(city, run_offs)
    raise_lines(pavement)
    styles = tomllib.loads((city.tables / "styles.toml").read_text())
    surveyed(pavement, city.tables, styles, rng)
    gather(pavement, styles, rng)
    if "steam" in styles:
        vents(pavement, styles["steam"], random.Random(98))
    count = defaultdict(int)
    for p in city.props[before:]:
        count[p["kind"]] += 1
    print(len(city.props) - before, "things on the pavements:", dict(count))
