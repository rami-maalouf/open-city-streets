"""roundhouse park: the coaling tower, the turntable and the trains of the museum.

the tracks, the tower and the turntable lie where the survey has them. their sizes come from photographs.
"""

import itertools
import math

from mathutils import Vector
from shapely import LineString, Point, Polygon

TURNTABLE, RADIUS = (-40.4, 449.7), 17.2
# the two silos of the coaling tower, and what holds water on the other side of the park.
SILOS = ((-75.2, 394.1), (-69.2, 402.0))
TANK = (-71.4, 542.5)
CANOPY, ROUNDHOUSE = 1343024798, 24008403
# the strokes of a figure, like on a pocket calculator: top, two on the right, bottom, two on the left, middle.
STROKES = [((0, 2), (1, 2)), ((1, 2), (1, 1)), ((1, 1), (1, 0)), ((0, 0), (1, 0)), ((0, 1), (0, 0)), ((0, 2), (0, 1)), ((0, 1), (1, 1))]
FIGURES = {
    "0": (0, 1, 2, 3, 4, 5),
    "1": (1, 2),
    "2": (0, 1, 6, 4, 3),
    "3": (0, 1, 2, 3, 6),
    "4": (5, 6, 1, 2),
    "6": (0, 5, 4, 3, 2, 6),
    "8": (0, 1, 2, 3, 4, 5, 6),
}


class Car:
    """something on rails. places are metres from its front end, to its left and above the rails."""

    def __init__(self, g, city, track, start, long):
        self.g = g
        a, b = (g.point(p) for p in track)
        self.way = (b - a).normalized()
        self.left = Vector((-self.way.y, self.way.x, 0))
        self.front, self.angle = a + self.way * start, math.atan2(self.way.y, self.way.x)
        # cars and people stop at it.
        for i in range(math.ceil(long / 2) + 1):
            city.add_obstacle(self.at(long * i / math.ceil(long / 2), 0), 1.5)

    def at(self, s, t=0, h=0):
        return self.front + self.way * s + self.left * t + self.g.up * h

    def box(self, mat, s, t, h, long, wide, high):
        self.g.box(mat, self.at(s, t, h), long, wide, high, self.angle)

    def tube(self, mat, a, b, r, count=6, top=None):
        self.g.tube(mat, self.at(*a), self.at(*b), r, count, top)

    def drum(self, mat, a, b, r, count=16, dome=0.02):
        """a tube with both ends closed. they may bulge."""
        p, q = self.at(*a), self.at(*b)
        axis = (q - p).normalized() * dome
        self.g.tube(mat, p, q, r, count)
        for end, out in ((p, -axis), (q, axis)):
            self.g.tube(mat, end, end + out * 0.7, r, count, r * 0.72)
            self.g.tube(mat, end + out * 0.7, end + out, r * 0.72, count, r * 0.02)

    def plate(self, mat, corners, t, thick):
        """a flat plate that stands along the track. its corners go around it, each along and up."""
        for side in (1, -1):
            ring = [self.at(s, t + side * thick / 2, h) for s, h in corners[::-side]]
            for i in range(1, len(ring) - 1):
                self.g.quad(mat, ring[0], ring[i], ring[i + 1], ring[i + 1])
        for (s, h), (u, v) in zip(corners, corners[1:] + corners[:1]):
            self.g.quad(mat, self.at(s, t + thick / 2, h), self.at(u, t + thick / 2, v), self.at(u, t - thick / 2, v), self.at(s, t - thick / 2, h))

    def body(self, mat, outline, start, end):
        """the same outline, each across and up, from one end to the other."""
        near, far = ([self.at(s, *p) for p in outline] for s in (start, end))
        for i in range(len(outline)):
            j = (i + 1) % len(outline)
            self.g.quad(mat, near[i], near[j], far[j], far[i])
        for ring in (near[::-1], far):
            for i in range(1, len(ring) - 1):
                self.g.quad(mat, ring[0], ring[i], ring[i + 1], ring[i + 1])

    def wheels(self, spots, r, white=False, count=12):
        for s in spots:
            for side in (1, -1):
                inner, outer = 0.7 * side, 0.84 * side
                self.tube("vent", (s, inner, r), (s, outer, r), r, count)
                self.tube("dark", (s, inner, r), (s, inner - 0.01 * side, r), r, count, r * 0.02)
                self.tube("ivory" if white else "vent", (s, outer, r), (s, outer + 0.004 * side, r), r, count, r * 0.87)
                self.tube("dark", (s, outer + 0.004 * side, r), (s, outer + 0.03 * side, r), r * 0.87, count, r * 0.3)
                self.tube("vent", (s, outer + 0.03 * side, r), (s, outer + 0.06 * side, r), r * 0.3, 8, r * 0.02)

    def number(self, mat, text, s, t, h, high):
        """painted figures on the side of a car, as seen from there."""
        side, wide = (1 if t > 0 else -1), high * 0.5
        s += side * wide * 1.5 * (len(text) - 1) / 2 + side * wide / 2
        for figure in text:
            for k in FIGURES[figure]:
                (a, b), (c, d) = STROKES[k]
                x, z = (a + c) / 2 * wide, (b + d) / 4 * high
                long, tall = abs(a - c) * wide + high * 0.13, abs(b - d) / 2 * high + high * 0.13
                self.box(mat, s - side * x, t, h + z, long, 0.02, tall)
            s -= side * wide * 1.5


