"""financial district silhouettes and the ferry building arcade in local metres."""

from math import cos, pi, sin

from shapely import Polygon

PYRAMID, SALESFORCE, FERRY = 24222973, 431972186, 558731934


def custom_ids(data):
    return {PYRAMID, SALESFORCE, FERRY}


def build(b, city):
    buildings = {
        r["id"]: Polygon(r["points"]).centroid
        for r in city.data["buildings"]
        if r["id"] in custom_ids(city.data)
    }

    def centre(key):
        return b.point(buildings[key].coords[0])

    # taper each floor of the pyramid, with exposed ribs and two vertical wings.
    base = centre(PYRAMID)
    a = 0.1576

    def radius(z):
        return 26.9 * (260 - z) / 260

    for i in range(4):
        axis = b.radial(a + i * pi / 2)
        out = b.radial(a + (i - 1) * pi / 2)

        def at(s, z, out=out, axis=axis):
            return base + (out + axis * s) * radius(z) + b.up * z

        for z in range(12, 204, 4):
            for start, end, mat in (
                (z, z + 2.2, "pyramidglass"),
                (z + 2.2, z + 4, "quartz"),
            ):
                b.quad(mat, at(-1, start), at(1, start), at(1, end), at(-1, end))
        for j in range(-14, 15):
            b.tube("quartz", at(j / 14, 12), at(j / 14, 204), 0.32, 5, 0.12)
        for j in range(-3, 4):
            p = at(j / 4, 12)
            for k in (-1, 1):
                b.tube("quartz", p, at((j + k) / 4, 0), 0.64)
        b.quad("quartz", at(-1, 204), at(1, 204), at(1, 259.9), at(-1, 259.9))
        if i in (0, 2):
            b.box("quartz", base + out * 11 + b.up * 144, 8.8, 6, 88, a)
            for j in range(5):
                b.box(
                    "steel",
                    base + out * 14.1 + axis * (j - 2) * 1.6 + b.up * 158,
                    0.33,
                    0.28,
                    57,
                    a,
                )
    b.box("entryglass", base + b.up * 6, 35, 35, 12, a)
    b.box("quartz", base + b.up * 11.6, 53, 53, 1.1, a)
    b.tube("ferrylight", base + b.up * 258, base + b.up * 260, 0.44)

    # rounded square plan and luminous crown of salesforce tower.
    base = centre(SALESFORCE)

    def ring(z):
        w = 26.5 - 7.9 * (z / 326) ** 2.3
        points = []
        for k in range(64):
            angle = k * pi / 32

            def f(v):
                return (1 if v >= 0 else -1) * abs(v) ** 0.68

            p = b.radial(0.7) * f(cos(angle)) + b.radial(0.7 + pi / 2) * f(sin(angle))
            points.append(base + p * w + b.up * z)
        return points

    for z in range(0, 326, 5):
        for lo, hi, mat in [
            (z, z + 4.6, "bayglass" if z < 285 else "crown"),
            (z + 4.6, z + 5, "rim"),
        ]:
            if lo >= 326:
                continue
            l, h = ring(lo), ring(min(326, hi))
            for i in range(64):
                b.quad(mat, l[i - 1], l[i], h[i], h[i - 1])
    b.polygon("roofedge", ring(326), 326)
    ferry(b, centre(FERRY))


