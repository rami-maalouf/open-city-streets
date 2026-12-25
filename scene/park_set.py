"""dress the parks: benches and bins beside the paths, where the city has measured them.

a park that nobody has measured gets them at an even pace. a bench looks at its path.
"""

import math
from collections import defaultdict

import numpy as np
from shapely import LineString, STRtree, contains_xy, points, prepare

# half the width of a path, see waterfront in build.py, and where a thing beside it has its middle.
PATH = 1.22
BESIDE = {"bench": 0.62, "bin": 0.55}
REACH = {"bench": 0.75, "bin": 0.35}
# behind this many metres from the kerb the pavement has ended.
BACK = 5.4
# metres from one bench to the next on the same path, when nobody has counted them.
PACE = 32


class Paths:
    """the ways through the parks of a city."""

    def __init__(self, pavement):
        city = self.city = pavement.city
        self.pavement = pavement
        lines = [LineString(p) for p in [*city.data["paths"], *city.data.get("trails", [])] if len(p) > 1]
        self.lines = [
            part
            for line in lines
            for part in getattr(line.intersection(city.parks), "geoms", [line.intersection(city.parks)])
            if part.geom_type == "LineString" and part.length > 6
        ]
        self.tree = STRtree(self.lines)
        self.put_ = defaultdict(list)
        prepare(city.parks)

    def beside(self, spot):
        """the closest path: a place on it, the way from it to the spot, and how far that is."""
        near = self.tree.nearest(points(spot))
        if near is None:
            return None
        line = self.lines[near]
        s = line.project(points(spot))
        q = np.array(line.interpolate(s).coords[0])
        a, b = (np.array(line.interpolate(min(max(s + d, 0), line.length)).coords[0]) for d in (-0.5, 0.5))
        way = (b - a) / max(math.dist(a, b), 1e-6)
        out = np.array([-way[1], way[0]])
        if np.dot(np.array(spot) - q, out) < 0:
            out = -out
        return q, out, math.dist(q, spot)

    def free(self, x, y, room):
        city = self.city
        if not contains_xy(city.parks, x, y) or city.structures.dwithin(points(x, y), room + 0.3) or city.lake.dwithin(points(x, y), 1.5):
            return False
        if self.pavement.kerb([(x, y)])[2][0] < BACK or len(self.tree.query(points(x, y), predicate="dwithin", distance=PATH + room * 0.6)):
            return False
        return self.pavement.clear(x, y, room, 0.3) and not self.pavement.fences.query(points(x, y), predicate="dwithin", distance=room + 0.2).size

    def put(self, kind, spot, rng):
        """beside its path when that is close, else where it stands. it moves along until there is room."""
        found = self.beside(spot)
        if found is None:
            return False
        q, out, far = found
        least = PATH + BESIDE[kind]
        away = max(far, least) if far > least + 1.5 else least
        along = np.array([-out[1], out[0]])
        for step in (0, 1.5, -1.5, 3, -3):
            x, y = q + out * away + along * step
            if self.free(x, y, REACH[kind]):
                self.city.prop(kind, (x, y), math.atan2(out[1], out[0]) + (rng.uniform(-0.05, 0.05) if kind == "bin" else 0), detailed=True)
                self.pavement.take(x, y, REACH[kind])
                self.put_[kind].append((x, y))
                return True
        return False

    def alone(self, kind, spot, room):
        return all(math.dist(p, spot) > room for p in self.put_[kind])


def in_park(pavement, spots):
    """which of these places lie in a park, behind the pavements around it."""
    return contains_xy(pavement.city.parks, *np.asarray(spots).T) & (pavement.kerb(spots)[2] > BACK)


def furnish(pavement, measured, rng):
    """the measured things first. then a bench at an even pace where a path has none."""
    paths = Paths(pavement)
    if not paths.lines:
        return
    for kind, x, y in measured:
        paths.put(kind, (x, y), rng)
    count = len(paths.put_["bench"]), len(paths.put_["bin"])
    spots = defaultdict(list)
    for x, y in paths.put_["bench"]:
        spots[int(x // 60), int(y // 60)].append((x, y))
    for line in sorted(paths.lines, key=lambda line: -line.length):
        if line.length < 14:
            break
        side = rng.choice((1, -1))
        for i in range(max(1, int(line.length / PACE))):
            s = (i + 0.5) * line.length / max(1, int(line.length / PACE)) + rng.uniform(-3, 3)
            q = np.array(line.interpolate(s).coords[0])
            key = int(q[0] // 60), int(q[1] // 60)
            near = [p for u in (-1, 0, 1) for v in (-1, 0, 1) for p in spots[key[0] + u, key[1] + v]]
            if any(math.dist(p, q) < PACE * 0.8 for p in near):
                continue
            a = np.array(line.interpolate(max(0, s - 0.5)).coords[0])
            b = np.array(line.interpolate(min(line.length, s + 0.5)).coords[0])
            way = (b - a) / max(math.dist(a, b), 1e-6)
            out = np.array([-way[1], way[0]]) * side
            if paths.put("bench", tuple(q + out), rng):
                spots[key].append(tuple(q + out))
                if len(paths.put_["bench"]) % 3 == 0:
                    paths.put("bin", tuple(q + out + way * 1.9), rng)
            side = -side
    print("parks:", count[0], "benches and", count[1], "bins of the survey,", len(paths.put_["bench"]), "and", len(paths.put_["bin"]), "with the even ones")