def steam(car):
    """canadian national 6213 of 1942, a northern with shields beside its smokebox and a round tender."""
    iron, black = "lift", "dark"
    # the pilot, with its bars.
    car.box(black, 1.5, 0, 0.98, 1.3, 2.7, 0.3)
    for i in range(9):
        t = (i - 4) / 4
        car.tube("vent", (0.95, t * 1.25, 0.85), (0.25 + 0.35 * abs(t), t * 1.1, 0.16), 0.04, 4)
    car.box(black, 0.5, 0, 0.16, 0.5, 2.2, 0.08)
    car.box("vent", 0.35, 0, 0.92, 0.9, 0.34, 0.34)
    car.body(iron, [(-1.3, 1.1), (1.3, 1.1), (1.0, 1.95), (-1.0, 1.95)], 1.45, 2.4)
    # the boiler and its front.
    car.tube(iron, (2.4, 0, 3.02), (8.4, 0, 3.02), 1.08, 24, 1.16)
    car.tube(iron, (8.4, 0, 3.02), (14.8, 0, 3.02), 1.16, 24)
    for s in (3.9, 5.7, 7.4, 9.2, 11.0, 12.8):
        r = 1.082 + 0.0133 * min(s - 2.4, 6)
        car.tube(black, (s, 0, 3.02), (s + 0.05, 0, 3.02), r, 24, r + 0.025)
        car.tube(black, (s + 0.05, 0, 3.02), (s + 0.1, 0, 3.02), r + 0.025, 24, r)
    car.tube(black, (2.4, 0, 3.02), (2.33, 0, 3.02), 1.08, 24, 0.86)
    car.tube(iron, (2.33, 0, 3.02), (2.14, 0, 3.02), 0.86, 24, 0.5)
    car.tube(iron, (2.14, 0, 3.02), (2.08, 0, 3.02), 0.5, 24, 0.02)
    car.tube(black, (2.2, 0, 3.02), (1.78, 0, 3.02), 0.2, 12)
    car.tube("ivory", (1.8, 0, 3.02), (1.77, 0, 3.02), 0.18, 12, 0.01)
    car.box("red", 2.02, 0, 2.5, 0.03, 0.44, 0.3)
    car.drum(iron, (2.85, -0.8, 4.3), (2.85, 0.8, 4.3), 0.3, 14, 0.12)
    car.box(black, 2.5, 0, 4.32, 0.06, 0.8, 0.26)
    for figure, t in zip("6213", (0.27, 0.09, -0.09, -0.27)):
        for k in FIGURES[figure]:
            (a, b), (c, d) = STROKES[k]
            car.box("ivory", 2.465, t + 0.05 - (a + c) / 2 * 0.1, 4.23 + (b + d) / 4 * 0.18, 0.02, abs(a - c) * 0.1 + 0.022, abs(b - d) / 2 * 0.18 + 0.022)
    # the chimney, the domes and the pipes on top.
    for s, r, top in ((3.75, 0.36, 4.5), (6.3, 0.5, 4.5), (8.5, 0.44, 4.55), (12.6, 0.3, 4.45)):
        car.drum(black, (s, 0, 3.9), (s, 0, top - 0.08), r, 14, 0.1)
    for t in (1.24, -1.24):
        car.tube("steel", (3.3, t, 3.72), (14.5, t, 3.72), 0.022, 4)
    for t in (1.5, -1.5):
        side = 1 if t > 0 else -1
        car.plate(iron, [(1.75, 1.3), (3.2, 1.3), (4.35, 2.5), (4.1, 4.02), (2.75, 4.02), (2.35, 3.5)], t, 0.05)
        # the board beside the boiler has a white edge.
        car.box(black, 9.2, t * 0.86, 2.45, 10.6, 0.44, 0.05)
        car.box("ivory", 9.3, t, 2.44, 10.4, 0.03, 0.11)
        car.tube("ivory", (4.1, t, 2.44), (2.3, t + 0.03 * side, 1.35), 0.05, 4)
        # the cylinder, and the rods that turn the wheels.
        car.drum(iron, (2.45, t * 0.93, 1.12), (4.15, t * 0.93, 1.12), 0.44, 14, 0.06)
        car.box(iron, 3.3, t * 0.88, 1.72, 1.5, 0.62, 0.5)
        car.box("steel", 8.85, t * 0.66, 0.74, 5.9, 0.06, 0.15)
        car.tube("steel", (4.2, t * 0.72, 1.12), (5.3, t * 0.72, 1.12), 0.045, 5)
        car.tube("steel", (5.2, t * 0.72, 1.1), (7.9, t * 0.72, 0.76), 0.07, 5)
        car.box("vent", 5.2, t * 0.72, 1.12, 0.45, 0.14, 0.5)
        for s in (5.2, 8.2):
            car.drum(black, (s, t * 0.8, 2.06), (s + 2.2, t * 0.8, 2.06), 0.24, 10, 0.05)
    car.box(black, 9.0, 0, 1.3, 12.6, 1.1, 0.5)
    car.box(iron, 13.4, 0, 2.1, 2.8, 2.5, 1.5)
    car.wheels((6.0, 7.9, 9.8, 11.7), 0.93, True, 22)
    car.wheels((2.15, 4.2), 0.43, True)
    car.wheels((13.7, 15.2), 0.5, True)
    # the cab, with its red windows.
    car.box(iron, 15.8, 0, 2.75, 2.4, 3.02, 2.6)
    car.body(black, [(-1.62, 4.02), (1.62, 4.02), (1.2, 4.42), (0, 4.58), (-1.2, 4.42)], 14.45, 17.25)
    for t in (1.52, -1.52):
        car.box("red", 15.7, t, 3.34, 1.25, 0.04, 0.95)
        for s in (15.4, 16.0):
            car.box("glass", s, t * 1.012, 3.34, 0.48, 0.03, 0.76)
        car.number("amber", "6213", 15.75, t, 2.02, 0.42)
    # the tender: coal in front, then a round tank.
    car.box(black, 22.7, 0, 1.18, 11.0, 2.7, 0.34)
    car.box(iron, 19.5, 0, 2.8, 4.2, 3.05, 2.9)
    car.body(black, [(-1.3, 4.25), (1.3, 4.25), (0.6, 4.62), (-0.7, 4.55)], 17.7, 21.2)
    car.drum(iron, (21.6, 0, 2.72), (27.9, 0, 2.72), 1.4, 24, 0.2)
    for s in (22.9, 24.6, 26.3):
        car.tube(black, (s, 0, 2.72), (s + 0.08, 0, 2.72), 1.42, 24)
    car.drum(black, (25.4, 0, 4.05), (25.4, 0, 4.3), 0.42, 12)
    for t in (1.54, -1.54):
        side = 1 if t > 0 else -1
        # the sign of the railway leans to the right.
        lean = [(-0.62, -0.46), (0.5, -0.62), (0.62, 0.46), (-0.5, 0.62)]
        car.plate("red", [(19.5 - side * x, 3.1 + z) for x, z in lean][::-side], t, 0.02)
        for z, wide in ((0.2, 0.86), (0, 0.7), (-0.2, 0.86)):
            car.box("ivory", 19.5, t + 0.012 * side, 3.1 + z, wide, 0.015, 0.07)
    car.wheels((18.7, 19.9, 21.1, 24.7, 25.9, 27.1), 0.46)
    for s in (19.9, 25.9):
        for t in (0.95, -0.95):
            car.box(black, s, t, 0.6, 3.3, 0.14, 0.34)


