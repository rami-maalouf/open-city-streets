"""raise the ordinary buildings: their walls, their roofs and what stands on them.

a wall is one flat quad. it runs in whole bays, and the numbers at its corners say which
building it belongs to and what kind of wall it is. deck/facades.js draws the bays, the
floors and the shops from the tables that are written here, so a wall is two triangles.
"""

import itertools
import math
import random
from collections import defaultdict
from functools import cached_property

import numpy as np
import shapely
from mathutils import Vector
from modules.kit import inset
from shapely import LineString, Point, Polygon, STRtree
from shapely.geometry.polygon import orient
from shapely.ops import split
from shops import Shops
from styles import Styles, crowns, reflect

up = Vector((0, 0, 1))
# a front faces the street, a side looks at the next house, a rear has a yard. a plain
# wall stands too close to another one for windows.
front, side, rear, plain = range(4)
# what covers a roof and the things on it. deck/facades.js paints them.
field, slope, louvre, iron, timber, pale, dark, dormer = range(8)
# a wall without bays still counts in steps of three metres, for its grain and its stains.
blind, stride = 9, 1.2 * 1.11**9
# metres around the start of a city in which no two neighbours have the same shop.
downtown = 2000
# the wall of a steep gable over a bay window has boards along its slopes. it has no street of its own.
# scene/pack/cells.mjs keeps it and its slopes with the fine work, which only shows from nearby.
boards = 15


def point(xy, h=0):
    return Vector((xy[0], xy[1], h))


class Roof:
    """one roof: a level behind a parapet, or two slopes from a measured ridge."""

    def __init__(self, part, high, ridge=None, low=0, foot=False):
        # the foot of a landmark tower: nothing stands on it but the tower, and a forecourt lies before it.
        self.part, self.high, self.ridge, self.low, self.foot = orient(part), high, ridge, low, foot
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

    @cached_property
    def hips(self):
        return hipped(self.part, self.high)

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
                    if (q - p).length < 0.05:
                        continue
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
        self.trades = "names" in styles.table["streets"][street]
        self.roof = "flat" if high > 22 else style.get("roof", "flat")
        colours = (reflect(pick.choice(style[k])) for k in ("walls", "trims", "accents", "roofs"))
        self.wall, self.trim, self.accent, self.cover = colours
        if (known := styles.fact(key, high)[7]) and "glass" not in style.get("made", ()):
            self.wall = reflect(known)
        self.name = styles.names.index(name)
        # the seed of its dice. a part with shops may have one of its own, see scene/shops.py.
        self.seed, self.seeds = pick.randrange(512), {}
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
        self.gabled = pick.random() < style.get("gables", 0)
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
                    self.name | self.seeds.get(top, self.seed) << 7 | self.wall << 16,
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

    def pieces(self, a, b, length, kind):
        """the wall in parts of sixty bays at most, because a number has no room for more."""
        count, code = self.bays(kind, length)
        many = max(1, math.ceil(count / 60))
        for i in range(many):
            yield a.lerp(b, i / many), a.lerp(b, (i + 1) / many), count // many, code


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


def facing(middle, out, level, tree, eaves, roadway, far):
    """look out of the middle of each wall for the street, until a house as high as the spot is in the way."""
    kind = np.full(len(middle), rear)
    open_ = np.ones(len(middle), bool)
    for reach in (0.6, 1.4, 3, 5, 7.5, 10, 13, 16, 19, 22, 25, 28, 32, 36, 40, 44):
        open_ &= reach <= far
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
    straighten([r for _, roofs in plots for r in roofs if not r.low])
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
    far = np.array([44 if w[0].foot else 28 for w in walls])
    kinds = facing(middle, out, level, tree, eaves, city.roadway, far)
    city.shops = seed_shops(folder, looks, walls, owners, covered, kinds, lengths)
    for (roof, a, b, low, tops), key, cover, kind, length, face in zip(walls, owners, covered, kinds, lengths, out):
        look = looks[key]
        low = max(low, cover)
        if max(tops) < low + 0.05:
            continue
        row = look.row(tables["buildings"], roof)
        raise_wall(g, look, row, roof, a, b, low, tops, int(kind), length)
        if look.gabled and kind == front and low < roof.low + 1 and max(tops) < roof.top + 0.05:
            raise_gables(g, look, row, roof, a, b)
    for key, roofs in plots:
        for roof in roofs:
            cover_roof(g, city, looks[key], roof, key)
    counts = [int((kinds == k).sum()) for k in range(4)]
    print(len(tables["buildings"]), "buildings,", counts, "walls to the street, the side, the yard and none")


