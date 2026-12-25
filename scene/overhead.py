"""what hangs over the streets, and the lamps and poles that hold it.

trams and trolley buses run under contact wires. ropes hold these between two lamps that face each
other, or to a wall. a tram beside the street has masts. in streets of low houses the lamps hang on
wooden poles with cables between them, and a city may have cables from house to house.
deck/wires.js draws the lines. each is [kind, the numbers of the props that hold it, [x, y, height], ...].
"""

import itertools
import json
import math
import random
import tomllib
import zlib
from collections import defaultdict

import numpy as np
from shapely import LineString, Point, STRtree, get_parts, points
from shapely.ops import nearest_points

# metres from the ground to a contact wire, and to the end of a rope at its lamp or wall.
CONTACT, HELD = 5.6, 7.1
# a rope over a street and a cable between two poles are not longer than this.
ACROSS, APART = 36, 76
# from the kerb to the middle of a lamp, see streets in build.py.
KERB = 1.08
# lamps too low for a rope. where one is needed, the ordinary one of the city stands there.
LOW = {"golden", "dragon", "globe", "red", "lantern"}


def heading(way):
    return math.atan2(way[1], way[0])


class Overhead:
    def __init__(self, city):
        self.city = city
        self.wants = tomllib.loads((city.tables / "styles.toml").read_text()).get("overhead", {})
        self.lines = [LineString(line).intersection(city.area) for kind, line in city.data.get("rails", []) if kind == "tram"]
        self.lines = [part for line in self.lines for part in get_parts(line) if part.geom_type == "LineString" and part.length > 4]
        self.trams = len(self.lines)
        self.lines += self.trolleys()
        self.contact = STRtree(self.lines)
        self.asphalt = STRtree([ring for part in city.parts(city.asphalt) for ring in (part.exterior, *part.interiors)])
        self.houses = STRtree([shape for shape, *_ in city.buildings])
        self.heights = np.array([high for _, high, _ in city.buildings] or [0], float)
        self.walls = STRtree(city.footprints)
        self.rows, self.street = [], {}

    def trolleys(self):
        """over each direction of a street with trolley buses, in the middle of its lanes."""
        path = self.city.tables / "street.json"
        streets = json.loads(path.read_text()).get("trolleys", []) if path.exists() else []
        known = STRtree([LineString(line) for line in streets])
        lines = []
        for _, width, one, road in self.city.roads if streets else ():
            spots = [road.interpolate(s) for s in range(5, int(road.length), 10)]
            under = [bool(known.query(p, predicate="dwithin", distance=3).size) for p in spots]
            if sum(under) < 0.6 * len(under) or road.length < 20:
                continue
            at = sorted({0, road.length, *range(12, int(road.length) - 6, 24), *(road.project(Point(p)) for p in road.coords)})
            for side in (1,) if one else (1, -1):
                off = max(0, width / 2 - 5) if one else width / 4
                lines.append(LineString([self.city.pose(road, s, side * off)[0] for s in at]))
        return lines

    def suburb(self, p):
        """most houses close by are low, and nothing is really tall."""
        high = self.heights[self.houses.query(Point(p), predicate="dwithin", distance=26)]
        return len(high) >= 3 and np.median(high) < 13 and high.max() < 25

    def lamps(self, name, width, one, line, places, usual):
        """the lamps of a street: where each stands, which way it looks, its side and its look."""
        own = 1 if one or zlib.crc32(name.encode()) % 2 else -1
        rows = []
        for s in places:
            side = 1 if one or (s // 35) % 2 else -1
            wood = "wooden" in self.wants and not self.contact.query(line.interpolate(s), predicate="dwithin", distance=20).size
            wood = wood and self.suburb(self.city.pose(line, s, own * (width / 2 + KERB))[0])
            rows.append([s, own if wood else side, "wood" if wood else usual])
        # a pole or two alone would hold no cable.
        for i, row in enumerate(rows):
            alike = [other for other in rows[max(0, i - 2) : i + 3] if other[2] == "wood"]
            if row[2] == "wood" and len(alike) < 3:
                row[1:] = [1 if one or (row[0] // 35) % 2 else -1, usual]
        count = 0
        for s, side, look in rows:
            p, angle = self.city.pose(line, s, side * (width / 2 + KERB))
            if look == "wood":
                count += 1
                look = "can" if count % 4 == 2 else look
            # a cable goes from one lamp to the next of the same line.
            self.street[tuple(self.city.local(p))] = id(line)
            yield p, angle, side, look

    def hang(self, track_clear):
        """after the lamps of all streets stand."""
        self.track_clear = track_clear
        self.lamp_at = STRtree([Point(p["x"], -p["z"]) for p in self.city.props if p["kind"] == "lamp"])
        self.lamp_ids = [i for i, p in enumerate(self.city.props) if p["kind"] == "lamp"]
        if self.lines:
            self.ropes()
            self.wires()
        self.cables()
        if "tangle" in self.wants:
            self.tangle()
        self.city.wires.extend(self.rows)
        count = defaultdict(int)
        for kind, *_ in self.rows:
            count[kind] += 1
        print("wires:", dict(count))

    def stand(self, p, out, look):
        """a lamp more, or a mast. it looks at the street, and its houses lie in the way of out."""
        if not self.city.clear(p, 0.28) or not self.track_clear(p):
            return None
        self.city.prop("lamp", p, heading(out), 1, look)
        return len(self.city.props) - 1

    def ropes(self):
        """each lamp beside contact wires holds a rope over them to a lamp or a wall on the other side."""
        self.held = defaultdict(list)
        used = set()
        for i in list(self.lamp_ids):
            lamp = self.city.props[i]
            p, turn = np.array([lamp["x"], -lamp["z"]]), lamp["angle"]
            out = np.array([math.cos(turn), math.sin(turn)]) * lamp["side"]
            if i in used or lamp.get("look") in ("wood", "can"):
                continue
            ray = LineString([p, p - out * ACROSS])
            hits = sorted((ray.project(q), n) for n in self.contact.query(ray, predicate="intersects") for q in crossings(ray, self.lines[n]))
            # wires far beyond the street belong to lamps of their own.
            if not hits or hits[0][0] > 26:
                continue
            last = hits[-1][0]
            end = self.other_side(ray, last)
            wall = min(
                (ray.project(q) for n in self.walls.query(ray, predicate="intersects") for q in crossings(ray, self.walls.geometries[n].exterior)),
                default=ACROSS,
            )
            other = None
            if wall < end + 0.6:
                if wall < last + 1:
                    continue
                far = p - out * wall
            else:
                far = p - out * end
                near = [self.lamp_ids[k] for k in self.lamp_at.query(points(far), predicate="dwithin", distance=9)]
                near = [k for k in near if k != i and self.city.props[k].get("look") not in ("wood", "can")]
                if near:
                    other = min(near, key=lambda k: math.dist(far, self.spot(k)))
                    far = np.array(self.spot(other))
                else:
                    other = self.stand(far, -out, lamp.get("look"))
                    if other is None:
                        continue
            for k in (i, other):
                if k is not None:
                    used.add(k)
                    if self.city.props[k].get("look") in LOW:
                        del self.city.props[k]["look"]
            rope = LineString([p, far])
            hits = sorted((rope.project(q), n) for n in self.contact.query(rope, predicate="intersects") for q in crossings(rope, self.lines[n]))
            spots = [rope.interpolate(s) for s, _ in hits]
            for q, (_, n) in zip(spots, hits):
                self.held[n].append(self.lines[n].project(q))
            self.rows.append(("rope", [i, other], [*p, HELD], *([q.x, q.y, CONTACT + 0.04] for q in spots), [*far, HELD]))

    def spot(self, k):
        return self.city.props[k]["x"], -self.city.props[k]["z"]

    def other_side(self, ray, last):
        """how far it is to the pavement behind the last contact wire, or to the ground beside a track."""
        edges = sorted(ray.project(q) for n in self.asphalt.query(ray, predicate="intersects") for q in crossings(ray, self.asphalt.geometries[n]))
        for a, b in itertools.pairwise(edges):
            road = self.city.asphalt.contains(ray.interpolate((a + b) / 2))
            if road and b > last and a < last + 5 and b < ACROSS - 2:
                return b + KERB
        return last + 2.5

    def wires(self):
        """the contact wires, and masts where no rope holds them."""
        for n, line in enumerate(self.lines):
            tram = n < self.trams
            held = sorted(self.held[n])
            if tram:
                last = -30
                for s in np.arange(6, line.length - 4, 6):
                    if s - last < 34 or any(abs(s - k) < 24 for k in held):
                        continue
                    p, turn = self.city.pose(line, s)
                    for side in (1, -1):
                        out = np.array([math.cos(turn), math.sin(turn)]) * side
                        if self.stand(tuple(np.array(p) + out * 2.35), out, "mast") is not None:
                            last = s
                            break
            at = sorted({0, line.length, *held, *(line.project(Point(p)) for p in line.simplify(0.05).coords)})
            spots = [line.interpolate(s) for s, after in zip(at, [*at[1:], math.inf]) if after - s > 0.5]
            if len(spots) > 1:
                self.rows.append(("tram" if tram else "trolley", [], *([q.x, q.y, CONTACT] for q in spots)))

    def neighbours(self, looks):
        """the lamps of each street in their order, in groups where one can see the next."""
        group, before = [], None
        for i, p in enumerate(self.city.props):
            if p["kind"] != "lamp" or p.get("look") not in looks:
                continue
            street = self.street.get((p["x"], p["z"]))
            if group and (street is None or street != before or math.dist(self.spot(i), self.spot(group[-1])) > APART):
                yield group
                group = []
            group.append(i)
            before = street
        yield group

    def cables(self):
        """from one wooden pole to the next of its street, and to the houses on both sides."""
        for group in self.neighbours(("wood", "can")):
            for i in group:
                self.city.add_obstacle(self.spot(i), 0.17)
                self.drops(self.spot(i))
            if len(group) > 1:
                self.rows.append(("poles", [], *([*self.spot(i), 0] for i in group)))

    def drops(self, p):
        """a cable to the two houses that are closest."""
        spot = Point(p)
        near = self.houses.query(spot, predicate="dwithin", distance=24)
        near = sorted(near, key=lambda n: self.houses.geometries[n].distance(spot))
        sides = set()
        for n in near:
            q = nearest_points(self.houses.geometries[n], spot)[0]
            quarter = round(math.atan2(q.y - p[1], q.x - p[0]) / math.pi)
            if quarter in sides or len(sides) == 2:
                continue
            sides.add(quarter)
            self.rows.append(("cable", [], [*p, 8.7], [q.x, q.y, max(3, min(self.heights[n] - 0.9, 6.4))]))

    def tangle(self):
        """cables from lamp to lamp along a narrow street, and from the lamps to the houses."""
        rng = random.Random(77)
        for group in self.neighbours((None,)):
            for i, k in itertools.pairwise(group):
                for _ in range(rng.choice((1, 2, 2, 3))):
                    self.rows.append(("cable", [i, k], [*self.spot(i), rng.uniform(5.6, 7.9)], [*self.spot(k), rng.uniform(5.6, 7.9)]))
            for i in group:
                p = np.array(self.spot(i))
                near = list(self.houses.query(Point(p), predicate="dwithin", distance=17))
                for n in rng.sample(near, min(len(near), rng.choice((0, 1, 1, 2, 3)))):
                    house, high = self.houses.geometries[n], self.heights[n]
                    q = nearest_points(house, Point(p + np.array([rng.uniform(-9, 9), rng.uniform(-9, 9)])))[0]
                    if high > 4 and 3 < q.distance(Point(p)) < 20:
                        self.rows.append(("cable", [i], [*p, rng.uniform(5.8, 7.9)], [q.x, q.y, min(high - 0.6, rng.uniform(4.2, 9.5))]))


def crossings(line, other):
    """the places where two lines meet."""
    for part in get_parts(line.intersection(other)):
        yield part if part.geom_type == "Point" else part.interpolate(0.5, normalized=True)