def diesel(car):
    """a road switcher of the fifties, dark with gold lines."""
    car.box("dark", 8.5, 0, 1.18, 17, 2.95, 0.36)
    for start, end in ((1.3, 4.2), (6.3, 15.8)):
        car.body("lift", [(-0.88, 1.36), (0.88, 1.36), (0.88, 3.7), (0.6, 4.05), (-0.6, 4.05), (-0.88, 3.7)], start, end)
    car.box("lift", 5.25, 0, 2.75, 2.1, 3.0, 2.8)
    car.body("dark", [(-1.55, 4.14), (1.55, 4.14), (0.9, 4.42), (-0.9, 4.42)], 4.1, 6.4)
    for s in (9.5, 11.6, 13.7):
        car.drum("vent", (s, 0, 4.0), (s, 0, 4.2), 0.55, 14)
    for t in (1.49, -1.49):
        side = 1 if t > 0 else -1
        car.box("amber", 8.5, t, 1.36, 17, 0.02, 0.09)
        car.box("glass", 5.25, t + 0.025 * side, 3.4, 1.3, 0.03, 0.8)
        car.number("amber", "4803", 5.25, t + 0.03 * side, 2.1, 0.4)
        car.box("amber", 11.05, 0.885 * side, 2.2, 9.5, 0.02, 0.07)
        car.box("vent", 13.6, 0.89 * side, 3.2, 3.2, 0.03, 0.75)
        # the handrail of the walkway.
        car.tube("amber", (0.35, t * 0.96, 2.4), (4.1, t * 0.96, 2.4), 0.025, 4)
        car.tube("amber", (6.4, t * 0.96, 2.4), (16.6, t * 0.96, 2.4), 0.025, 4)
        for s in (0.35, 2.2, 4.1, 6.4, 8.4, 10.4, 12.4, 14.4, 16.6):
            car.tube("amber", (s, t * 0.96, 1.36), (s, t * 0.96, 2.4), 0.022, 4)
    for s, step in ((1.29, -1), (15.81, 1)):
        car.box("ivory", s + 0.02 * step, 0, 3.75, 0.04, 0.5, 0.3)
        car.box("red", s + 0.02 * step, 0, 2.75, 0.04, 0.5, 0.5)
    car.box("dark", 8.5, 0, 0.72, 4, 2.2, 0.72)
    car.wheels((2.3, 5.0, 12.0, 14.7), 0.51)
    for s in (3.65, 13.35):
        for t in (0.95, -0.95):
            car.box("dark", s, t, 0.62, 3.6, 0.14, 0.42)
    for s in (0, 17):
        car.box("vent", s, 0, 0.95, 0.7, 0.3, 0.3)