def seed_shops(folder, looks, walls, owners, covered, kinds, lengths):
    """give the buildings seeds that keep the shops of a street apart, where people walk past them.

    all shops of the city come back, for what they put on the pavement, see street_set.py.
    """
    fronts, near = defaultdict(list), defaultdict(list)
    for (roof, a, b, low, _), key, cover, kind, length in zip(walls, owners, covered, kinds, lengths):
        if kind == front and max(low, cover) < 1:
            street = looks[key].street
            for p, q, bays, code in looks[key].pieces(a, b, length, front):
                wall = p, q, street, bays, pack(front, street, bays, code)
                fronts[key, roof.top].append(wall)
                if a.length < downtown:
                    near[key, roof.top].append(wall)
    shops = Shops(book(folder))
    for (key, top), streets in near.items():
        looks[key].seeds[top] = shops.seed(streets, looks[key].seed)
    return [shop for (key, top), walls in fronts.items() if looks[key].trades for shop in shops.open(walls, looks[key].seeds.get(top, looks[key].seed))]


def book(folder):
    """the bays, streets and names of a city. scene/modules/sheet.py keeps them with its pictures."""
    places = folder / "facades.json", folder / "deck/facades.json", folder.parent / "deck/facades.json"
    return next(path for path in places if path.exists())


def straighten(roofs):
    """leave out the jogs of a hand's breadth in the survey, alike on both sides of a shared wall."""
    for roof, part in zip(roofs, shapely.coverage_simplify([r.part for r in roofs], 0.5)):
        if part.geom_type == "Polygon" and not part.is_empty:
            roof.part = orient(part)


def traders(city, plots):
    """the buildings that hold a mapped shop. a city without a map of its shops has none."""
    sites = [Point(x, y) for x, y, _ in city.data.get("retail", [])]
    if not sites:
        return None
    tree = STRtree([r.part for _, roofs in plots for r in roofs])
    keys = [key for key, roofs in plots for _ in roofs]
    return {keys[i] for i in tree.query(sites, predicate="dwithin", distance=1.6)[1]}


def raise_wall(g, look, row, roof, a, b, low, tops, kind, length):
    eaves = max(low, min(tops))
    for p, q, bays, code in look.pieces(a, b, length, kind):
        number = row, pack(kind, look.street, bays, code)
        if eaves > low + 0.05:
            span = bays or (q - p).length / stride
            corners = [point(p, low), point(q, low), point(q, eaves), point(p, eaves)]
            g.face("wall", corners, [(0, low), (span, low), (span, eaves), (0, eaves)], number)
    if max(tops) > eaves + 0.05:
        # a gable has no windows of its own.
        corners = [point(a, eaves), point(b, eaves), point(b, tops[1]), point(a, tops[0])]
        far = length / stride
        uv = [(0, eaves), (far, eaves), (far, tops[1]), (0, tops[0])]
        keep = [i for i in range(4) if i < 2 or tops[3 - i] > eaves + 0.02]
        g.face("wall", [corners[i] for i in keep], [uv[i] for i in keep], (row, pack(plain, look.street, 0, blind)))


def raise_gables(g, look, row, roof, a, b):
    """a gable over each bay window, and its slopes back to the roof behind it."""
    count, _ = look.bays(front, (b - a).length)
    along = (b - a).normalized()
    out = along.cross(up)
    hips = look.roof == "hip" and not roof.ridge and roof.hips
    for i in range(count):
        # the bay window begins on the left, see gable() in scene/modules/america.py.
        middle = a.lerp(b, (i + 0.327) / count)
        code = max(0, round(math.log(0.56 * (b - a).length / count / 1.2, 1.11)))
        half = 0.6 * 1.11**code
        peak = up * half * 1.7
        foot, head = middle + up * roof.top, middle + up * roof.top + peak
        left, right = foot - along * half, foot + along * half
        # the ridge falls back to the roof behind. it stops before the middle of a small house.
        deep = min(2.6, 0.45 * math.sqrt(roof.part.area))
        back = middle - out * deep
        over = roof.surface(back) if roof.ridge else roof.high + 0.5 * roof.part.exterior.distance(Point(back)) if hips else roof.eaves
        back.z = min(over, head.z)
        wall = [left + out * 0.8, right + out * 0.8, head + out * 0.8]
        g.face("wall", wall, [(0, foot.z), (1, foot.z), (0.5, head.z)], (row, pack(plain, boards, 0, code)))
        slant, far = (head - left).length, deep + 0.9
        rim = out * 0.9
        g.face("roofing", [left + rim, head + rim, back, left], [(0, slant), (0, 0), (far, 0), (0.9, slant)], (row, dormer))
        g.face("roofing", [head + rim, right + rim, right, back], [(0, 0), (0, slant), (0.9, slant), (far, 0)], (row, dormer))


