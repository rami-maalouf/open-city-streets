"""Points, boards and boxes for the flight deck."""

import math

from mathutils import Quaternion, Vector

# what covers a face: its colour on a screen, how rough it is and how much of a metal.
# the shader of deck/airliner-cockpit.js reads this list, so new ones go to its end.
FINISHES = {
    "panel": (97, 108, 125, 0.55, 0),
    "bezel": (146, 153, 162, 0.45, 0),
    "soft": (25, 25, 27, 0.82, 0),
    "plastic": (24, 24, 26, 0.42, 0),
    "frame": (88, 92, 98, 0.6, 0),
    "liner": (186, 176, 158, 0.8, 0),
    "wall": (104, 108, 114, 0.75, 0),
    "carpet": (46, 45, 45, 1.0, 0),
    "fleece": (158, 148, 132, 1.0, 0),
    "leather": (92, 98, 112, 0.5, 0),
    "white": (214, 212, 204, 0.5, 0),
    "red": (170, 24, 20, 0.45, 0),
    "yellow": (222, 168, 20, 0.5, 0),
    "metal": (168, 170, 172, 0.32, 1),
    "key": (30, 32, 35, 0.6, 0),
    "lamp": (255, 214, 160, 0.6, 0),
    "alert": (20, 20, 21, 0.4, 0),
    "text": (6, 9, 8, 0.1, 0),
    "standby": (6, 7, 9, 0.1, 0),
    "clock": (6, 7, 9, 0.1, 0),
    "screen0": (5, 6, 8, 0.08, 0),
    "screen1": (5, 6, 8, 0.08, 0),
    "screen2": (5, 6, 8, 0.08, 0),
    "screen3": (5, 6, 8, 0.08, 0),
    "screen4": (5, 6, 8, 0.08, 0),
    "gear locked": (20, 20, 21, 0.4, 0),
    "gear moving": (20, 20, 21, 0.4, 0),
}
NAMES = list(FINISHES)
# what moves: nothing, the two yokes, the levers of power, flaps and gear, the two wipers.
PARTS = (
    "room",
    "yoke left",
    "yoke right",
    "power",
    "flaps",
    "gear",
    "wiper left",
    "wiper right",
)