def caboose(car):
    """the red van at the end of a freight train."""
    car.box("dark", 5.4, 0, 1.02, 10.8, 2.7, 0.24)
    car.box("red", 5.4, 0, 2.3, 7.8, 2.9, 2.34)
    car.body("dark", [(-1.6, 3.45), (1.6, 3.45), (0.9, 3.78), (-0.9, 3.78)], 0.2, 10.6)
    car.box("red", 5.6, 0, 4.1, 2.1, 2.3, 0.8)
    car.body("dark", [(-1.3, 4.5), (1.3, 4.5), (0.7, 4.72), (-0.7, 4.72)], 4.3, 6.9)
    for t in (1.46, -1.46):
        for s in (2.6, 4.2, 8.0):
            car.box("ivory", s, t, 2.7, 0.78, 0.03, 0.78)
            car.box("glass", s, t * 1.012, 2.7, 0.62, 0.03, 0.62)
        car.box("glass", 5.6, t * 0.795, 4.12, 1.5, 0.03, 0.42)
        car.number("ivory", "400", 6.1, t, 1.75, 0.34)
        for s in (0.25, 1.4, 9.4, 10.55):
            car.tube("amber", (s, t * 0.95, 1.1), (s, t * 0.95, 3.4), 0.025, 4)
    for s in (0.25, 10.55):
        car.tube("amber", (s, 1.35, 2.1), (s, -1.35, 2.1), 0.025, 4)
    car.wheels((1.9, 3.5, 7.3, 8.9), 0.42)
    for s in (2.7, 8.1):
        for t in (0.95, -0.95):
            car.box("dark", s, t, 0.55, 2.3, 0.14, 0.34)


