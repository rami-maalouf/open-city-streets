"""raise the ordinary buildings: their walls, their roofs and what stands on them.

a wall is one flat quad. it runs in whole bays, and the numbers at its corners say which
building it belongs to and what kind of wall it is. deck/facades.js draws the bays, the
floors and the shops from the tables that are written here, so a wall is two triangles.
"""

import itertools
import math
import random
from collections import defaultdict

import numpy as np
import shapely
from mathutils import Vector
from modules.kit import inset
from shapely import LineString, Point, Polygon, STRtree
from shapely.geometry.polygon import orient
from shapely.ops import split
from styles import Styles, crowns, reflect

up = Vector((0, 0, 1))
# a front faces the street, a side looks at the next house, a rear has a yard. a plain
# wall stands too close to another one for windows.
front, side, rear, plain = range(4)
field, slope, upstand = range(3)
rooftop = "stair", "tanks", "dishes", "plant"
# a wall without bays still counts in steps of three metres, for its grain and its stains.
blind, stride = 9, 1.2 * 1.11**9


def point(xy, h=0):
    return Vector((xy[0], xy[1], h))


class Roof:
    """one roof: a level behind a parapet, or two slopes from a measured ridge."""

    def __init__(self, part, high, ridge=None, low=0):
        self.part, self.high, self.ridge, self.low = orient(part), high, ridge, low
        # a flat roof sits below its own wall top. a house has no upstand.
        self.eaves = high - (0.9 if high > 12 else 0)
        # the floors end here: at the top of a wall, or where the slopes begin.
        self.top = high
        if ridge:
            self.eaves, self.high, start, end = ridge
            self.top = self.eaves
            self.start = Vector(start)
            along = (Vector(end) - self.start).normalized()
            self.across = Vector((-along.y, along.x))
            self.half = max(abs(self.away(p)) for p in part.exterior.coords)

    def away(self, p):
        return (Vector(p[:2]) - self.start).dot(self.across)

    def surface(self, p):
        if not self.ridge:
            return self.eaves
        return self.high - (self.high - self.eaves) * abs(self.away(p)) / self.half

    def wall(self, p):
        return self.surface(p) if self.ridge else self.high

    def slopes(self, city):
        if not self.ridge:
            return [self.part]
        along = Vector((self.across.y, -self.across.x)) * 200
        line = LineString([self.start - along, self.start + along])
        return city.parts(split(self.part, line))


def party_walls(roofs):
    """each exposed wall once: its ends, the roof it stands on and both top corners."""
    beside = defaultdict(list)
    for roof in roofs:
        for ring in (roof.part.exterior, *roof.part.interiors):
            for a, b in itertools.pairwise(ring.coords):
                beside[frozenset((a, b))].append(roof)
    for roof in roofs:
        for ring in (roof.part.exterior, *roof.part.interiors):
            for a, b in itertools.pairwise(ring.coords):
                other = next((r for r in beside[frozenset((a, b))] if r is not roof), None)
                ends = [point(a), point(b)]
                if roof.ridge and (near := roof.away(a)) * (far := roof.away(b)) < -1e-6:
                    ends.insert(1, ends[0].lerp(ends[1], near / (near - far)))
                for p, q in itertools.pairwise(ends):
                    tops = roof.wall(p), roof.wall(q)
                    if other and other.wall(p) + other.wall(q) >= sum(tops):
                        continue
                    low = min(other.surface(p), other.surface(q)) if other else roof.low
                    yield roof, p, q, low, tops


class Look:
    """what one building wears: its style, its colours and how its floors divide its height."""

    def __init__(self, styles, key, high, shops):
        name, street, pick = styles.choose(key, high, shops)
        style = self.style = styles[name]
        self.street = styles.streets.index(street)
        self.roof = "flat" if high > 22 else style.get("roof", "flat")
        colours = (reflect(pick.choice(style[k])) for k in ("walls", "trims", "accents", "roofs"))
        self.wall, self.trim, self.accent, self.cover = colours
        if (known := styles.fact(key)[7]) and "glass" not in style.get("made", ()):
            self.wall = reflect(known)
        self.words = styles.names.index(name) | pick.randrange(512) << 7
        self.dirt = min(7, max(0, style["dirt"] + pick.choice((-1, 0, 0, 1))))
        self.lit = pick.randrange(8)
        # whole floors fill the height between the foot and the crown. a low house gives up
        # some of its foot for a floor, or lets the foot grow when there is no room for one.
        crown = style["top"][1] if high > 7 else 0.4
        room, foot, least = high - crown, style["ground"], 2.6
        count = round((room - min(foot, room)) / style["floor"])
        foot = min(foot, room - count * least) if count and room - count * least >= least else min(room, foot * 1.25)
        # two tenths of a metre for the foot and two centimetres for a floor, rounded down.
        self.ground = round(5 * max(2.4, foot))
        rest = room - self.ground / 5
        self.step = min(255, max(20, int((rest / count - 2) / 0.02))) if count > 0 else 55
        self.crown = crown
        self.high = high
        self.rows = {}

    def row(self, table, roof):
        """the row of the table for the part of the building with this height."""
        top = roof.top
        if top not in self.rows:
            # the lower parts of a tower end in a plain edge.
            low = top < self.high - 4
            floors = int((top - (min(1, self.crown) if low else self.crown) - self.ground / 5) / (2 + self.step * 0.02) + 0.02)
            self.rows[top] = len(table)
            table.append(
                (
                    self.words | self.wall << 16,
                    self.trim | min(8191, round(top * 10)) << 16 | self.dirt << 29,
                    self.accent | min(255, max(0, floors)) << 16 | low << 24 | self.ground << 26,
                    self.cover | crowns.index(self.roof) << 16 | self.step << 20 | self.lit << 28,
                )
            )
        return self.rows[top]

    def bays(self, kind, length):
        """how many bays fit, and a code for the width of one: a step is eleven percent."""
        count = 0 if kind == plain else round(length / self.style["bay"])
        if not count or length < 0.62 * self.style["bay"]:
            return 0, blind
        return count, min(15, max(0, round(math.log(length / count / 1.2, 1.11))))