class Side:
    """one side of a building: x runs along it to the right, y stands out of it and z goes up."""

    def __init__(self, b, middle, angle, mat):
        self.b, self.middle, self.angle, self.mat = b, middle, angle, mat
        self.along, self.out = b.radial(angle), b.radial(angle - pi / 2)

    def __call__(self, x, y, z):
        return self.middle + self.along * x + self.out * y + self.b.up * z

    def slab(self, x0, x1, z0, z1, y0, y1, mat=None):
        middle = self((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
        self.b.box(mat or self.mat, middle, x1 - x0, y1 - y0, z1 - z0, self.angle)

    def face(self, x0, x1, z0, z1, y=0, mat=None, panes=None):
        u, v = panes or (x1 - x0, z1 - z0)
        corners = (self(x, y, z) for x, z in ((x0, z0), (x1, z0), (x1, z1), (x0, z1)))
        self.b.quad(mat or self.mat, *corners, uv=[(0, 0), (u, 0), (u, v), (0, v)])

    def slope(self, x0, x1, start, end, mat):
        """a roof from one height and distance to another."""
        (y0, z0), (y1, z1) = start, end
        self.b.quad(mat, self(x0, y0, z0), self(x1, y0, z0), self(x1, y1, z1), self(x0, y1, z1), 3)

    def arch(self, x, left, right, low, sill, spring, top, r, depth, rim=0, steps=10):
        """a wall with a round opening, the depth of the opening and a moulding around its head."""
        quad, mat = self.b.quad, self.mat
        self.face(left, x - r, low, top)
        self.face(x + r, right, low, top)
        if sill > low:
            self.face(x - r, x + r, low, sill)
            quad(mat, *(self(x + i * r, j, sill) for i, j in ((-1, 0), (1, 0), (1, -depth), (-1, -depth))))
        for i, j, k in ((x - r, 0, -depth), (x + r, -depth, 0)):
            quad(mat, self(i, j, sill), self(i, k, sill), self(i, k, spring), self(i, j, spring))
        for step in range(steps):
            (c, s), (d, t) = ((-cos(pi * n / steps), sin(pi * n / steps)) for n in (step, step + 1))

            def bent(radius, y, c=c, s=s, d=d, t=t):
                return self(x + c * radius, y, spring + s * radius), self(x + d * radius, y, spring + t * radius)

            (a, b), (e, f) = bent(r, rim / 2), bent(r, -depth)
            quad(mat, a, e, f, b)
            quad(mat, *bent(r, 0), self(x + d * r, 0, top), self(x + c * r, 0, top))
            if rim:
                g, h = bent(r + rim, rim / 2)
                i, j = bent(r + rim, 0)
                quad(mat, a, b, h, g)
                quad(mat, g, h, j, i)


def ferry(b, centre):
    """a long pale hall: a round window over each arch of the arcade, a porch and the clock tower."""
    a, stone = 0.634, "ferrystone"
    low, high, eaves = 6.1, 13.4, 15

    def side(s, d, turn=0, mat=stone):
        middle = centre + b.radial(a) * s + b.radial(a - pi / 2) * d
        return Side(b, middle, a + turn * pi / 2, mat)

    def globe(at, x, y, z):
        for z0, z1, r0, r1 in ((z - 0.2, z, 0.08, 0.2), (z, z + 0.2, 0.2, 0.08)):
            b.tube("ferrylight", at(x, y, z0), at(x, y, z1), r0, 6, r1)

    def flag(at, x, y, z, tall, which):
        """a pole and a cloth in three folds. the flags lie side by side in the lower half of the picture."""
        b.tube("rim", at(x, y, z), at(x, y, z + tall), 0.07, 5, 0.04)
        for i, (p, q) in enumerate(((0, 0.5), (0.5, 0.1), (0.1, 0.6))):
            u, v = (which + i / 3) / 6, (which + (i + 1) / 3) / 6
            corners = (at(x + j * 1.1, y + d, z + tall - k) for j, d, k in ((i, p, 2), (i + 1, q, 2.1), (i + 1, q, 0.2), (i, p, 0.1)))
            b.quad("portname", *corners, uv=[(u, 0), (v, 0), (v, 0.5), (u, 0.5)])

    def wing(at, start, end, bays, r=1.55, steps=10):
        w = (end - start) / bays
        for i in range(bays):
            x, half = start + w * (i + 0.5), w / 2
            at.arch(x, x - half, x + half, 0, 0, 3.2, low, r, 0.9, 0, steps)
            for z0, z1, y in ((0, 0.8, 0.14), (3, 3.3, 0.12)):
                at.slab(x + r, x + w - r if i < bays - 1 else x + half, z0, z1, 0, y)
            globe(at, x, -1.7, 3.8)
            # tall windows of three lights, with a fan above the rail.
            g = r - 0.2
            at.arch(x, x - half, x + half, low, 7.3, 11, high, g, 0.55, 0.36, steps)
            at.face(x - g, x + g, 7.3, 11 + g, -0.5, "ferryglass", (3, 4))
            for m in (-g / 3, g / 3):
                at.face(x + m - 0.09, x + m + 0.09, 7.3, 11 + g, -0.4)
            for z in (9.3, 10.9):
                at.face(x - g, x + g, z, z + 0.24, -0.38)
            if i:
                at.slab(x - half - 0.36, x - half + 0.36, 6.9, 10.7, 0, 0.24)
                at.slab(x - half - 0.5, x - half + 0.5, 10.7, 11.1, 0, 0.36)
        # the shops behind the arcade.
        at.face(start, end, 0, 5.1, -3.6, "ferryglass", ((end - start) / 1.5, 2))
        b.quad(stone, *(at(x, y, 5.1) for x, y in ((start, 0), (start, -3.6), (end, -3.6), (end, 0))))
        for z0, z1, y in ((low, 6.7, 0.3), (6.7, 6.9, 0.45), (high, 13.9, 0.3), (13.9, 14.5, 0.7), (14.5, eaves, 1.2)):
            at.slab(start, end, z0, z1, 0, y)

    def porch(at, x0, x1):
        """an entrance under three small windows."""
        x, w = (x0 + x1) / 2, 2.9
        at.arch(x, x0, x1, 0, 0, 3.7, 14.3, 1.9, 1.2, 0.4)
        at.face(x - 1.9, x + 1.9, 0, 5.6, -1.2, "ferryglass", (3, 3))
        at.face(x - w, x + w, 9.4, 12, 0.02, "ferryglass", (6, 2))
        for i in range(4):
            at.slab(x - w + i * w / 1.5 - 0.4, x - w + i * w / 1.5 + 0.4, 9.1, 12.2, 0, 0.3)
        for z in (9, 12):
            at.slab(x - w - 0.6, x + w + 0.6, z, z + 0.45, 0, 0.42)

    # the wings on both sides of the porch, the quay and the two ends.
    left, right, front, back, end = -22.5, 20.8, 22.5, -24.7, 100.6
    wing(side(0, front), -end, left, 17)
    wing(side(0, front), right, end, 17)
    wing(side(0, back, 2), -end, end, 26, 2.7, 8)
    deep = (front - back) / 2
    ridge, rise = 7.5, 19.4
    for turn, s in ((1, end), (3, -end)):
        at = side(s, front - deep, turn)
        wing(at, -deep, -5, 4)
        wing(at, 5, deep, 4)
        at.arch(0, -5, 5, 0, 0, 9.6, eaves, 3.6, 1.2, 0.6, 14)
        at.face(-3.6, 3.6, 0, 13.2, -1.2, "ferryglass", (5, 8))
        for z0, z1, w in ((eaves, rise, deep), (rise, 21, ridge)):
            top = ridge if w == deep else w
            b.quad(stone, at(-w, 0, z0), at(w, 0, z0), at(top, 0, z1), at(-top, 0, z1))
        b.quad(stone, at(-ridge, 0, 21), at(ridge, 0, 21), at(0, 0, 22.6), at(0, 0, 22.6))
    # a low roof, and the long skylight on its ridge.
    for turn, d in ((0, front), (2, back)):
        at = side(0, d, turn)
        at.slope(-end, end, (1.2, eaves), (ridge - deep, rise), "seam")
        at.face(-end, end, rise, 21, ridge - deep, "ferryglass", (100, 1))
        at.slope(-end, end, (ridge - deep + 0.5, 21), (-deep, 22.6), "seam")
    sign = side(0, back, 2)
    for x, w, u0, u1 in ((-21, 15, 0, 1 / 3), (24, 30, 1 / 3, 1)):
        b.quad("portname", *(sign(x + i * w / 2, -14, z) for i, z in ((-1, 23.6), (1, 23.6), (1, 26.6), (-1, 26.6))), uv=[(u0, 0.5), (u1, 0.5), (u1, 1), (u0, 1)])
        sign.slab(x - w / 2, x + w / 2, 23.4, 23.6, -14.1, -13.9, "rim")
        for i in range(int(w / 3) + 1):
            b.tube("rim", sign(x - w / 2 + 3 * i, -14, 21), sign(x - w / 2 + 3 * i, -14, 26.4), 0.06, 4)

    # three great arches between pairs of columns.
    middle, half, d = (left + right) / 2, (right - left) / 2, 31.5
    at = side(middle, d)
    for x in (-9.2, 0, 9.2):
        at.arch(x, x - 4.6, x + 4.6, 0, 0, 9.4, 14.3, 3.1, 2.2, 0.5, 14)
        at.face(x - 3.1, x + 3.1, 5, 12.5, -2.1, "ferryglass", (6, 5))
        at.slab(x - 3.1, x + 3.1, 4.4, 5, -2.2, -1.7)
        at.face(x - 3.1, x + 3.1, 0, 4.4, -2.15, "ferryglass")
        for i in (-1, 1):
            at.slab(x + i * 1.55 - 0.12, x + i * 1.55 + 0.12, 0, 12.2, -2.2, -1.9)
            globe(at, x + i * 1.2, -1.4, 3.7)
    for x in (-13.8, -4.6, 4.6, 13.8):
        at.slab(x - 1.35, x + 1.35, 0, 1.6, 0, 1.4)
        at.slab(x - 1.4, x + 1.4, 13.6, 14.3, 0, 1.4)
        for i in (-0.7, 0.7):
            b.tube(stone, at(x + i, 0.75, 1.6), at(x + i, 0.75, 13.6), 0.5, 10, 0.42)
    porch(at, -half, -13.8)
    porch(at, 13.8, half)
    for turn, s in ((1, right), (3, left)):
        flank = side(s, (d + front) / 2, turn)
        porch(flank, -4.5, 4.5)
    # the entablature goes around the three free sides, under a plain parapet.
    for z0, z1, y in ((14.3, 15.7, 1.4), (15.7, 16.1, 1.9), (16.1, 16.6, 2.4), (16.6, 18.9, 0.6)):
        at.slab(-half - y, half + y, z0, z1, front - d, y)

    # the tower: a plain shaft, the clocks and three open storeys that grow smaller.
    s, d = middle, 17.5
    foot = side(s, d)

    def storey(z0, z1, w, mat=stone):
        b.box(mat, foot(0, 0, (z0 + z1) / 2), w, w, z1 - z0, a)

    for z0, z1, w in (
        (12, 44.4, 11.2),
        (18, 20, 11.9),
        (44.4, 45, 12),
        (45, 45.6, 13),
        (45.6, 47.6, 11.6),
        (47.6, 48.2, 13),
        (53.6, 55.3, 12),
        (55.3, 55.9, 13.6),
        (55.9, 56.5, 9.4),
        (60.2, 61.3, 8.8),
        (61.3, 61.8, 10),
    ):
        storey(z0, z1, w)
    storey(48.2, 53.6, 7.6, "ferryglass")
    storey(56.5, 60.2, 5.4, "ferryglass")
    for turn in range(4):
        at = side(s, d, turn)
        for x in (-1.6, 1.6):
            for z in (23, 28):
                at.face(x - 0.24, x + 0.24, z, z + 2, 5.63, "lift")
        for x in (-3.4, 0, 3.4):
            at.face(x - 0.6, x + 0.6, 46.1, 47.1, 5.83, "lift")
        for i in (-1, 1):
            at.slab(i * 5.1 - 0.5, i * 5.1 + 0.5, 20, 44.4, 5.6, 5.85)
        at.face(-3.6, 3.6, 34.8, 42, 5.75, "portclock", (1, 1))
        at.slab(-5.9, -4.2, 48.2, 53.6, 4.2, 5.9)
        at.slab(-4.2, -3.1, 56.5, 60.2, 3.1, 4.2)
        for x in (-2.55, -0.85, 0.85, 2.55):
            b.tube(stone, at(x, 5.2, 48.2), at(x, 5.2, 53.6), 0.42, 8, 0.36)
        for x in (-1.1, 1.1):
            b.tube(stone, at(x, 3.7, 56.5), at(x, 3.7, 60.2), 0.32, 8, 0.28)
    for z0, z1, r0, r1, mat in (
        (61.8, 62.7, 3.3, 3.3, stone),
        (62.7, 65.6, 1.7, 1.7, "ferryglass"),
        (65.6, 66.6, 3, 3.3, stone),
        (66.6, 67, 3.3, 2.2, stone),
        (67, 69.2, 1.1, 1.1, "ferryglass"),
        (69.2, 69.9, 2, 2.3, stone),
        (69.9, 71.8, 2.3, 0.4, stone),
    ):
        b.tube(mat, foot(0, 0, z0), foot(0, 0, z1), r0, 12, r1)
    b.polygon(stone, [foot(3.3 * cos(pi * i / 6), 3.3 * sin(pi * i / 6), 0) for i in range(12)], 62.7)
    for z0, z1, r, thick in ((62.7, 65.6, 2.7, 0.3), (67, 69.2, 1.7, 0.2)):
        for i in range(8):
            x, y = r * cos(pi * i / 4), r * sin(pi * i / 4)
            b.tube(stone, foot(x, y, z0), foot(x, y, z1), thick, 6)
    flag(foot, 0, 0, 71.8, 7, 0)
    for x, y, z, which in ((-72, 0.6, eaves, 1), (-46, 0.6, eaves, 3), (45, 0.6, eaves, 4), (71, 0.6, eaves, 2)):
        flag(side(0, front), x, y, z, 9, which)
    for x, which in ((-12, 1), (12, 3)):
        flag(side(middle, 31.5), x, -0.6, 18.9, 8, which)
