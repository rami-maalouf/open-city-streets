"""midtown landmarks. dimensions follow the footprint and part polygons in midtown.json."""

import math

import storefronts
from shapely import Polygon

from . import districts

EMPIRE = 34633854
CHRYSLER = 42500770
VANDERBILT = 265875648
TERMINAL = 265947358
ROCK = 487519790
ONE_TIMES = 266170825
STEPS = 258619240

# turn local south and east onto the manhattan street grid, keeping dimensions in metres.
GRID = -0.502


def custom_ids(data):
    return {
        EMPIRE,
        CHRYSLER,
        VANDERBILT,
        TERMINAL,
        ROCK,
        ONE_TIMES,
        STEPS,
    } | districts.SPECIAL


def build(b, city):
    outlines = {row["id"]: row["points"] for row in city.data["buildings"]}
    south = b.radial(GRID)
    east = b.up.cross(south)

    def p(s, e, z=0):
        return south * s + east * e + b.up * z

    def block(material, s, e, low, high, depth, width, scale=4):
        b.box(
            material, p(s, e, (low + high) / 2), depth, width, high - low, GRID, scale
        )

    def podium(key, height, material):
        footprint = Polygon(outlines[key]).buffer(0).simplify(0.07)
        b.edges(material, footprint, 0, height, 29)
        b.surface("roofedge", footprint, height)

    def ribs(s, e, low, high, depth, width, spacing, material="ivory"):
        # tall recessed bays broken up by projecting vertical limestone piers.
        for direction, side, length, distance in (
            (south, east, width, depth / 2),
            (east, south, depth, width / 2),
        ):
            n = round(length / spacing)
            for j in range(n + 1):
                offset = side * ((j / n - 0.5) * (length - 0.9))
                for sign in (-1, 1):
                    pos = (
                        p(s, e, (low + high) / 2) + offset + direction * sign * distance
                    )
                    b.box(material, pos, 0.64, 0.64, high - low, GRID)

    # the empire state building's offsets change at each setback. its antenna
    # starts at 381 m, well above the setback at the open observation deck.
    podium(EMPIRE, 26, "sand")
    block("entryglass", 927.5, 494, 0.4, 8, 60.3, 130, 7)
    ribs(927.5, 494, 0, 26.5, 60.3, 130, 5)
    block("rim", 927.5, 494, 25, 26.5, 60.8, 130.5)
    for low, high, depth, width in [
        (26, 75, 50.8, 94.5),
        (75, 90, 50.8, 71.5),
        (90, 115, 41.6, 68.2),
        (115, 255, 41.6, 56.2),
        (255, 290, 37.6, 52.1),
        (290, 310, 29.1, 45.4),
        (310, 320, 27.1, 43.4),
        (320, 330, 21.1, 37.4),
    ]:
        block("sand", 930.1, 494.1, low, high, depth, width, 30)
        ribs(930.1, 494.1, low, high, depth, width, 3.75)
        block("rim", 930.1, 494.1, high - 0.8, high, depth + 0.86, width + 0.86)
    for side in (-1, 1):
        block("tower", 930.1 + side * 10.4, 494.1, 320, 334, 1.8, 16)
        for offset in (-5, 0, 5):
            block(
                "marblelight", 930.1 + side * 11.4, 494.1 + offset, 320, 333, 0.38, 1.8
            )
    b.revolved(
        p(930.1, 494.1),
        [
            (330, 10.4, "rim"),
            (337, 9, "dark"),
            (339, 9, "rim"),
            (342, 6, "steel"),
            (366, 4, "marblelight"),
            (371, 4, "rim"),
            (376, 5, "dark"),
            (379, 5, "steel"),
            (381, 2.6, "rim"),
            (406, 1.18, "steel"),
            (425, 0.8, "rim"),
            (441.3, 0.51, "beacon"),
            (443.2, 0.45, "beacon"),
        ],
        18,
    )
    for i in range(8):
        direction = b.radial(GRID + math.pi * i / 4)
        b.tube(
            "marblelight",
            p(930.1, 494.1, 338) + direction * 7.9,
            p(930.1, 494.1, 372) + direction * 4.4,
            0.57,
            5,
        )

    # chrysler's seven fan arches on four sides, with inset triangular windows.
    podium(CHRYSLER, 47, "sand")
    for low, high, depth, width in [
        (47, 70, 51, 51),
        (70, 90, 40, 37),
        (90, 185, 35, 28.5),
        (185, 199, 30, 27),
        (199, 214, 25, 24),
    ]:
        block("facade", 200.4, 1089.3, low, high, depth, width, 30)
        ribs(200.4, 1089.3, low, high, depth, width, 3.45)
        block("rim", 200.4, 1089.3, high - 0.82, high, depth + 1, width + 1)
    for i in range(4):
        normal = b.radial(GRID + math.pi * i / 2)
        across = b.up.cross(normal)
        for layer, radius in enumerate((13.4, 11.6, 9.9, 8.2, 6.6, 5.1, 3.4)):
            base = 213 + layer * 8.55
            center = p(200.4, 1089.3, base) + normal * radius
            b.wall(
                "rim",
                center - across * radius,
                center + across * radius,
                base - 9,
                base,
            )

            # each silver arch is wider than the layer above it.
            def arch(angle, fraction, center=center, across=across, radius=radius):
                return center + (
                    across * math.cos(angle) + b.up * math.sin(angle) * 1.18
                ) * (radius * fraction)

            for j in range(14):
                a = math.pi * j / 14
                end = math.pi * (j + 1) / 14
                b.batches["steel"].append(
                    ((center, arch(a, 1), arch(end, 1)), [(0, 0), (1, 0), (0.5, 1)])
                )
                b.quad(
                    "marblelight",
                    arch(a, 0.93) + normal * 0.05,
                    arch(a, 1) + normal * 0.05,
                    arch(end, 1) + normal * 0.05,
                    arch(end, 0.93) + normal * 0.05,
                )
                b.quad(
                    "rim",
                    arch(a, 1),
                    arch(a, 1) - normal * radius,
                    arch(end, 1) - normal * radius,
                    arch(end, 1),
                )
            count = 11 - layer
            for j in range(count):
                a, end = math.pi * (j + 0.12) / count, math.pi * (j + 0.88) / count
                window = (arch(a, 0.86), arch(end, 0.86), arch((a + end) * 0.5, 0.42))
                b.batches["navy"].append(
                    (
                        tuple(v + normal * 0.12 for v in window),
                        [(0, 0), (1, 0), (0.5, 1)],
                    )
                )
        # stylized protruding metal corner ornaments.
        for side in (-1, 1):
            tip = p(200.4, 1089.3, 185) + normal * 15 + across * side * 12
            b.tube("rim", tip - b.up * 4, tip + normal * 4 + b.up, 1.9, 6, 0.65)
    b.revolved(
        p(200.4, 1089.3),
        [
            (265, 3.25, "steel"),
            (274, 2.5, "rim"),
            (282, 1.75, "steel"),
            (319, 0.19, "steel"),
        ],
        12,
    )

    # one vanderbilt's faceted curtain wall and staggered glazed lanterns.
    podium(VANDERBILT, 13, "entryglass")
    center = p(197.3, 778.7)
    for i, height in enumerate([345, 367, 397, 382]):
        normal = b.radial(GRID + i * math.pi / 2)
        right = b.up.cross(normal)
        bottom = center + normal * 29 + b.up * 13
        a, d = bottom - right * 29, bottom + right * 29
        cap = center + normal * 19 + b.up * height
        c, f = cap - right * 19, cap + right * 19 - b.up * 12
        b.quad("slate", a, d, f, c, 34)
        for j in range(16):
            t = j / 15
            b.tube("rim", a.lerp(d, t), c.lerp(f, t), 0.22, 4)
        for j in range(1, 8):
            b.tube("steel", a.lerp(c, j / 8), d.lerp(f, j / 8), 0.63, 4)
        # the oblique cornice and two exposed returns carry the sawtooth skyline.
        b.tube("marblelight", c, f, 0.73, 5)
        b.quad("glass", c, f, f - normal * 19, c - normal * 19)
        b.quad("glass", c, c - normal * 19, c - normal * 19 - b.up * 60, c - b.up * 60)
        b.quad("glass", f, f - normal * 19, f - normal * 19 - b.up * 60, f - b.up * 60)
    block("glass", 197, 778.7, 327, 388, 22, 22)
    b.tube("rim", p(190, 778, 380), p(190, 778, 427), 1.05, 8, 0.32)

    # rockefeller center, including the lower east and west wings.
    podium(ROCK, 19, "sand")
    block("sand", -360.2, 296.9, 19, 70, 47.3, 25.6, 30)
    block("sand", -360.2, 353.1, 19, 43, 48.6, 86, 30)
    for high, left, right, depth in [
        (125, 346.5, 447, 31.4),
        (175, 347, 444.6, 30.6),
        (220, 348, 442.3, 30),
        (245, 349, 437.7, 29),
        (260, 367, 437, 19.5),
    ]:
        block("sand", -359.9, (left + right) / 2, 19, high, depth, right - left, 28)
    ribs(-359.9, 396.8, 44, 245, 29.3, 81.5, 3.4)
    block("marblelight", -359.9, 402.4, 257, 259, 20.2, 70.1)

    grand_central(b, p, block, podium)
    times_square(b, p, block, podium, south, east)
    districts.market_site(b, p, block)
    districts.concert_hall(b, p, block, podium, ribs, south, east)
    districts.garden(b, p, block)
    districts.rockefeller(b, city, p, block)
    plaza(b, city, p, block)