def sleeper(car):
    """a sleeping car of bright steel."""
    car.body("steel", [(-1.5, 1.0), (1.5, 1.0), (1.52, 3.3), (1.25, 3.85), (0.6, 4.08), (-0.6, 4.08), (-1.25, 3.85), (-1.52, 3.3)], 0, 25.6)
    for t in (1.525, -1.525):
        car.box("red", 12.8, t, 3.24, 25.5, 0.02, 0.26)
        for i in range(11):
            car.box("glass", 2.9 + i * 1.98, t, 2.52, 1.35, 0.03, 0.72)
        for h in (1.25, 1.4, 1.55, 1.7, 1.85):
            car.box("cladding", 12.8, t * 0.997, h, 25.4, 0.05, 0.05)
    for s in (-0.1, 25.7):
        car.box("dark", s, 0, 2.25, 0.3, 1.1, 2.4)
    car.box("dark", 12.8, 0, 0.8, 9, 2.3, 0.6)
    car.wheels((2.2, 4.8, 20.8, 23.4), 0.46)
    for s in (3.5, 22.1):
        for t in (0.95, -0.95):
            car.box("dark", s, t, 0.6, 3.6, 0.14, 0.36)


def crane(car):
    """a small crane on a flat car, with its arm up."""
    car.box("dark", 4.6, 0, 1.05, 9.2, 2.6, 0.3)
    car.wheels((1.4, 2.8, 6.4, 7.8), 0.42)
    car.box("vent", 5.6, 0, 2.15, 3.2, 2.2, 1.9)
    car.box("glass", 3.98, 0.6, 2.4, 0.04, 0.7, 0.7)
    foot, head = ((4.0, 1.5), (-3.0, 10.8))
    along = lambda k, up: (foot[0] + (head[0] - foot[0]) * k + up * 0.8, foot[1] + (head[1] - foot[1]) * k + up * 0.6)
    wide = lambda k: 0.12 + 0.32 * math.sin(math.pi * min(1, 0.12 + k * 0.94))
    ends = [(k / 7, k % 2) for k in range(8)]
    for t in (1, -1):
        for up in (1, -1):
            line = [(*along(k, up * wide(k)), t * wide(k)) for k, _ in ends]
            for (s, h, w), (u, v, x) in itertools.pairwise(line):
                car.tube("dark", (s, w, h), (u, x, v), 0.045, 4)
        for (k, odd), (m, _) in itertools.pairwise(ends):
            a, b = along(k, wide(k) * (1 if odd else -1)), along(m, wide(m) * (-1 if odd else 1))
            car.tube("dark", (a[0], t * wide(k), a[1]), (b[0], t * wide(m), b[1]), 0.03, 4)
    car.tube("vent", (head[0], 0, head[1]), (6.4, 0, 3.2), 0.02, 4)
    car.tube("vent", (head[0], 0, head[1]), (head[0], 0, 5.2), 0.02, 4)
    car.box("amber", head[0], 0, 5.0, 0.24, 0.2, 0.5)


def roundhouse(g):
    """brick with tall windows outside. inside, a ring of dark doors looks at the turntable."""
    walls, centre = g.footprint(ROUNDHOUSE), g.point(TURNTABLE)
    g.polygon("dark", walls, 8)
    for a, b in zip(walls, walls[1:] + walls[:1]):
        axis, long = (b - a).normalized(), (b - a).length
        out, middle = Vector((axis.y, -axis.x, 0)), (a + b) / 2
        inside = (middle - centre).length < 42 and abs(out.dot((middle - centre).normalized())) > 0.8
        g.wall("dark" if inside else "brick", a, b, 0, 8, 5)
        g.wall("dark", a, b, 8, 8.5)
        count = max(1, round(long / 4)) if long > 2.5 else 0
        for k in range(count):
            p, half = a + axis * long * (k + 0.5) / count, long / count / 2 - 0.3
            # the footprint may run either way around.
            for side in (1, -1):
                q = p + out * side * 0.12
                if inside:
                    g.wall("vent", q - axis * half * side, q + axis * half * side, 0.1, 5.1)
                    g.wall("entryglass", q - axis * half * side, q + axis * half * side, 5.5, 7.3, 3)
                    g.box("dark", p + out * side * 0.16 + g.up * 2.6, 0.1, 0.12, 5, math.atan2(axis.y, axis.x))
                else:
                    g.wall("entryglass", q - axis * half * side, q + axis * half * side, 1.4, 5.6, 3)


