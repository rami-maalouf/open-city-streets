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


def ferry(b, centre):
    a = 0.634
    axis = b.radial(a)
    out = b.radial(a - pi / 2)
    centre = centre + out * 17

    def at(s, d, h):
        return centre + axis * s + out * d + b.up * h

    def box(mat, s, d, z, w, depth, h):
        b.box(mat, at(s, d, z), w, depth, h, a)

    def arch(s, d, w, z, r):
        for j in range(12):
            x, y = pi * j / 12, pi * (j + 1) / 12
            b.tube(
                "quartz",
                at(s + w * cos(x), d, z + w * sin(x)),
                at(s + w * cos(y), d, z + w * sin(y)),
                r,
            )

    box("ferrystone", 0, -17, 7.4, 194, 32, 14.8)
    box("entryglass", 0, -0.98, 6.5, 192, 0.18, 12.7)
    for i in range(-11, 12):
        s = i * 8.25
        arch(s, 0, 4.1, 6.5, 0.46)
        for j in (-1, 1):
            box("quartz", s + j * 4, 0, 5.3, 0.82, 1.1, 10.6)
            box("ferrystone", s + j * 4, 0, 0.8, 1, 1.45, 1.6)
            box("quartz", s + j * 4, 0, 6.25, 1.35, 1.6, 0.6)
        box("ferrylight", s, -0.65, 5.5, 6.8, 0.18, 0.19)
        box("lift", s, 0, 11.85, 6.4, 0.35, 1.4)
        for j in range(-2, 3):
            box("quartz", s + j * 1.15, 0.32, 11.85, 0.25, 0.46, 1.5)
    for h in (10.6, 12.9, 14.4):
        box("quartz", 0, -15, h, 195, 32, 0.52)
    for i in (-1, 1):
        box("ferrystone", i * 91, -15, 8.4, 12, 34, 16.8)
        box("rim", i * 91, -15, 16.9, 13, 35, 0.6)
        b.quad(
            "copper",
            at(-97, -15, 19.9),
            at(97, -15, 19.9),
            at(97, -15 + i * 16, 14.7),
            at(-97, -15 + i * 16, 14.7),
        )
    # the clock faces look inland, across the bay and along the promenade.
    box("ferrystone", 0, -3, 30, 12.6, 13.2, 38)
    box("ferrystone", 0, -3, 11, 23, 15, 21)
    for s in (-6.6, 0, 6.6):
        box("entryglass", s, 4.56, 5.9, 5.4, 0.24, 11.8)
        arch(s, 4.88, 2.84, 9, 0.42)
    b.wall("portname", at(-10, 4.58, 0), at(10, 4.58, 0), 14, 18, fit=True)
    for h, w in ((20, 24), (22, 17), (37, 14), (48, 15), (57, 13), (63, 9)):
        box("quartz", 0, -3, h, w, w, 0.73)
    for k in range(4):
        u = b.radial(a + k * pi / 2)
        v = b.radial(a + (k - 1) * pi / 2)
        o = at(0, -3, 0)
        for side in (-1, 1):
            b.box(
                "quartz",
                o + u * side * 5.6 + v * 6.55 + b.up * 34,
                0.64,
                0.6,
                26,
                a + k * pi / 2,
            )
        for j in (-1, 0, 1):
            b.box(
                "lift",
                o + u * j * 2.55 + v * 6.65 + b.up * 29,
                1.8,
                0.25,
                9.4,
                a + k * pi / 2,
            )
            b.box(
                "quartz",
                o + u * j * 3.8 + v * 3.8 + b.up * 52,
                1.1,
                1.1,
                9,
                a + k * pi / 2,
            )
        b.wall(
            "portclock",
            o + v * 6.82 - u * 3.6,
            o + v * 6.82 + u * 3.6,
            39,
            46.2,
            fit=True,
        )
    for h, top, r, r2, mat in [
        (48, 57, 4, 4, "lift"),
        (57, 63, 5, 3.1, "ferrystone"),
        (63, 68, 4, 1, "copper"),
        (68, 74, 0.35, 0.12, "bronze"),
    ]:
        b.tube(mat, at(0, -3, h), at(0, -3, top), r, 12, r2)