def plaza(b, city, p, block):
    # red bistro chairs and parasols, in groups set back from the kerb.
    for s, e in [
        (-120, -23),
        (-105, -29),
        (-67, -22),
        (-45, -25),
        (-30, -21),
        (29, 8),
        (48, 10),
        (93, 10),
        (118, 17),
    ]:
        for j in range(3):
            t = p(s + j * 3.5, e + (j % 2) * 0.7, 0.15)
            if not city.clear(t, 2.1):
                continue
            city.add_obstacle(t, 1.15)
            b.tube("dark", t, t + b.up * 0.78, 0.045, 5)
            b.box("red", t + b.up * 0.79, 0.76, 0.76, 0.056, GRID)
            for k in (0, 1, 2):
                angle = GRID + 0.25 * j + 2 * k * math.pi / 3
                outward = b.radial(angle)
                seat = t + outward * 0.79 + b.up * 0.46
                b.box("red", seat, 0.42, 0.42, 0.055, angle)
                b.box(
                    "red", seat + outward * 0.21 + b.up * 0.21, 0.05, 0.42, 0.41, angle
                )
                for side in (-1, 1):
                    foot = seat + b.up.cross(outward) * side * 0.17
                    b.tube("dark", foot, foot - b.up * 0.46, 0.024, 4)
            if j != 1:
                continue
            b.tube("steel", t, t + b.up * 2.78, 0.041, 7)
            b.revolved(
                t, [(2.16, 1.51, "red"), (2.31, 1.51, "red"), (2.78, 0.035, "red")], 10
            )
    # long granite seats along the pedestrianised section of broadway.
    for s, e in [
        (-115, -17),
        (-98, -18),
        (-60, -19),
        (-39, -19),
        (16, 4),
        (42, 4),
        (94, 4),
        (112, 4),
    ]:
        if city.clear(p(s, e), 2.96):
            block("dark", s, e, 0.1, 0.4, 4.6, 0.65)
            block("stone", s, e, 0.4, 0.66, 5.6, 0.91)
            for k in range(-2, 3):
                city.add_obstacle(p(s + k, e), 0.54)