def coaling_tower(g, city):
    """two concrete silos on legs, with a house of brick across their tops. trains drew their coal below them."""
    a, b = (g.point(p) for p in SILOS)
    middle, way = (a + b) / 2, (b - a).normalized()
    left, angle = Vector((-way.y, way.x, 0)), math.atan2(way.y, way.x)

    def at(s, t, h):
        return middle + way * s + left * t + g.up * h

    # the height of the roof is the one in the survey of the city.
    foot, top, roof = 6.6, 17.4, 21.8
    for end in (a, b):
        g.tube("concrete", end + g.up * foot, end + g.up * (top - 0.6), 4.2, 28)
        g.tube("concrete", end + g.up * (top - 0.6), end + g.up * top, 4.2, 28, 4.38)
        g.tube("concrete", end + g.up * top, end + g.up * (top + 0.02), 4.38, 28, 0.05)
        # the silo narrows to where the coal came out.
        g.tube("stone", end + g.up * 5.2, end + g.up * foot, 2.6, 28, 4.2)
        g.tube("dark", end + g.up * 5.2, end + g.up * 5.19, 2.6, 28, 0.05)
    tall, h = top - foot, (top + foot) / 2
    g.box("concrete", at(0, 0, h), 6.4, 7.5, tall, angle, 4)
    for t in (3.78, -3.78):
        for s in (-1.7, 1.7):
            g.box("stone", at(s, t, h), 0.3, 0.16, tall, angle, 4)
    for s in (-7.2, -2.4, 2.4, 7.2):
        for t in (3.2, -3.2):
            g.box("concrete", at(s, t, foot / 2), 0.9, 0.9, foot, angle, 4)
            city.add_obstacle(at(s, t, 0), 0.6)
        g.box("concrete", at(s, 0, foot - 0.5), 0.8, 6.6, 1, angle, 4)
    for t in (3.2, -3.2):
        g.box("concrete", at(0, t, foot - 0.4), 15, 0.7, 0.8, angle, 4)
    g.box("brick", at(0, 0, (top + roof) / 2), 13.4, 6.2, roof - top, angle, 4)
    g.box("vent", at(0, 0, roof + 0.12), 14.2, 7.0, 0.3, angle)
    for t in (3.12, -3.12):
        for s in (-4.6, -1.6, 1.6, 4.6):
            g.box("glass", at(s, t, top + 2.5), 1.5, 0.05, 2.1, angle)
            g.box("stone", at(s, t, top + 1.4), 1.7, 0.14, 0.16, angle)
    # the ring on the roof that carries the name of the place.
    spots = [middle + g.radial(math.tau * k / 14) * 3 for k in range(14)]
    for p, q in zip(spots, spots[1:] + spots[:1]):
        for z in (0.8, 1.9):
            g.tube("steel", p + g.up * (roof + z), q + g.up * (roof + z), 0.05, 4)
        g.tube("steel", p + g.up * roof, p + g.up * (roof + 1.9), 0.05, 4)


def water_tower(g, city):
    foot = g.point(TANK)
    corners = [foot + g.radial(math.tau * (k + 0.5) / 4) * 3.1 for k in range(4)]
    for p, q in zip(corners, corners[1:] + corners[:1]):
        g.tube("vent", p, p + (foot - p) * 0.12 + g.up * 9.6, 0.17, 6)
        g.tube("vent", p + g.up * 0.6, q + (foot - q) * 0.11 + g.up * 9, 0.04, 4)
        g.tube("vent", q + g.up * 0.6, p + (foot - p) * 0.11 + g.up * 9, 0.04, 4)
        g.tube("vent", p + g.up * 4.8, q + g.up * 4.8, 0.08, 4)
        city.add_obstacle(p, 0.25)
    g.tube("vent", foot, foot + g.up * 9.4, 0.3, 10)
    g.tube("wood", foot + g.up * 9.6, foot + g.up * 14.2, 3.2, 28)
    g.tube("vent", foot + g.up * 9.3, foot + g.up * 9.6, 3.3, 20)
    for h in (10.1, 11.2, 12.4, 13.7):
        g.tube("dark", foot + g.up * h, foot + g.up * (h + 0.1), 3.23, 28)
    g.tube("dark", foot + g.up * 14.2, foot + g.up * 16, 3.5, 28, 0.1)


