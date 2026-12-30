"""street-level landmarks on the local manhattan grid, in metres."""

import math
import random

RADIO = 266170801  # the entrance occupies the corner of 1270 avenue of the americas.
HALL = 266170808
GARDEN = 138141251
PAVILION = 258646144
SPECIAL = {RADIO, HALL, GARDEN, PAVILION}


def panel(b, slot, a, d, low, high, start=0, end=1):
    # the ordered endpoints are left to right as viewed from the public side.
    # arc segments use consecutive slices of the same image without stretching.
    u, v = slot % 4 * 0.25 + 0.001, 1 - (slot // 4 + 1) * 0.25 + 0.001
    left, right = u + start * 0.248, u + end * 0.248
    b.quad(
        "nydisplay",
        b.point(a, low),
        b.point(d, low),
        b.point(d, high),
        b.point(a, high),
        uv=[(left, v), (right, v), (right, v + 0.248), (left, v + 0.248)],
    )


def concert_hall(b, p, block, podium, ribs, south, east):
    # separate the low west podium and east auditorium from the stepped tower.
    podium(HALL, 35, "stone")
    podium(RADIO, 26, "stone")
    for s, e, lo, hi, depth, width in [
        (-440, 314, 26, 30, 61, 18),
        (-440, 302.8, 26, 110, 52, 24.6),
        (-440, 303, 26, 116.7, 40, 30),
        (-439.5, 302.5, 116.7, 124.7, 29, 19),
    ]:
        block("sand", s, e, lo, hi, depth, width, 30)
        ribs(s, e, lo, hi, depth, width, 3.65, "concrete")
        block("concrete", s, e, hi - 0.32, hi, depth + 0.5, width + 0.5)
    # vertical strips of dark bronze sash windows and relief panels.
    for normal, corner, bays in [
        (-east, p(-470.3, 284.81), 18),
        (south, p(-409.18, 284.95), 11),
        (east, p(-409, 393.87), 18),
    ]:
        axis = b.up.cross(normal)
        for i in range(bays):
            mid = corner + axis * (1.66 + i * 3.38) + normal * 0.13
            span = axis * 1.03
            b.wall("bronze", mid - span, mid + span, 5.4, 25.2)
            for j in range(5):
                lo = 6.4 + j * 3.75
                c = mid + normal * 0.09
                b.wall(
                    "entryglass",
                    c - span * 0.91,
                    c + span * 0.91,
                    lo,
                    lo + 2.68,
                    fit=True,
                )
            b.wall("stone", mid - span, mid + span, 25.2, 25.7)
    # the marquee wraps the south-west corner in a quarter circle.
    for normal, end, width in [
        (-east, p(-409.31, 284.82), 32.2),
        (south, p(-409.26, 285), 28.4),
    ]:
        axis = b.up.cross(normal)
        first = end - axis * width if normal == -east else end
        last = first + axis * width
        mid = (first + last) / 2
        angle = math.atan2(axis.y, axis.x)
        b.box("dark", mid + normal * 2.07 + b.up * 6.12, width + 0.1, 4.53, 3.25, angle)
        a, d = first + normal * 4.37, last + normal * 4.37
        panel(b, 2, a, d, 4.51, 7.73)
        cap = first - axis * 0.09 if normal == -east else last + axis * 0.09
        axis_cap = normal if normal == -east else -normal
        cap += normal * 2.15
        panel(b, 1, cap - axis_cap * 2.19, cap + axis_cap * 2.19, 4.51, 7.73)
        for i in range(15):
            q = first.lerp(last, (i + 0.5) / 15)
            b.box(
                "marblelight", q + normal * 2.1 + b.up * 4.47, 1.22, 2.98, 0.05, angle
            )
            door = q + normal * 0.28
            half = axis * (width / 30)
            panel(b, 3, door - half, door + half, 0.12, 4.49)
            b.box("bronze", door - half + b.up * 2.25, 0.11, 0.14, 4.5, angle)
        # double-sided vertical blades, fluted aluminium and rounded caps.
        for distance in (4.1, width - 2.3):
            q = (
                end
                + axis * (distance if normal == south else -distance)
                + normal * 2.22
            )
            b.box("steel", q + b.up * 17, 1.11, 4.46, 18.8, angle)
            for side in (-1, 1):
                c = q + axis * side * 0.57
                tangent = b.up.cross(axis * side)
                panel(b, 0, c - tangent * 2.19, c + tangent * 2.19, 7.74, 26.28)
            for j in range(8):
                r = q + normal * 2.25 + axis * (j - 3.5) * 0.13
                b.tube("rim", r + b.up * 7.8, r + b.up * 26.37, 0.064, 5)
            b.box("rim", q + b.up * 26.42, 1.32, 4.96, 0.22, angle)
    corner = p(-409.27, 284.82)
    for j in range(14):
        u, v = j / 14, (j + 1) / 14
        a, d = [
            corner + (south * math.sin(t) - east * math.cos(t)) * 4.37
            for t in (u * math.pi / 2, v * math.pi / 2)
        ]
        panel(b, 1, a, d, 4.51, 7.73, u, v)
        for z in (4.50, 7.74):
            b.batches["dark"].append(
                (
                    (corner + b.up * z, a + b.up * z, d + b.up * z),
                    [(0, 0), (1, 0), (1, 1)],
                )
            )
    # the side of the auditorium, including lit poster cases along west 50th.
    for i in range(12):
        e = 326 + i * 5.8
        block("concrete", -409.05, e, 0.1, 34.7, 0.72, 1.2)
        if i < 11:
            block("bronze", -408.74, e + 2.9, 0.5, 4.2, 0.29, 2.87)
            panel(b, 12 + i % 3, p(-408.56, e + 1.62), p(-408.56, e + 4.18), 0.72, 3.98)


def market_site(b, p, block):
    # 4 times square's rounded footprint turns through 105 degrees from
    # 43rd street onto broadway. the ticker runs continuously around the bend.
    def arc(t, r):
        angle = math.radians(105 * t)
        return p(171.65 - r * math.cos(angle), 46.76 - r * math.sin(angle))

    for j in range(24):
        u, v = j / 24, (j + 1) / 24
        a, d = arc(u, 10.24), arc(v, 10.24)
        panel(b, 4, a, d, 6.95, 40.9, u, v)
        for z in (6.73, 41):
            b.wall("dark", a, d, z - 0.25, z + 0.25)
            b.quad(
                "steel",
                b.point(a, z),
                b.point(d, z),
                b.point(arc(v, 8.3), z),
                b.point(arc(u, 8.3), z),
            )
        g, h = arc(u, 9.77), arc(v, 9.77)
        b.wall("stadiumglass", g, h, 0.15, 6.56, 6)
        if j % 3 == 0:
            b.tube("rim", g, g + b.up * 6.6, 0.077, 5)
        if j % 4 == 1:
            for z in (19, 23.6, 28.2, 32.8, 37.4):
                b.wall("glass", arc(u, 10.29), arc(v, 10.29), z, z + 1.84)
    # the small glass pavilion in the plaza has illuminated flag panels.
    block("entryglass", 131.95, 4.7, 0, 5.32, 12.05, 4.93, 6)
    block("steel", 131.95, 4.7, 5.32, 5.59, 12.32, 5.16)
    for side in (-1, 1):
        e = 4.7 + side * 2.5
        panel(b, 7, p(131.95 + side * 5.8, e), p(131.95 - side * 5.8, e), 0.45, 5.25)
        for i in range(7):
            block("steel", 126 + i * 2, e, 0, 5.32, 0.065, 0.11)
    for i in range(3):
        block("steel", 125.84, 2.4 + i * 2.35, 0, 5.3, 0.19, 0.12)


def garden(b, p, block):
    # a pleated concrete drum over a glazed concourse, with radial roof cables.
    def rim(t, r=64.3):
        return p(1042.75 + r * math.cos(t), -194.9 + r * math.sin(t))

    center = p(1042.75, -194.9)
    for j in range(96):
        u, v = j * math.tau / 96, (j + 1) * math.tau / 96
        a, d = rim(u), rim(v)
        b.wall("entryglass", a, d, 0, 12.4, 6)
        b.wall("dark", a, d, 12.4, 42.6)
        b.wall("stone", a, d, 42.6, 45, 5)
        for side in (u, v):
            top = rim(side, 65.15)
            c = rim((u + v) * 0.5, 65.84)
            b.quad(
                "concrete",
                b.point(top, 15),
                b.point(c, 17),
                b.point(c, 41),
                b.point(top, 43),
                4,
            )
        b.quad(
            "roofedge",
            b.point(a, 45),
            b.point(d, 45),
            b.point(rim(v, 8), 42.5),
            b.point(rim(u, 8), 42.5),
        )
        b.tube("seam", b.point(a, 45.09), b.point(rim(u, 8), 42.58), 0.12, 5)
        b.wall("dark", rim(u, 65.25), rim(v, 65.25), 10.1, 13.8)
        s = (j + 8) % 24
        if s < 16:
            panel(b, 8, rim(u, 65.4), rim(v, 65.4), 10.12, 13.78, s / 16, (s + 1) / 16)
    b.revolved(center, [(42.5, 8.1, "dark"), (43.5, 7.9, "rim"), (43.5, 0, "rim")], 24)
    for j in range(4):
        t = math.pi / 4 + j * math.pi / 2
        mid = rim(t, 64.9)
        b.box("stone", mid + b.up * 19, 13, 20, 38, t - 0.502, 5)
        span = (rim(t + 0.1) - rim(t - 0.1)).normalized() * 7.3
        front = rim(t, 71.57)
        panel(b, 9 + j % 2, front - span, front + span, 7, 30)
    block("stone", 1042.7, -264.1, 0, 23, 70.4, 11.6, 5)
    block("dark", 1042.7, -270.1, 5.6, 11.4, 68, 0.7)
    panel(b, 8, p(1010, -270.6), p(1075.3, -270.6), 6, 11)
    for j in range(16):
        s = 1011 + j * 4.2
        block("door", s, -270.1, 0.05, 4.92, 3.84, 0.36, 4)
        for side in (-1, 1):
            c = s + side * 0.96
            panel(b, 3, p(c - 0.95, -270.32), p(c + 0.95, -270.32), 0.13, 4.89)


def rockefeller(b, city, p, block):
    # the winter installation sits between the channel gardens and 30 rock.
    # keep the ice at the game's street datum and raise the surrounding rail.
    block("path", -360, 475, 0, 0.153, 68, 54, 4)
    block("rink", -360, 480, 0.155, 0.202, 36.8, 18.6)
    for end in (-1, 1):
        for side in (-1, 1):
            # split the boards at the middle of each side to allow access.
            for s, e, n, w in [
                (-360 + end * 18.76, 480 + side * 5.35, 0.46, 8.24),
                (-360 + end * 10.12, 480 + side * 9.56, 17.12, 0.46),
            ]:
                block("stone", s, e, 0.1, 0.64, n, w)
                block("skylight", s, e, 0.64, 1.1, n, w)
                block("bronze", s, e, 1.1, 1.17, n + 0.08, w + 0.08)
                k = round(max(n, w) / 0.91)
                for i in range(k):
                    v = (i + 0.5) / k - 0.5
                    city.add_obstacle(p(s + v * n, e + v * w), 0.47)

    # evergreen layers with overlapping branches, coloured lamps and a faceted star.
    rng = random.Random(1260)
    center = p(-360, 460.8)
    city.add_obstacle(center, 4.6)
    b.tube("wood", center, center + b.up * 4, 0.59, 9)
    for i in range(21):
        z = 1.15 + i * 1.03
        radius = 5.45 - i * 0.243
        for j in range(28):
            t = j * math.tau / 28 + i * 0.28
            r = radius * rng.uniform(0.91, 1.08)
            tip = center + b.up * (z + rng.uniform(-0.23, 0.27)) + b.radial(t) * r
            a = center + b.up * (z + 2.66) + b.radial(t - 0.18) * max(0, radius - 1.55)
            d = center + b.up * (z + 2.66) + b.radial(t + 0.18) * max(0, radius - 1.55)
            b.batches["fir"].append(((a, tip, d), [(0, 1), (0.5, 0), (1, 1)]))
            pos = tip + b.radial(t) * 0.034
            light = rng.choice(
                ["marblelight", "beacon", "marblelight", "nygold", "nyblue"]
            )
            b.tube(light, pos - b.up * 0.098, pos + b.up * 0.126, 0.137, 5, 0.105)
        b.revolved(
            center,
            [
                (z + 0.09, radius * 0.86, "fir"),
                (z + 2.9, max(0.01, radius - 0.62), "fir"),
            ],
            16,
        )
    star = center + b.up * 24.6
    for i in range(16):
        u = b.radial(math.tau * i / 16)
        v = u * 0.18 + b.up * 0.16
        tip = star + u * 1.56 + b.up * (1 if i % 2 else -0.5)
        b.batches["nygold"].append(
            ((star - v, tip, star + v), [(0, 0), (1, 0), (0, 1)])
        )
    b.tube("marblelight", star - b.up * 1.3, star + b.up * 2.24, 0.36, 7, 0.035)

    # gilded ring over a tiered fountain at the west end of the ice.
    block("dark", -360, 466.4, 0.16, 1.65, 21.8, 2.1)
    block("lake", -360, 468.3, 0.18, 0.57, 20, 2.1)

    def ring(t):
        a = t * math.tau / 36
        return p(
            -360 + 3.25 * math.cos(a),
            467 + 0.9 * math.sin(a),
            3.4 + 2.55 * math.sin(a),
        )

    for i in range(36):
        b.tube("nygold", ring(i), ring(i + 1), 0.145, 6)
    for side in (-1, 1):
        for i in range(9):
            s = -360 + side * (1.8 + i * 0.93)
            b.tube("skylight", p(s, 467.5, 1.56), p(s, 468.72, 0.57), 0.08, 5)

    # six long basins join the rink to fifth avenue between the paired low wings.
    for i in range(6):
        e = 508 + i * 9.2
        block("stone", -359.6, e, 0.06, 0.69, 4.2, 8.25)
        block("lake", -359.6, e, 0.68, 0.72, 3.45, 7.51)
        for j in range(5):
            city.add_obstacle(p(-359.6, e + (j - 2) * 1.34), 2.08)
        for sign in (-1, 1):
            block("hedge", -359.6 + 1.96 * sign, e, 0.63, 1.07, 0.72, 8.5)
            for j in range(6):
                light = p(-359.6 + 1.96 * sign, e + (j - 2.5) * 1.32, 1.09)
                b.tube("nygold", light, light + b.up * 0.12, 0.115, 5)
        b.tube(
            "bronze", p(-359.6, e + 1.4, 0.7), p(-359.6, e + 0.5, 1.6), 0.28, 6, 0.17
        )
        b.tube("skylight", p(-359.6, e + 0.5, 1.6), p(-359.6, e - 1.5, 0.7), 0.049, 5)