def grand_central(b, p, block, podium):
    podium(TERMINAL, 23, "stone")
    block("cladding", 165, 888.3, 23, 37, 75, 85)
    block("steel", 165, 888.3, 37, 40, 61, 72)
    block("stone", 214, 888.3, 22, 32, 29.8, 116)
    block("ivory", 229, 888.3, 29, 31, 2.4, 117)
    block("rim", 229, 888.3, 6.7, 7.9, 2.3, 117)
    for n in range(-8, 9):
        e = 888.3 + n * 6.45
        block("glass", 229, e, 0.35, 5.8, 0.7, 4.6)
        block("bronze", 229.5, e, 0, 5.6, 0.25, 0.18)
    for side in (-1, 1):
        for n in range(4):
            e = 888.3 + side * (35 + n * 5.6)
            block("glass", 229, e, 10, 24.4, 0.65, 3.7)
            block("rim", 229.4, e, 16, 17, 0.45, 3.9)
    for n in (-1, 0, 1):
        e = 888.3 + n * 21
        mid = p(229.6, e, 18.2)
        block("glass", 229.4, e, 8.7, 18.3, 0.78, 16)
        for k in range(16):
            a, z = (math.pi * (k + j) / 16 for j in (0, 1))
            u, v = (
                p(229.6, e + 8 * math.cos(t), 18.2 + 8 * math.sin(t)) for t in (a, z)
            )
            b.batches["glass"].append(((mid, u, v), [(0, 0), (1, 0), (0.5, 1)]))
            b.tube("ivory", u, v, 0.56, 6)
        for k in range(-3, 4):
            top = 18.2 + math.sqrt(64 - (k * 2) ** 2)
            block("bronze", 229.9, e + k * 2, 8.7, top, 0.19, 0.21)
        for h in (12, 15, 18):
            block("bronze", 229.9, e, h, h + 0.22, 0.24, 16)
    for n in range(4):
        e = 888.3 + (n - 1.5) * 21
        for offset in (-1.08, 1.08):
            b.tube(
                "ivory",
                p(229.6, e + offset, 8),
                p(229.6, e + offset, 28),
                0.87,
                12,
                0.69,
            )
        for h in (8, 27.1):
            block("ivory", 229.6, e, h, h + 1, 2.7, 4.65)
    # the clock above the entrance is a circular face with raised hour marks.
    block("stone", 227, 888.3, 31, 36, 5, 22)
    b.tube("bronze", p(228, 888.3, 35), p(231, 888.3, 35), 2.41, 32)
    middle = p(231, 888.3, 35)
    for j in range(24):
        a, z = (math.pi * (j + k) / 12 for k in (0, 1))
        u, v = (
            p(231, 888.3 + 2.3 * math.cos(t), 35 + 2.3 * math.sin(t)) for t in (a, z)
        )
        b.batches["marblelight"].append(((middle, u, v), [(0, 0), (1, 0), (0, 1)]))
        if j % 2 == 0:
            b.tube("dark", middle.lerp(u, 0.76), middle.lerp(u, 0.98), 0.09, 4)
    for e, h in [(-0.74, 36), (1.51, 36.1)]:
        b.tube("navy", p(231.22, 888.3, 35), p(231.22, 888.3 + e, h), 0.105, 5)