def turntable(g, city):
    """the bridge that turned the engines. it points at the track of the steam engine."""
    centre, disc = g.point(TURNTABLE), Point(TURNTABLE).buffer(RADIUS, quad_segs=12)
    g.surface("concrete", disc, 0.043, 6)
    rim = disc.buffer(0.5, quad_segs=12).difference(disc)
    g.surface("stone", rim, 0.24)
    g.edges("stone", rim, 0, 0.24)
    city.barriers.append(("bars", 1.15, disc.buffer(0.25, quad_segs=6).exterior))
    way = (g.point(ENGINE[0]) - centre).normalized()
    left, angle = Vector((-way.y, way.x, 0)), math.atan2(way.y, way.x)
    long = 2 * RADIUS - 0.8
    for t in (1.75, -1.75):
        g.box("dark", centre + left * t + g.up * 0.5, long, 0.4, 0.92, angle)
        g.tube("vent", centre + left * t * 1.1 - way * long / 2 + g.up * 1.95, centre + left * t * 1.1 + way * long / 2 + g.up * 1.95, 0.03, 4)
        for i in range(15):
            p = centre + left * t * 1.1 + way * long * (i / 14 - 0.5)
            g.tube("vent", p + g.up * 0.95, p + g.up * 1.95, 0.03, 4)
        g.box("steel", centre + left * 0.73 * (1 if t > 0 else -1) + g.up * 0.99, long, 0.07, 0.12, angle)
    g.box("wood", centre + g.up * 0.88, long, 3.1, 0.1, angle, 1.2)
    g.tube("vent", centre, centre + g.up * 0.5, 1.6, 16)
    city.add_obstacle(centre, 1.5)


# each track from the turntable outwards.
ENGINE = ((-51.3, 436.2), (-86.4, 396.0))
UNDER = ((-54.0, 428.0), (-78.1, 392.7))
STRAIGHT = ((-57.5, 448.2), (-100.6, 446.9))
EAST = ((-56.8, 454.5), (-129.6, 477.5))
FAR = ((-55.0, 458.6), (-100.3, 485.6))


def build(g, city):
    yard = Point(TURNTABLE).buffer(27, quad_segs=12).union(LineString([ENGINE[0], ENGINE[1]]).buffer(6)).union(LineString(SILOS).buffer(8))
    yard = yard.difference(Point(TURNTABLE).buffer(RADIUS, quad_segs=12)).difference(city.structures).difference(city.asphalt.buffer(4.9))
    g.surface("brick", yard.simplify(0.05), 0.036, 3)
    # the broad concrete walk around the trains. the survey has only its middle.
    ring = max((LineString(p) for p in city.data["paths"] if Point(TURNTABLE).distance(LineString(p)) < 60), key=lambda line: line.length)
    walk = ring.buffer(3.1, quad_segs=3).difference(yard).difference(city.structures).difference(city.asphalt.buffer(4.9))
    g.surface("path", walk.simplify(0.05), 0.031, 3)
    roundhouse(g)
    turntable(g, city)
    coaling_tower(g, city)
    water_tower(g, city)
    canopy = Polygon(next(b["points"] for b in city.data["buildings"] if b["id"] == CANOPY))
    g.edges("entryglass", canopy, 0, 3.3, 4)
    g.surface("concrete", canopy, 3.3)
    steam(Car(g, city, ENGINE, 2.5, 28.3))
    crane(Car(g, city, UNDER, 1.0, 9.2))
    sleeper(Car(g, city, STRAIGHT, 6, 25.6))
    diesel(Car(g, city, EAST, 5, 17))
    caboose(Car(g, city, EAST, 23.5, 10.8))