def beside(walls, tree, eaves):
    """how high the neighbours cover each wall. a row of houses hides most of its sides."""
    a, b = (np.array([w[i][:2] for w in walls]) for i in (1, 2))
    way = b - a
    length = np.hypot(*way.T)[:, None]
    out = np.column_stack([way[:, 1], -way[:, 0]]) / length
    covered = np.full(len(walls), np.inf)
    for share in (0.06, 0.35, 0.65, 0.94):
        spots = shapely.points(a + way * share + out * 0.3)
        height = np.zeros(len(walls))
        which, roof = tree.query(spots, predicate="within")
        np.maximum.at(height, which, eaves[roof])
        covered = np.minimum(covered, height)
    return covered, a + way / 2, out, length[:, 0]


def facing(middle, out, level, tree, eaves, roadway):
    """look out of the middle of each wall for the street, until a house as high as the spot is in the way."""
    kind = np.full(len(middle), rear)
    open_ = np.ones(len(middle), bool)
    for reach in (0.6, 1.4, 3, 5, 7.5, 10, 13, 16, 19, 22, 25, 28):
        spots = middle + out * reach
        street = open_ & shapely.contains_xy(roadway, *spots.T)
        kind[street] = front
        open_ &= ~street
        left = np.flatnonzero(open_)
        which, roof = tree.query(shapely.points(spots[left]), predicate="within")
        hit = np.unique(left[which[eaves[roof] > level[left[which]]]])
        kind[hit] = plain if reach < 1 else side if reach < 8 else rear
        open_[hit] = False
    return kind


def pack(kind, street, count, code):
    return kind | street << 2 | count << 6 | code << 12


def build(g, city, plots, folder):
    """raise the plots: rows of the key of a building and its roofs."""
    styles = Styles(folder)
    tables = g.tables
    plots = [(key, [r for r in roofs if r.high > r.low]) for key, roofs in plots]
    shops = traders(city, plots)
    for key, roofs in plots:
        for roof in roofs:
            # past the core a parapet is smaller than a pixel. the roof closes the walls there.
            if not roof.ridge and not city.core.intersects(roof.part):
                roof.eaves = roof.high
    looks = {key: Look(styles, key, max(r.top for r in roofs), shops and key in shops) for key, roofs in plots if roofs}
    walls, owners = [], []
    for key, roofs in plots:
        for wall in party_walls(roofs):
            walls.append(wall)
            owners.append(key)
    everything = [r for _, roofs in plots for r in roofs if not r.low]
    tree = STRtree([r.part for r in everything])
    eaves = np.array([r.eaves for r in everything])
    covered, middle, out, lengths = beside(walls, tree, eaves)
    level = (np.maximum(covered, [w[3] for w in walls]) + [max(w[4]) for w in walls]) / 2
    kinds = facing(middle, out, level, tree, eaves, city.roadway)
    for (roof, a, b, low, tops), key, cover, kind, length, face in zip(walls, owners, covered, kinds, lengths, out):
        look = looks[key]
        low = max(low, cover)
        if max(tops) < low + 0.05 or length < 0.05:
            continue
        raise_wall(g, look, look.row(tables["buildings"], roof), roof, a, b, low, tops, int(kind), length)
    for key, roofs in plots:
        for roof in roofs:
            cover_roof(g, city, looks[key], roof, key)
    counts = [int((kinds == k).sum()) for k in range(4)]
    print(len(tables["buildings"]), "buildings,", counts, "walls to the street, the side, the yard and none")


def traders(city, plots):
    """the buildings that hold a mapped shop. a city without a map of its shops has none."""
    sites = [Point(x, y) for x, y, _ in city.data.get("retail", [])]
    if not sites:
        return None
    tree = STRtree([r.part for _, roofs in plots for r in roofs])
    keys = [key for key, roofs in plots for _ in roofs]
    return {keys[i] for i in tree.query(sites, predicate="dwithin", distance=1.6)[1]}