class Shape:
    """All faces of the room. The game counts x to starboard, y up and z to the tail."""

    def __init__(self):
        self.points, self.faces, self.traits, self.inks = [], [], [], []

    def add(self, points, faces, finish, part="room", ink=None):
        base = len(self.points)
        self.points += points
        self.inks += ink or [(0, 0)] * len(points)
        self.faces += [[base + i for i in face] for face in faces]
        self.traits += [(NAMES.index(finish), PARTS.index(part))] * len(faces)

    def skin(self, rings, finish, part="room", caps="both", loop=True, ink=None):
        """Close the gaps between rings that turn left when you look at their end."""
        n, faces = len(rings[0]), []
        for i in range(len(rings) - 1):
            for j in range(n if loop else n - 1):
                a, b = i * n + j, i * n + (j + 1) % n
                faces.append((a, b, b + n, a + n))
        if caps in ("both", "start"):
            faces.append(tuple(reversed(range(n))))
        if caps in ("both", "end"):
            faces.append(tuple(range((len(rings) - 1) * n, len(rings) * n)))
        self.add([p for ring in rings for p in ring], faces, finish, part, ink)

    def rod(self, points, radii, finish, part="room", sides=8, flat=1.0, across=None):
        """A bar along some points. flat squeezes it in the direction across."""
        points = [Vector(p) for p in points]
        radii = radii if isinstance(radii, (list, tuple)) else [radii] * len(points)
        ways = [
            (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
            for i in range(len(points))
        ]
        side = Vector(across) if across else ways[0].orthogonal()
        rings = []
        for point, way, radius in zip(points, ways, radii, strict=True):
            side = (side - way * side.dot(way)).normalized()
            up = way.cross(side)
            rings.append(
                [
                    point
                    + side * (radius * flat * math.cos(a))
                    + up * (radius * math.sin(a))
                    for a in (math.tau * j / sides for j in range(sides))
                ]
            )
        self.skin(rings, finish, part)

    def pillow(
        self, middle, half, finish, part="room", turn=0.0, square=3.6, around=20, up=9
    ):
        """A soft box: a ball that swells towards the corners. turn leans it to the tail."""
        lean, middle = Quaternion((1, 0, 0), turn), Vector(middle)
        sides = [half[1] * p.y for p in evenly(square, half[0], half[1], up)]
        ring = evenly(square, half[0], half[2], around, 4)[:-1]
        rings = []
        for y in sides:
            wide = (1 - min(abs(y / half[1]), 0.999) ** square) ** (1 / square)
            rings.append(
                [
                    middle
                    + lean @ Vector((half[0] * p.x * wide, y, -half[2] * p.y * wide))
                    for p in ring
                ]
            )
        self.skin(rings, finish, part)


def evenly(square, a, b, steps, quarters=2):
    """Points at even distances along a rounded square, from its lowest point on."""
    swell = lambda x: math.copysign(abs(x) ** (2 / square), x)
    fine = [math.pi / 2 * (quarters * k / 240 - 1) for k in range(241)]
    curve = [Vector((swell(math.cos(t)), swell(math.sin(t)))) for t in fine]
    way = [0.0]
    for p, q in zip(curve, curve[1:], strict=False):
        way.append(way[-1] + math.hypot((q.x - p.x) * a, (q.y - p.y) * b))
    points, k = [], 0
    for n in range(steps + 1):
        goal = way[-1] * n / steps
        while k < 239 and way[k + 1] < goal:
            k += 1
        points.append(
            curve[k].lerp(
                curve[k + 1], (goal - way[k]) / max(way[k + 1] - way[k], 1e-9)
            )
        )
    return points


def rounded(corners, radius, steps=2):
    """Cut the corners of an outline into small arcs."""
    points = []
    for i, corner in enumerate(corners):
        corner = Vector(corner)
        ways = [Vector(corners[k]) - corner for k in (i - 1, (i + 1) % len(corners))]
        a, b = (
            corner + way.normalized() * min(radius, 0.49 * way.length) for way in ways
        )
        for k in range(steps + 1):
            t = k / steps
            points.append(a * (1 - t) ** 2 + corner * (2 * t * (1 - t)) + b * t**2)
    return points


def inset(outline, width):
    """Move every edge of an outline inwards."""
    points = []
    for i, point in enumerate(outline):
        before = (point - outline[i - 1]).normalized()
        after = (outline[(i + 1) % len(outline)] - point).normalized()
        middle = Vector((-before.y - after.y, before.x + after.x))
        points.append(point + middle * (width * 2 / max(middle.length_squared, 1)))
    return points


def rect(u, v, width, height):
    x, y = width / 2, height / 2
    return [
        Vector(p)
        for p in ((u - x, v - y), (u + x, v - y), (u + x, v + y), (u - x, v + y))
    ]


class Board:
    """A flat board with a place on the sheet of labels. u runs right, v up and w to you."""

    sheet = []

    def __init__(
        self, shape, middle, up, size, density=1.5, right=(1, 0, 0), share=None
    ):
        self.shape, self.middle, self.size, self.density = (
            shape,
            Vector(middle),
            size,
            density,
        )
        self.right, self.up = Vector(right).normalized(), Vector(up).normalized()
        self.out = self.right.cross(self.up)
        # two boards with the same labels share one place.
        self.paint = share.paint if share else []
        self.home = share.home if share else self
        if not share:
            Board.sheet.append(self)

    def place(self, u, v, w=0.0):
        return self.middle + self.right * u + self.up * v + self.out * w

    def texel(self, u, v):
        # the corner on the sheet is known when all boards are packed.
        return (self.home, u, v)

    # paint: words with their height, or an outline, in one of the three colours of the sheet.
    def label(self, u, v, words, size=2.6, colour="white"):
        self.paint.append((colour, [(u, v)], size, words))

    def patch(self, outline, colour):
        self.paint.append((colour, outline))

    def line(self, points, colour="white", width=0.0007):
        for a, b in zip(points, points[1:], strict=False):
            a, b = Vector(a), Vector(b)
            way = (b - a).normalized() * width / 2
            side = Vector((-way.y, way.x))
            self.patch(
                [a - way - side, b + way - side, b + way + side, a - way + side], colour
            )

    def border(self, u, v, width, height, colour="black", thick=0.0012):
        corners = rect(u, v, width, height)
        self.line([*corners, corners[0]], colour, thick)

    def stripes(self, u, v, width, height, step=0.011):
        """Black and yellow, as around everything that you must not touch by accident."""
        self.patch(rect(u, v, width, height), "yellow")
        long = max(width, height)
        x, y = Vector((1, 0)) if width >= height else Vector((0, 1)), min(
            width, height
        ) / 2
        z = Vector((-x.y, x.x))
        for k in range(int(long / step)):
            a = x * (k * step - long / 2 + step * 0.2) + Vector((u, v))
            half = x * (step * 0.5)
            lean = x * min(y, step * 0.3)
            self.patch(
                [
                    a - z * y,
                    a + half - z * y,
                    a + half + lean + z * y,
                    a + lean + z * y,
                ],
                "black",
            )

    # shapes that stand on the board.
    def plate(self, outline, top, finish, base=0.0, edge=0.0015, part="room"):
        inner = inset(outline, edge)
        rings = [(outline, base), (outline, top - edge), (inner, top)]
        self.shape.skin(
            [[self.place(u, v, w) for u, v in points] for points, w in rings],
            finish,
            part,
            "end",
            ink=[self.texel(u, v) for points, _ in rings for u, v in points],
        )

    def lid(self, outline, top, finish):
        """The same with sharp edges, for the many small things."""
        self.shape.skin(
            [[self.place(u, v, w) for u, v in outline] for w in (0, top)],
            finish,
            caps="end",
            ink=[self.texel(u, v) for _ in range(2) for u, v in outline],
        )

    def block(
        self,
        u,
        v,
        width,
        height,
        top,
        finish,
        base=0.0,
        corner=0.002,
        edge=0.0008,
        steps=1,
        part="room",
    ):
        self.plate(
            rounded(rect(u, v, width, height), corner, steps),
            top,
            finish,
            base,
            edge,
            part,
        )

    def lathe(self, u, v, profile, finish, sides=12, part="room", caps="end"):
        rings = [
            [
                (
                    u + r * math.cos(math.tau * j / sides),
                    v + r * math.sin(math.tau * j / sides),
                    w,
                )
                for j in range(sides)
            ]
            for r, w in profile
        ]
        self.shape.skin(
            [[self.place(*p) for p in ring] for ring in rings],
            finish,
            part,
            caps,
            ink=[self.texel(p[0], p[1]) for ring in rings for p in ring],
        )

    def screw(self, u, v, r=0.0026):
        self.lathe(u, v, [(r, 0), (r * 0.6, r * 0.45)], "metal", 5)

    def button(self, u, v, width=0.016, height=0.016, finish="key"):
        self.lid(rect(u, v, width, height), 0.0038, finish)
        self.border(u, v, width + 0.001, height + 0.001)

    def knob(
        self, u, v, r=0.0085, height=0.014, turn=0.6, finish="plastic", part="room"
    ):
        self.lathe(
            u,
            v,
            [(r * 1.15, 0), (r * 0.98, height * 0.3), (r * 0.84, height)],
            finish,
            9,
            part,
        )
        way = Vector((math.sin(turn), math.cos(turn)))
        side = Vector((way.y, -way.x)) * r * 0.1
        a, b = Vector((u, v)) + way * r * 0.1, Vector((u, v)) + way * r * 0.76
        mark = [
            self.place(*p, height + 0.0004)
            for p in (a + side, b + side, b - side, a - side)
        ]
        self.shape.add(mark, [(0, 1, 2, 3)], "white", part)

    def switch(self, u, v, up=True, tip="metal"):
        self.lathe(u, v, [(0.0052, 0), (0.0045, 0.003)], "metal", 6)
        lean = 0.0065 if up else -0.0065
        ends = [(0, 0.002, 0.0016), (lean, 0.018, 0.0026)]
        self.shape.rod(
            [self.place(u, v + a, w) for a, w, _ in ends],
            [r for *_, r in ends],
            tip,
            sides=5,
        )

    def screen(
        self,
        u,
        v,
        width,
        height,
        hole,
        finish,
        top=0.012,
        bezel="bezel",
        corner=0.01,
        up=0.0,
    ):
        """A frame around a glass. The glass counts from nought to one, not on the sheet."""
        outer = rounded(rect(u, v, width, height), corner, 3)
        inner = rounded(rect(u, v + up, *hole), 0.004, 3)
        rings = [
            (outer, 0),
            (outer, top - 0.0025),
            (inset(outer, 0.0025), top),
            (inner, top),
            (inset(inner, 0.002), top - 0.005),
        ]
        self.shape.skin(
            [[self.place(a, b, w) for a, b in points] for points, w in rings],
            bezel,
            caps="none",
            ink=[self.texel(a, b) for points, _ in rings for a, b in points],
        )
        glass = rect(u, v + up, *hole)
        self.shape.add(
            [self.place(a, b, top - 0.0045) for a, b in glass],
            [(0, 1, 2, 3)],
            finish,
            # the exporter counts from the top, so the shader gets nought at the lower left corner.
            ink=(
                [(0, 1), (1, 1), (1, 0), (0, 0)]
                if finish != "text"
                else [self.texel(a, b) for a, b in glass]
            ),
        )
        for a in (-1, 1):
            for b in (-1, 1):
                spot = Vector(
                    (u + a * (width / 2 - 0.007), v + b * (height / 2 - 0.007))
                )
                self.shape.skin(
                    [
                        [
                            self.place(
                                spot.x + r * math.cos(t), spot.y + r * math.sin(t), w
                            )
                            for t in (math.tau * j / 5 for j in range(5))
                        ]
                        for r, w in ((0.0027, top - 0.001), (0.0018, top + 0.0009))
                    ],
                    "metal",
                    caps="end",
                )


class Drum(Board):
    """A board that is bent around a rod: v runs over the round top towards the nose."""

    def __init__(self, shape, middle, radius, size, density):
        super().__init__(shape, middle, (0, 0, -1), size, density)
        self.radius = radius

    def place(self, u, v, w=0.0):
        a = -v / self.radius
        return self.middle + Vector(
            (u, math.cos(a) * (self.radius + w), math.sin(a) * (self.radius + w))
        )