def times_square(b, p, block, podium, south, east):
    # the tkts stair rises away from the square. model each tread above the ticket booth.
    for i in range(27):
        s, rise = -135.9 - i * 0.648, (i + 1) * 0.186
        width = 10 + i * 0.165
        e = -18.96 - width / 2
        block("glass", s, e, 0, rise, 0.66, width)
        block("red", s, e, rise - 0.14, rise + 0.06, 0.66, width + 0.27)
        block("beacon", s + 0.33, e, rise - 0.09, rise, 0.055, width + 0.15)
    for e, end in [(-19, -19), (-29, -33.3), (-24, -26)]:
        b.tube("steel", p(-135.7, e, 1.2), p(-153, end, 6.2), 0.06)
    for i in range(8):
        block("rim", -153.22, -20 - i * 1.78, 0, 5.1, 0.12, 0.16)
    districts.panel(b, 11, p(-153.31, -19.14), p(-153.31, -32.95), 2.5, 5.04)
    for j in range(12):
        e = -19 - j * 1.29
        block("steel", -153.25, e, 0.1, 2.45, 0.21, 0.15)
    for i in range(3):
        e = -19.3 - i * 4.56
        for j in range(7):
            s = -135.9 - 2.59 * j
            h = 0.19 + j * 0.744
            b.tube(
                "rim",
                p(s, e - 0.33 * j * i, h),
                p(s, e - 0.33 * j * i, h + 1.09),
                0.052,
                5,
            )
    # the narrowest side of one times square faces the square.
    podium(ONE_TIMES, 80, "slate")
    block("lift", 196.9, 11.84, 79, 108, 25.7, 8)
    block("rim", 196, 12, 108, 109.5, 26, 8.6)
    block("dark", 198, 12, 109.5, 116, 20, 7.8)
    # skywalk deck and the annual illuminated numerals under the ball.
    block("rim", 201, 12, 92.1, 93.2, 36.1, 17)
    block("skylight", 201, 12, 93.2, 95, 36.1, 17)
    block("dark", 193, 12, 115.3, 119.4, 4, 14)
    districts.panel(b, 6, p(190.91, 19), p(190.91, 5), 115.38, 119.35)
    for j in range(6):
        e = 6.2 + j * 2.34
        block("steel", 194, e, 108, 116, 0.34, 0.3)
    b.tube("steel", p(215.8, 14.8, 80), p(215.8, 14.8, 134), 0.4)
    b.revolved(
        p(215.8, 14.8),
        [
            (130, 0.09, "marblelight"),
            (130.4, 1.19, "marblelight"),
            (131.7, 1.8, "marblelight"),
            (133, 1.19, "marblelight"),
            (133.6, 0.09, "marblelight"),
        ],
        12,
    )

    # panels are measured against block frontages in the street grid. one texture
    # atlas batches the lit faces together even on multistory displays.
    def screen(slot, a, d, bottom, top, face, depth=0.54, shops=()):
        start, end = p(*a), p(*d)
        axis = (end - start).normalized()
        normal = axis.cross(b.up)
        if normal.dot(face) < 0:
            start, end, axis, normal = end, start, -axis, -normal
        center = (start + end) * 0.5 + b.up * ((top + bottom) / 2)
        width = (end - start).length
        angle = math.atan2(axis.y, axis.x)
        b.box(
            "dark",
            center - normal * depth / 2,
            width + 0.38,
            depth,
            top - bottom + 0.44,
            angle,
        )
        for h in (bottom - 0.15, top + 0.15):
            b.box(
                "steel", (start + end) * 0.5 + b.up * h, width + 0.32, 0.16, 0.11, angle
            )
        # invert the row index once here since blender exports top-left gltf uvs.
        cols = 2 if 16 <= slot < 24 else 4
        tile = slot - 24 if slot >= 24 else slot - 16 if slot >= 16 else slot
        u, v = (tile % cols) / cols, 1 - (tile // cols + 1) / 4
        x, y = u + 1 / cols - 0.0015, v + 0.2485
        u, v = u + 0.0015, v + 0.0015
        a = start + normal * 0.11
        d = end + normal * 0.11
        b.quad(
            "nydisplay" if slot >= 24 else "nycampaign" if slot >= 16 else "midtownled",
            a + b.up * bottom,
            d + b.up * bottom,
            d + b.up * top,
            a + b.up * top,
            uv=[(u, v), (x, v), (x, y), (u, y)],
        )
        if shops:
            bay = width / len(shops)
            # close the gap back to the wall behind overhanging displays.
            b.box(
                "glass",
                (start + end) / 2 - normal * (depth / 2 + 0.16) + b.up * (bottom / 2),
                width,
                depth,
                bottom,
                angle,
            )
            for i, tile in enumerate(shops):
                pos = start + axis * ((i + 0.5) * bay) - normal * 0.16
                storefronts.front(b, pos, normal, bay - 0.21, tile)
            for h, mat in ((4.43, "steel"), (bottom - 0.46, "marblelight")):
                b.box(
                    mat,
                    (start + end) / 2 + normal * 0.45 + b.up * h,
                    width,
                    0.34,
                    0.12,
                    angle,
                )

    # duffy square and the wall of screens along the east side of seventh avenue.
    screen(16, (-201, 8.5), (-173.4, 8.4), 8, 25, -east, shops=(2, 11, 14))
    screen(12, (-171.2, 10), (-171.1, 41), 8, 25, south)
    screen(20, (-154.2, 6.6), (-125.1, 6.6), 9, 22, -east, shops=(12, 1, 10))
    screen(2, (-124.4, 7.3), (-111, 7.4), 6.8, 39, -east, shops=(7,))
    screen(11, (-110.4, 7.4), (-93.3, 7.5), 4.1, 6.7, -east)
    screen(15, (-78.1, 7), (-78.1, 38), 6, 15.9, -south, 3.5)
    screen(0, (-76.8, 8.3), (-76.8, 28.6), 16.6, 48, -south, 10.3)
    screen(4, (-76.8, 29.2), (-76.8, 52), 16.6, 34, -south, 10.3)
    screen(7, (-76.8, 29.2), (-76.8, 52), 34.6, 43.4, -south, 10.3)
    screen(6, (-75.4, 7.1), (-48.6, 7.25), 7.9, 32.4, -east, shops=(13, 6, 2))
    screen(17, (-48, 7.25), (-15, 7.6), 7.9, 23, -east, shops=(0, 8, 15))
    screen(3, (-48, 7.25), (-15, 7.6), 23.6, 42, -east)
    screen(13, (-11.55, 9.7), (-11.5, 39), 8, 21, south)

    # marriott marquis, one astor plaza and the theatres on the west side.
    screen(9, (-75.6, -44), (-75.6, -71), 8.5, 29.8, -south, 2.5)
    screen(2, (-74.6, -41.5), (-67.5, -38), 7.4, 42, east, 4)
    screen(19, (-66.9, -34.9), (-16.2, -23.9), 8, 29.6, east, 8, (14, 5, 12, 9, 11))
    screen(15, (-66.9, -34.9), (-16.2, -23.9), 30.2, 39.2, east, 8)
    screen(8, (-13.9, -35), (-13.9, -61.6), 9.5, 31, south, 4)
    screen(6, (3.4, -31), (3.4, -55.1), 7.4, 37, -south, 5)
    screen(4, (3.1, -29.5), (14, -24.1), 6.5, 25, east, 6)
    screen(37, (14.8, -21.4), (30, -21.4), 7.5, 39, east, shops=(1, 12))
    screen(12, (30.7, -21.4), (61.5, -21.4), 7.5, 20.3, east, shops=(6, 14, 4))
    screen(23, (30.7, -21.4), (61.5, -21.4), 21, 41.6, east)
    screen(7, (83, -25.7), (83, -62), 8, 24, -south, 3.2)
    screen(9, (85, -21.3), (108.4, -21.3), 8, 35, east, shops=(12, 7))
    screen(1, (109.2, -21.3), (142.7, -21.1), 8, 25, east, shops=(10, 5, 3))
    screen(10, (163, -23), (163, -59), 7, 24, -south, 3.7)

    # east-side broadway frontage, then the narrow screens on the flatiron.
    screen(10, (2.9, 12), (2.9, 44.6), 7.6, 18, -south)
    screen(13, (4.8, 10.1), (54.9, 18.7), 7.2, 18.4, -east, shops=(3, 13, 10, 11, 7))
    screen(2, (83.4, 24.5), (83.4, 41.5), 7, 34, -south)
    screen(16, (85.5, 20), (145.9, 33.4), 7, 27, -east, shops=(8, 0, 6, 15, 1, 9))
    screen(4, (161.8, 47.3), (161.8, 72.4), 7, 24, -south)
    screen(5, (175.6, 37.7), (215.2, 48.1), 6.8, 39, -east, shops=(3, 11, 5, 8))
    for slot, bottom, top in [
        (11, 7, 16),
        (29, 16.7, 71),
        (36, 71.6, 96),
        (10, 96.4, 108),
    ]:
        screen(slot, (182, 5), (182, 17.3), bottom, top, -south, 3)
    screen(1, (183.7, 6), (208, 5.9), 7, 23, -east, 2)
    screen(9, (183.7, 6), (208, 5.9), 23.6, 58, -east, 2)
    screen(0, (183.7, 6), (208, 5.9), 58.6, 89, -east, 2)
    screen(29, (227.5, 7), (227.5, 25.4), 8, 49, south, 2)
    screen(14, (230.3, 875.2), (230.3, 901.4), 28, 30.55, south)
