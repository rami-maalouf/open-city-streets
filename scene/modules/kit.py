"""build one bay of one floor from real parts, in metres.

x runs along the wall, y out of the wall and z up. each face wears one of five
finishes, and the city colours them later, building by building. what stands out of
the wall is a part: near the player the game places it as a real object, and further
away only its picture remains. a thin part, like a railing, casts no shade worth a
picture.
"""

import itertools
import math

import mapbox_earcut
import numpy as np
from shapely import Polygon, get_parts, union_all
from shapely.geometry.polygon import orient

finishes = "wall", "trim", "accent", "metal", "glass"


def rect(x, z):
    return [(x[0], z[0]), (x[1], z[0]), (x[1], z[1]), (x[0], z[1])]


def crown(s, rise, point):
    """the height of an arch at a share s of its half width. a point gives it a peak."""
    curve = math.sqrt(max(0.0, 1 - s * s))
    return rise * (curve + point * (1 - abs(s) - curve))


def arched(x, z, rise, point=0.0, steps=16):
    (a, b), (low, high) = x, z
    turn = [math.cos(math.pi * i / steps) for i in range(steps + 1)]
    half, middle = (b - a) / 2, (a + b) / 2
    return [(a, low), (b, low), *((middle + half * s, high + crown(s, rise, point)) for s in turn)]


def inset(ring, by):
    """move each corner inwards, along the average of its two edges."""
    out = []
    for p, q, r in zip(ring[-1:] + ring[:-1], ring, ring[1:] + ring[:1]):
        a, b = np.subtract(q, p), np.subtract(r, q)
        a, b = a / (np.hypot(*a) or 1), b / (np.hypot(*b) or 1)
        side = np.array([-a[1] - b[1], a[0] + b[0]])
        reach = by / max(0.35, 1 + a @ b)
        out.append((q[0] + side[0] * reach, q[1] + side[1] * reach))
    return out


class Module:
    def __init__(self, name, width, height, **facts):
        self.name, self.width, self.height, self.facts = name, width, height, facts
        self.faces, self.holes, self.cuts, self.parts = [], [], [], []

    def face(self, finish, points):
        self.faces.append((finish, [tuple(map(float, p)) for p in points]))

    def plate(self, finish, outline, y, holes=(), bevel=0.0):
        """a flat shape with a thickness: its front, a small bevel and its edges."""
        for shape in get_parts(Polygon(outline).difference(union_all([Polygon(h) for h in holes]))):
            self.slab(finish, orient(shape), y, bevel)

    def slab(self, finish, shape, y, bevel):
        low, high = y
        rings = [list(r.coords)[:-1] for r in (shape.exterior, *shape.interiors)]
        inner = [inset(r, bevel) for r in rings] if bevel else rings
        flat = np.array(list(itertools.chain.from_iterable(inner)), dtype=np.float64)
        ends = np.cumsum([len(r) for r in inner], dtype=np.uint32)
        for tri in mapbox_earcut.triangulate_float64(flat, ends).reshape(-1, 3):
            self.face(finish, [(flat[i][0], high, flat[i][1]) for i in tri])
        edge = high - bevel
        for ring, near in zip(rings, inner):
            for i, (a, b) in enumerate(zip(ring, near)):
                j = (i + 1) % len(ring)
                c, d = ring[j], near[j]
                self.face(finish, [(a[0], low, a[1]), (c[0], low, c[1]), (c[0], edge, c[1]), (a[0], edge, a[1])])
                if bevel:
                    self.face(finish, [(a[0], edge, a[1]), (c[0], edge, c[1]), (d[0], high, d[1]), (b[0], high, b[1])])

    def box(self, finish, x, z, y, bevel=0.008):
        self.plate(finish, rect(x, z), y, bevel=min(bevel, (y[1] - y[0]) / 2))

    def part(self, finish, x, z, y, bevel=0.02):
        self.box(finish, x, z, y, bevel)
        self.parts.append((finish, x, z, y))

    def tube(self, finish, start, end, radius, sides=8):
        a, b = np.array(start, float), np.array(end, float)
        axis = (b - a) / np.linalg.norm(b - a)
        u = np.cross(axis, (0, 1, 0) if abs(axis[1]) < 0.9 else (1, 0, 0))
        u /= np.linalg.norm(u)
        v = np.cross(axis, u)
        ring = [radius * (u * math.cos(t) + v * math.sin(t)) for t in np.linspace(0, math.tau, sides, False)]
        for p, q in zip(ring, ring[1:] + ring[:1]):
            self.face(finish, [a + p, a + q, b + q, b + p])
        self.face(finish, [b + p for p in ring])
        self.face(finish, [a + p for p in ring[::-1]])

    def slats(self, finish, x, z, y, pitch, lean=0.6):
        """tilted boards that shed the rain: the front edge hangs below the back one."""
        (low, high), depth = y, y[1] - y[0]
        for i in range(max(1, round((z[1] - z[0]) / pitch))):
            top = z[1] - i * pitch
            foot = max(z[0], top - pitch * lean - 0.02)
            self.face(finish, [(x[0], high, foot), (x[1], high, foot), (x[1], low, top), (x[0], low, top)])
            self.face(finish, [(x[0], high, foot), (x[0], high, foot - depth * 0.3), (x[1], high, foot - depth * 0.3), (x[1], high, foot)])

    def opening(self, outline, depth, reveal="wall", arch=(0, 0)):
        """cut through the wall and line the cut. the largest opening tells the game how deep to look."""
        self.holes.append(outline)
        x, z = zip(*outline)
        self.cuts.append((min(x), max(x), min(z), max(z), depth, reveal == "trim", *arch))
        ring = list(orient(Polygon(outline)).exterior.coords)
        for a, b in itertools.pairwise(ring):
            self.face(reveal, [(a[0], 0, a[1]), (b[0], 0, b[1]), (b[0], -depth, b[1]), (a[0], -depth, a[1])])

    def recess(self):
        """the row of equal openings that covers the most wall: the first one, how many and how far apart."""
        rows = {}
        for cut in self.cuts:
            rows.setdefault((round(cut[1] - cut[0], 2), *cut[2:]), []).append(cut)
        if not rows:
            return None
        row = sorted(max(rows.values(), key=lambda r: sum((c[1] - c[0]) * (c[3] - c[2]) for c in r)))
        return row[0], len(row), row[1][0] - row[0][0] if len(row) > 1 else 0

    def close(self, finish="wall"):
        """the wall itself, around every opening."""
        self.plate(finish, rect((0, self.width), (0, self.height)), (-0.001, 0), self.holes)

    def frame(self, finish, x, z, y, thick, bars=(1, 1), bar=0.035, pane="glass"):
        """a glazed frame with its glazing bars. y is the front of the frame."""
        (a, b), (low, high) = x, z
        inner = rect((a + thick, b - thick), (low + thick, high - thick))
        self.plate(finish, rect(x, z), (y - 0.05, y), [inner], bevel=0.008)
        for i in range(1, bars[0]):
            at = a + (b - a) * i / bars[0]
            self.box(finish, (at - bar / 2, at + bar / 2), (low + thick, high - thick), (y - 0.045, y - 0.006), 0.005)
        for i in range(1, bars[1]):
            at = low + (high - low) * i / bars[1]
            self.box(finish, (a + thick, b - thick), (at - bar / 2, at + bar / 2), (y - 0.045, y - 0.01), 0.005)
        if pane:
            self.face(pane, [(p, y - 0.04, q) for p, q in rect(x, z)])