def raise_wall(g, look, row, roof, a, b, low, tops, kind, length):
    count, code = look.bays(kind, length)
    eaves = max(low, min(tops))
    # a number has room for sixty bays.
    pieces = max(1, math.ceil(count / 60))
    for i in range(pieces):
        p, q = a.lerp(b, i / pieces), a.lerp(b, (i + 1) / pieces)
        bays = count // pieces
        number = row, pack(kind, look.street, bays, code)
        if eaves > low + 0.05:
            span = bays or (q - p).length / stride
            corners = [point(p, low), point(q, low), point(q, eaves), point(p, eaves)]
            g.face("wall", corners, [(0, low), (span, low), (span, eaves), (0, eaves)], number)
            if kind in (front, rear) and bays:
                way = q - p
                g.tables["walls"].append(
                    [round(v, 2) for v in (p.x, -p.y, way.x, -way.y, low, eaves)] + [number[0] | number[1] << 16]
                )
    if max(tops) > eaves + 0.05:
        # a gable has no windows of its own.
        corners = [point(a, eaves), point(b, eaves), point(b, tops[1]), point(a, tops[0])]
        far = length / stride
        uv = [(0, eaves), (far, eaves), (far, tops[1]), (0, tops[0])]
        keep = [i for i in range(4) if i < 2 or tops[3 - i] > eaves + 0.02]
        g.face("wall", [corners[i] for i in keep], [uv[i] for i in keep], (row, pack(plain, look.street, 0, blind)))
    if not roof.ridge and look.roof == "flat" and roof.high - roof.eaves > 0.2 and length > 0.5:
        # the inner side of the parapet.
        corners = [point(b, roof.eaves), point(a, roof.eaves), point(a, roof.high), point(b, roof.high)]
        uv = [(0, 0), (length, 0), (length, 1), (0, 1)]
        g.face("roofing", corners, uv, (row, upstand))


def cover_roof(g, city, look, roof, key):
    row = look.row(g.tables["buildings"], roof)
    ring = roof.part.exterior.coords
    a, b = map(point, max(itertools.pairwise(ring), key=lambda e: math.dist(*e)))
    axis = (b - a).normalized()
    across = up.cross(axis)

    def lay(kind, corners):
        # the cover lies along the longest wall, in metres.
        uv = [((v - a).dot(axis), (v - a).dot(across)) for v in corners]
        g.face("roofing", corners, uv, (row, kind))

    if look.roof == "hip" and not roof.ridge and (faces := hipped(roof.part, roof.high)):
        for corners in faces:
            lay(slope, corners)
        return
    for piece in roof.slopes(city):
        for corners in g.triangles(piece):
            lay(slope if roof.ridge else field, [point(v, roof.surface(v)) for v in corners])
    if not roof.ridge:
        furnish(g, city, look, roof, key)


def hipped(shape, high):
    """a tiled roof with a slope from every wall, as far as the outline allows it."""
    ring = list(shape.simplify(0.5).exterior.coords)[:-1]
    outline = Polygon(ring)
    if shape.interiors or len(ring) > 12:
        return None

    def whole(by):
        # past the middle of a house the slopes would open upwards again.
        inner = Polygon(inset(ring, by))
        return inner.is_valid and inner.exterior.is_ccw and inner.area > 0.05 and outline.contains(inner)

    low, far = 0.0, 12.0
    for _ in range(12):
        half = (low + far) / 2
        low, far = (half, far) if whole(half) else (low, half)
    if low < 1:
        return None
    # the eaves reach over the wall.
    outer = [point(p, high - 0.12) for p in inset(ring, -0.4)]
    inner = [point(p, high + low * 0.5) for p in inset(ring, low)]
    faces = [[outer[i - 1], outer[i], inner[i], inner[i - 1]] for i in range(len(ring))]
    if Polygon([p[:2] for p in inner]).area > 3:
        faces.append(inner)
    return faces


def furnish(g, city, look, roof, key):
    """water tanks, dishes, coolers and the head of the stair, on roofs that somebody can see."""
    things = look.style.get("rooftop", ())
    if not things or roof.high < 6 or roof.part.area < 60 or not city.extent.intersects(roof.part):
        return
    room = roof.part.buffer(-1.6)
    if room.is_empty:
        return
    pick = random.Random(key + round(roof.high * 10))
    x1, y1, x2, y2 = room.bounds
    ring = roof.part.exterior.coords
    a, b = max(itertools.pairwise(ring), key=lambda e: math.dist(*e))
    # the angle of the longest wall, from the south to the west.
    turn = math.atan2(-(b[1] - a[1]), b[0] - a[0]) % math.tau
    many = min(3, 1 + int(roof.part.area / 260))
    for what in things:
        for _ in range(1 if what == "stair" else many):
            spot = pick.uniform(x1, x2), pick.uniform(y1, y2)
            if not room.contains(Point(spot)):
                continue
            size = round(10 * pick.uniform(2.6, 4.2))
            code = rooftop.index(what) | round(turn / math.tau * 511) << 5 | size << 14 | pick.randrange(1024) << 22
            g.tables["rooftops"].append([round(spot[0], 2), round(roof.eaves, 2), round(-spot[1], 2), code])