def cover_roof(g, city, look, roof, key):
    row = look.row(g.tables["buildings"], roof)
    ring = roof.part.exterior.coords
    a, b = map(point, max(itertools.pairwise(ring), key=lambda e: math.dist(*e)))
    axis = (b - a).normalized()
    across = up.cross(axis)

    x, y = (min(point(p).dot(way) for p in ring) - 1 for way in (axis, across))

    def lay(kind, corners):
        # the cover lies along the longest wall, in metres from a corner of the roof.
        uv = [(v.dot(axis) - x, v.dot(across) - y) for v in corners]
        g.face("roofing", corners, uv, (row, kind))

    if look.roof == "hip" and not roof.ridge and roof.hips:
        for corners in roof.hips:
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


def solid(g, row, kind, ring, low, high, peak=0):
    """a box or a barrel on a roof, under a flat lid or a cone. without a kind it wears the coat of the walls."""
    middle = point([sum(axis) / len(ring) for axis in zip(*ring)], high + peak)
    for a, b in itertools.pairwise([*ring, ring[0]]):
        wide = math.dist(a, b)
        corners = [point(a, low), point(b, low), point(b, high), point(a, high)]
        if kind is None:
            far = wide / stride
            g.face("wall", corners, [(0, low), (far, low), (far, high), (0, high)], (row, pack(plain, 0, 0, blind)))
        else:
            g.face("roofing", corners, [(0, 0), (wide, 0), (wide, high - low), (0, high - low)], (row, kind))
        if peak:
            g.face("roofing", [corners[3], corners[2], middle], [(0, 0), (wide, 0), (wide / 2, 1)], (row, kind))
    if not peak:
        x, y = (min(axis) for axis in zip(*ring))
        g.face("roofing", [point(p, high) for p in ring], [(p[0] - x, p[1] - y) for p in ring], (row, kind or field))


def oblong(at, turn, long, wide):
    """a rectangle around a point, turned away from the south."""
    way = Vector((math.cos(turn), math.sin(turn)))
    off = Vector((-way.y, way.x))
    return [tuple(Vector(at) + way * (i * long / 2) + off * (j * wide / 2)) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


def circle(at, radius, sides):
    return [(at[0] + radius * math.cos(k * math.tau / sides), at[1] + radius * math.sin(k * math.tau / sides)) for k in range(sides)]


def furnish(g, city, look, roof, key):
    """what makes a skyline: the head of the stair, the house of the machines, and water tanks."""
    things = look.style.get("rooftop", ())
    if not things or roof.foot or roof.high < 6 or roof.part.area < 60 or not city.extent.intersects(roof.part):
        return
    row, level = look.row(g.tables["buildings"], roof), roof.eaves
    pick = random.Random(key + round(roof.high * 10))
    a, b = max(itertools.pairwise(roof.part.exterior.coords), key=lambda e: math.dist(*e))
    turn = math.atan2(b[1] - a[1], b[0] - a[0])
    room = roof.part.buffer(-1.5)

    def spot(long, wide):
        """a free place for an oblong, or none."""
        nonlocal room
        if room.is_empty:
            return None
        x1, y1, x2, y2 = room.bounds
        for _ in range(6):
            at = pick.uniform(x1, x2), pick.uniform(y1, y2)
            ring = oblong(at, turn, long, wide)
            if room.contains(Polygon(ring)):
                room = room.difference(Polygon(ring).buffer(0.8))
                return at, ring
        return None

    if "plant" in things and roof.high > 24 and roof.part.area > 260:
        # the machines of a tower stand in a house of their own, behind louvres.
        core = roof.part.simplify(1.5).buffer(-0.24 * math.sqrt(roof.part.area), join_style="mitre")
        if core.geom_type == "Polygon" and not core.interiors and core.area > 40 and room.contains(core):
            solid(g, row, louvre, orient(core).exterior.coords[:-1], level, level + pick.uniform(3.2, 5.6))
            room = room.difference(core.buffer(0.8))
    if "stair" in things and (found := spot(3.8, 2.7)):
        solid(g, row, None, found[1], level, level + 2.6)
    if "barrel" in things and roof.high > 17 and (found := spot(3.4, 3.4)):
        # a wooden water tank on its iron legs.
        middle, corners = found
        legs, wide = pick.uniform(2.6, 4.4), pick.uniform(1.6, 2.2)
        for corner in corners:
            solid(g, row, iron, oblong(Vector(corner).lerp(Vector(middle), 0.3), turn, 0.2, 0.2), level, level + legs)
        solid(g, row, iron, oblong(middle, turn, 3, 3), level + legs - 0.25, level + legs)
        solid(g, row, timber, circle(middle, wide, 10), level + legs, level + legs + 2 * wide, 0.9)
    if "tanks" in things and roof.high < 34 and city.core.intersects(roof.part) and (found := spot(3.6, 1.3)):
        # the flats of a house have small tanks of their own, side by side.
        kind, way = pick.choice((pale, pale, dark, iron)), Vector((math.cos(turn), math.sin(turn)))
        for step in (-1.25, 0, 1.25)[: pick.randint(2, 3)]:
            solid(g, row, kind, circle(Vector(found[0]) + way * step, 0.6, 6), level + 0.4, level + 1.9)
