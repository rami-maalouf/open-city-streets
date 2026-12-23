"""downtown calgary, in metres south and east of the local origin."""

from itertools import pairwise
from math import acos, atan2, cos, exp, pi, radians, sin, tau

from shapely import LineString, Point, Polygon, get_parts

TOWER, CENTRE, BOW, BROOKFIELD = 25719793, 259692476, 127741499, 252560101
TELUS, ARENA, LIBRARY = 500294061, 4397328, 496824026
SUNCOR = (505391964, 127741493)
EIGHTH = (448360657, 448360660)
CUPOLA = 563968140


def custom_ids(data):
    return {
        TOWER,
        CENTRE,
        BOW,
        BROOKFIELD,
        TELUS,
        ARENA,
        LIBRARY,
        CUPOLA,
        *SUNCOR,
        *EIGHTH,
    }


def build(b, city):
    outlines = {
        item["id"]: Polygon(item["points"])
        for item in city.data["buildings"]
        if item["id"] in custom_ids(city.data)
    }

    def centre(key):
        return b.point(outlines[key].centroid.coords[0])

    tower(b, centre(TOWER))
    podium(b, outlines[CENTRE])
    bow(b)
    centre_street(b, city)
    cupola(b, centre(CUPOLA))
    brookfield(b, centre(BROOKFIELD))
    telus(b, centre(TELUS))
    for key, height in zip(SUNCOR, (215, 130)):
        suncor(b, outlines[key], height)
    for key, height in zip(EIGHTH, (212, 177)):
        eighth(b, outlines[key], height, key == EIGHTH[0])
    arena(b, centre(ARENA))
    library(b, outlines[LIBRARY])
    bridges(b, city)


def podium(b, shape):
    b.edges("entryglass", shape, 0, 7, 9)
    b.edges("dark", shape, 7, 8)
    b.edges("slate", shape, 8, 17, 29)
    b.edges("steel", shape, 17, 17.5)
    b.surface("cladding", shape, 17.5)
    for z in (4.8, 12.5, 17.5):
        b.edges("rim", shape.buffer(0.3, join_style="mitre"), z, z + 0.25)


def tower(b, o):
    # the observation glass tilts outwards above a fluted concrete collar.
    # the red drum, two distinct rows of windows and torch share one profile.
    profile = [
        (0, 18.85, "entryglass"),
        (5.5, 18.85, "dark"),
        (8.1, 18.85, "steel"),
        (8.1, 16.2, "entryglass"),
        (12.2, 16.2, "rim"),
        (12.6, 16.6, "cladding"),
        (12.6, 6.25, "tower"),
        (136.9, 6.25, "concrete"),
        (136.9, 8.0, "stone"),
        (137.9, 8.0, "concrete"),
        (139.8, 9.4, "concrete"),
        (141.2, 11.1, "concrete"),
        (142.4, 13.3, "concrete"),
        (143, 14.7, "lift"),
        (143.5, 14.8, "sky360"),
        (150.8, 15.94, "dark"),
        (151.1, 15.99, "glass"),
        (153.6, 16.4, "sky360"),
        (156.2, 16.81, "glass"),
        (158.9, 17.24, "dark"),
        (159.1, 17.28, "stone"),
        (159.5, 18.63, "rim"),
        (160.5, 19.24, "cloudlight"),
        (160.72, 19.24, "steel"),
        (161, 19.24, "roof"),
        (161, 16.75, "roof"),
        (163.4, 13.26, "roof"),
        (164.8, 10.2, "roof"),
        (165.7, 6.1, "seam"),
        (169.9, 6.9, "dark"),
        (170.5, 0.96, "steel"),
        (173.3, 0.96, "rim"),
        (173.6, 2.37, "rim"),
        (174.3, 2.37, "dark"),
        (174.6, 0.45, "steel"),
        (186.8, 0.26, "lift"),
        (190.3, 0.11, "beacon"),
        (190.8, 0.14, ""),
    ]
    b.revolved(o, profile, 80)
    for k in range(40):
        out = b.radial(tau * k / 40)

        def at(r, z, out=out):
            return o + out * r + b.up * z

        b.tube("steel", at(18.85, 0), at(18.85, 5.5), 0.13, 5)
        b.tube("dark", at(16.2, 8.1), at(16.2, 12.2), 0.09, 4)
        for z, r, end, top in [(137.9, 8, 141.2, 11.1), (141.2, 11.1, 143, 14.8)]:
            b.tube("stone", at(r, z), at(top, end), 0.19, 5)
        b.tube("lift", at(14.83, 143.1), at(17.31, 159.2), 0.11, 4)
        b.tube("steel", at(19.05, 161), at(19.05, 161.9), 0.06, 4)
        if k % 5 == 0:
            b.tube("beacon", at(14.4, 142.7), at(14.4, 143.3), 0.22)
            b.tube("vent", at(11.1, 164.3), at(11.1, 164.7), 0.52)
    b.revolved(o, [(161.86, 19.05, "steel"), (162, 19.05, "")])
    # north entrance facing centre street. segment the marquee to follow the glass.
    for i in range(12):
        a = pi + (i - 6) * 0.095
        lo, hi = o + b.radial(a) * 18.95, o + b.radial(a + 0.095) * 18.95
        u, v = i / 12, (i + 1) / 12
        b.quad(
            "towername",
            lo + b.up * 5.72,
            hi + b.up * 5.72,
            hi + b.up * 7.88,
            lo + b.up * 7.88,
            uv=[(u, 0), (v, 0), (v, 1), (u, 1)],
        )
    for z, d, h, mat in [(4.87, 4.55, 0.38, "steel"), (4.71, 4.64, 0.13, "cloudlight")]:
        b.box(mat, o - b.radial(0) * 19.3 + b.up * z, d, 14.6, h)
    for j in (-1, 1):
        b.box("door", o + b.point((-18.98, j * 1.6), 1.78), 0.65, 3.12, 3.56, scale=6.8)
        b.box("rim", o + b.point((-20.79, j * 6.8), 2.4), 0.39, 0.39, 4.8)
        for k in (0.08, 1.62, 3.12):
            b.box("steel", o + b.point((-19.34, j * k), 1.78), 0.12, 0.09, 3.54)
        b.box("steel", o + b.point((-19.34, j * 1.59), 3.57), 0.16, 3.24, 0.13)
        b.box("rim", o + b.point((-19.47, j * 1.47), 1.17), 0.09, 0.06, 0.7)


def bow(b):
    # circular fits to the surveyed southwest atrium, round ends and two outer arcs.
    # each six-floor steel triangle follows the curve instead of cutting into it.
    arcs = [
        (-102.5, 105.7, 9.5, -101, 18, 8),
        (-54.4, 124.3, 39.4, 202, 103, 16),
        (-66.7, 173.9, 9.0, -75, 71, 8),
        (-82.2, 127.8, 59.9, 71, 134, 16),
        (-66.0, 148.8, 67.6, 177, 231, 16),
    ]
    perimeter = []
    for x, y, radius, start, end, divisions in arcs:
        centre = b.point((x, y))
        outside = 1 if end > start else -1
        axes = [
            b.radial(radians(start + (end - start) * k / divisions))
            for k in range(divisions + 1)
        ]
        perimeter.extend(centre + axis * radius for axis in axes)
        if divisions == 8:
            continue
        frame = [centre + axis * (radius + outside * 0.72) for axis in axes]
        for row in range(10):
            h = row * 23.6
            for bay in range(4):
                i = bay * 4
                rising = (row + bay) % 2 == 0
                for j in range(4):
                    k = i + j
                    z = h + (j if rising else 4 - j) * 5.9
                    b.tube(
                        "bowframe",
                        frame[k] + b.up * z,
                        frame[k + 1] + b.up * (z + (5.9 if rising else -5.9)),
                        0.64,
                        6,
                    )
            for a, d in pairwise(frame):
                b.wall("rim", a, d, h, h + 0.48)
    for a, d in pairwise(perimeter + perimeter[:1]):
        b.wall("lobby", a, d, 0, 10.4, 10.4)
        b.wall("pyramidglass", a, d, 10.4, 236)
        b.tube("lift", a, a + b.up * 236, 0.13, 4)
        # offset thin spandrels enough to avoid coplanar flicker in flight.
        offset = (d - a).normalized().cross(b.up) * 0.21
        for z in range(12, 236, 4):
            b.wall("cladding", a + offset, d + offset, z - 0.14, z + 0.14)
    b.polygon("roofedge", perimeter, 236)
    # mechanical plant recessed behind the parapet.
    footprint = Polygon([p[:2] for p in perimeter])
    b.edges("rim", footprint, 236, 237)
    for a, d in pairwise(perimeter + perimeter[:1]):
        b.wall("cloudlight", a, d, 237, 237.26)
    for x, y in [(-112, 128), (-106, 153), (-85, 171)]:
        b.box("lift", b.point((x, y), 236.72), 9, 14, 1.44, -0.52)
        for k in (-1, 1):
            v = b.point((x, y), 237.44) + b.radial(1.05) * k * 3.6
            b.tube("steel", v, v + b.up * 0.64, 2.73, 12)


def brookfield(b, centre):
    # conical glass corners grow in radius towards the clear crown.
    xaxis, yaxis = b.radial(-0.036), b.radial(pi / 2 - 0.036)

    def ring(z, rise=0):
        r = 2.4 + 4.6 * z / 242
        pts = []
        for k, (x, y) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)]):
            p = centre + xaxis * x * (20.1 - r) + yaxis * y * (32.8 - r)
            for j in range(6):
                angle = (k + j / 5) * pi / 2
                pts.append(
                    p
                    + (xaxis * cos(angle) + yaxis * sin(angle)) * (r + rise)
                    + b.up * z
                )
        return pts

    def belt(mat, z, top, rise=0):
        lo, hi = ring(z, rise), ring(top, rise)
        for i, p in enumerate(lo):
            b.quad(mat, lo[i - 1], p, hi[i], hi[i - 1], scale=16)

    belt("entryglass", 0, 12)
    belt("gulfglass", 12, 228)
    belt("pyramidglass", 228, 240)
    belt("rim", 240, 242)
    for k in range(12, 229, 4):
        belt("steel", k - 0.15, k + 0.15, 0.12)
    for k in (11.7, 228, 240):
        belt("cloudlight", k, k + 0.16, 0.18)
    low, high = ring(0, 0.13), ring(240, 0.13)
    for i, p in enumerate(low):
        step = max(1, round((low[i - 1] - p).length / 2.05))
        for n in range(step):
            a = p.lerp(low[i - 1], n / step)
            q = high[i].lerp(high[i - 1], n / step)
            b.tube("steel", a, q, 0.076, 4)
    b.polygon("roofedge", ring(242), 242)
    b.box("vent", centre + b.up * 242.38, 13, 32, 0.76, -0.036)


def telus(b, centre):
    # the orthogonal 4 m bays remain square as successive rows offset. the top
    # homes occupy a much narrower diagonal plate than the offices at the foot.
    across, along = b.radial(-0.045), b.radial(pi / 2 - 0.045)
    base = centre + along * 2.2
    b.box("entryglass", base + b.up * 5.5, 34, 53, 11, -0.045, 10.8)
    for floor in range(58):
        t = min(1, max(0, (floor - 8) / 38))
        t = t * t * (3 - 2 * t)
        span = 34 - 16.4 * t
        z = 11 + floor * 3.64
        near, far = [], []
        for j in range(13):
            mid = base + along * (j - 6) * 4 + across * (j - 6) * 1.36 * t
            near.append(mid - across * span * 0.5)
            far.append(mid + across * span * 0.5)
        # terminate each stepped glass bay with dark folded aluminium. the
        # soffit behind the next balcony closes the exposed horizontal slab.
        for j, (a, d) in enumerate(zip(near, far)):
            side = along * 2
            points = (a - side, d - side, d + side, a + side)
            if 8 <= floor <= 46 or floor == 57:
                b.quad("cladding", *(p + b.up * (z + 3.64) for p in points))
            if j == 0:
                b.wall("pyramidglass", a - side, d - side, z, z + 3.22)
                b.wall("lift", a - side, d - side, z + 3.22, z + 3.64)
            if j == 12:
                b.wall("pyramidglass", d + side, a + side, z, z + 3.22)
                b.wall("lift", d + side, a + side, z + 3.22, z + 3.64)
            for edge, sign in [(near, -1), (far, 1)]:
                p = edge[j]
                start, end = p - side * sign, p + side * sign
                out = across * sign
                b.wall("pyramidglass", start, end, z, z + 3.2)
                b.wall("lift", start, end, z + 3.2, z + 3.64)
                if t > 0 and j < 12:
                    b.wall(
                        "cladding" if sign == 1 else "lift",
                        p + side,
                        edge[j + 1] + side,
                        z,
                        z + 3.64,
                    )
                if t > 0.1:
                    # the stepped residential bays have projecting balcony lips.
                    lip = out * (0.16 + 0.23 * t)
                    low = b.up * (z + 3.21)
                    b.quad(
                        "steel",
                        start + low,
                        end + low,
                        end + low + lip,
                        start + low + lip,
                    )
                    b.wall("steel", start + lip, end + lip, z + 3.21, z + 3.49)
                    b.wall("cloudlight", start + lip, end + lip, z + 3.49, z + 3.58)
                    b.wall(
                        "lift",
                        start + out * 0.14,
                        start + out * 0.14 + along * 0.21 * sign,
                        z,
                        z + 3.21,
                    )
    # split roof plant and setback screen follow the diagonal floorplate.
    for j in range(-3, 4):
        mid = base + along * j * 5.3 + across * j * 1.82
        b.box("cladding", mid + b.up * 222.55, 7.9, 5.1, 1.05, -0.045)
        b.box("vent", mid + b.up * 223.1, 5.1, 3.7, 0.38, -0.045)


def suncor(b, shape, height):
    # the two red granite towers share a floor module, with inset glass and
    # deeper piers at the chamfered ends. leave the adjacent glazed mall intact.
    b.edges("lobby", shape, 0, 8, 9)
    b.edges("bayglass", shape, 8, height - 10)
    band = shape.buffer(0.19, join_style="mitre")
    for z in range(8, height - 10, 5):
        b.edges("foothillstone", band, z, z + 1.74, 6)
    for a, axis, out, length in b.masonry_faces(shape):
        bays = round(length / 3.7)
        for i in range(bays + 1):
            p = a + axis * (length * i / bays) + out * 0.27
            b.box(
                "foothillstone",
                p + b.up * (height - 10) / 2,
                0.78 if i in (0, bays) else 0.42,
                0.6,
                height - 10,
                atan2(axis.y, axis.x),
                6,
            )
    for wall, depth, low, top in [
        ("foothillstone", 0, height - 10, height - 7),
        ("vent", -1.5, height - 7, height - 3),
        ("foothillstone", -1.5, height - 3, height),
    ]:
        plate = shape.buffer(depth, join_style="mitre")
        b.edges(wall, plate, low, top, 6)
        b.surface("cladding", plate, top)
    for a, axis, out, length in b.masonry_faces(shape):
        if length > 22:
            p = a + axis * length / 2 + out * 0.55
            b.box("steel", p + b.up * 6.3, length - 1, 1.4, 0.4, atan2(axis.y, axis.x))
            b.wall(
                "cloudlight", a + out * 1.27, a + axis * length + out * 1.27, 6.16, 6.32
            )


def eighth(b, shape, height, east):
    # the sloping crests face opposite ends of the block.
    outline = [b.point(xy) for xy in shape.simplify(0.32).exterior.coords[:-1]]
    if not shape.exterior.is_ccw:
        outline.reverse()
    low, _, high, _ = shape.bounds

    def top(x):
        t = (x - low) / (high - low)
        return height - (1 - t if east else t) * 32

    b.edges("entryglass", shape, 0, 9, 9)
    for a, d in pairwise(outline + outline[:1]):
        ha, hb = top(a.x), top(d.x)
        out = (d - a).normalized().cross(b.up)
        b.quad(
            "gulfglass", a + b.up * 9, d + b.up * 9, d + b.up * hb, a + b.up * ha, 16
        )
        for z in range(12, int(max(ha, hb)) - 1, 4):
            t = (z - min(ha, hb)) / max(abs(ha - hb), 0.01)
            aa = a.lerp(d, t) if ha < z else a
            dd = d.lerp(a, t) if hb < z else d
            b.wall("cladding", aa + out * 0.12, dd + out * 0.12, z - 0.4, z + 0.06)
        p, q = a + b.up * ha, d + b.up * hb
        b.quad(
            "steel",
            p + out * 0.18 - b.up * 1.42,
            q + out * 0.18 - b.up * 1.42,
            q + out * 0.18,
            p + out * 0.18,
        )
        b.tube("rim", a, p, 0.46, 5)
        b.tube("cloudlight", p, q, 0.15, 4)
    # triangulate the roof on its actual inclined plane.
    c = b.point(shape.centroid.coords[0])
    for p, q in pairwise(outline + outline[:1]):
        vertices = (c + b.up * top(c.x), p + b.up * top(p.x), q + b.up * top(q.x))
        b.batches["roofedge"].append((vertices, [(v.x / 4, v.y / 4) for v in vertices]))


def arena(b, centre):
    # quadratic saddle fitted to the city's 3d roof samples. use concentric rings
    # with parabolic seams so the saddle remains visible from the air and street.
    def roof(angle, r=1):
        x, y = 74 * r * cos(angle), 75 * r * sin(angle)
        h = 26.8 - 0.000145 * x * x + 0.00213 * y * y - 0.0039 * x * y
        return centre + b.point((x, y), h)

    steps = 96
    for j in range(steps):
        u, v = tau * j / steps, tau * (j + 1) / steps
        p, q = roof(u), roof(v)
        for i in range(1, 13):
            a, c = roof(u, i / 13), roof(v, i / 13)
            d, e = roof(u, (i + 1) / 13), roof(v, (i + 1) / 13)
            b.quad("roof", a, d, e, c)
            if j % 3 == 0:
                b.tube("roofedge", a, d, 0.085, 4)
        b.quad("rim", p - b.up * 2.3, q - b.up * 2.3, q, p)
        b.quad(
            "sky360", p - b.up * 2.48, q - b.up * 2.48, q - b.up * 2.3, p - b.up * 2.3
        )
        # scalloped upper concourse, set behind the cantilevered roof.
        near = centre + (p - centre) * 0.935
        far = centre + (q - centre) * 0.935
        a, d = b.point(near, 9), b.point(far, 9)
        b.wall("entryglass", a, d, 0, 9, 11)
        b.quad("concrete", a, d, far, near, 8)
        b.quad("roofedge", near, far, q - b.up * 2.48, p - b.up * 2.48)
        b.tube("rim", b.point(a, 0), near, 0.36, 5)
        b.tube("cloudlight", a, d, 0.19, 4)
    for j in range(steps):
        p, q = roof(tau * j / steps, 1 / 13), roof(tau * (j + 1) / steps, 1 / 13)
        vertices = (centre + b.up * 26.8, p, q)
        b.batches["roof"].append((vertices, [(v.x / 4, v.y / 4) for v in vertices]))


def library(b, shape):
    # a coarse triple-glazing module with white folded panels. the wood soffit
    # rises on the west entrance face facing city hall.
    b.edges("entryglass", shape, 0, 8, 11)
    b.edges("pyramidglass", shape, 8, 20.4)
    b.surface("roof", shape, 20.4)
    # wrap the entrance canopy around the surveyed west wall on a continuous
    # curve. the leading edge lifts away from the west face at the crown.
    ribs = []
    for i in range(37):
        f = i / 36
        x = 130 + 58 * f
        y = shape.intersection(LineString([(x, 590), (x, 670)])).bounds[1]
        arch = sin(pi * f) ** 0.64
        h = 2.6 + 6.7 * arch
        ribs.append(
            (
                b.point((x, y + 0.07), h - 0.8),
                b.point((x, y - 1.02 - 4.8 * arch), h),
                b.point((x, y - 1.02 - 4.8 * arch), h + 1.2),
                b.point((x, y + 0.07), h + 1.4),
            )
        )
    for (a, c, d, e), (p, q, r, s) in pairwise(ribs):
        b.quad("wood", a, p, q, c, 3)
        b.quad("wood", c, q, r, d, 3)
        b.quad("wood", d, r, s, e, 3)
        b.tube("bronze", a, c, 0.09, 4)
        b.tube("cloudlight", c, q, 0.067, 4)
    for a, axis, out, length in b.masonry_faces(shape):
        count = round(length / 4.5)
        w = length / count
        for k in range(count):
            point = a + axis * (k + 0.5) * w
            half = axis * w * 0.5
            for row in range(3):
                base = 4 + row * 5.4
                if row == 0 and out.y < -0.3 and 130 < point.x < 188:
                    continue
                centre = point + out * 0.25 + b.up * (base + 2.7)
                l, r = centre - half, centre + half
                apex = centre + b.up * 2.7
                foot = centre - b.up * 2.7
                left, right = l + b.up * 1.4, r + b.up * 1.4
                for p, q in [
                    (left, apex),
                    (apex, right),
                    (left, l - b.up * 1.4),
                    (l - b.up * 1.4, foot),
                    (foot, r - b.up * 1.4),
                ]:
                    b.tube("ivory", p, q, 0.14, 4)
                if (k + row) % 3 == 0:
                    b.quad("roof", foot, r - b.up * 1.4, right, centre)
                else:
                    b.quad("rim", centre, right, apex, left)


def bridges(b, city):
    # ordinary river footbridges stop at the banks. the peace bridge gets a
    # continuous open deck and paired red helices over its survey centreline.
    water = city.lake.buffer(2)
    for line in city.data["footbridges"]:
        for segment in get_parts(LineString(line).intersection(water)):
            if not isinstance(segment, LineString) or segment.length < 4:
                continue
            for m, n in pairwise(segment.coords):
                p, q = b.point(m), b.point(n)
                if (p - q).length < 0.1:
                    continue
                angle = atan2(q.y - p.y, q.x - p.x)
                b.box("concrete", (p + q) / 2, (p - q).length, 3.7, 0.36, angle, 5)
                for side in (-1, 1):
                    offset = b.radial(angle + pi / 2) * side * 1.74 + b.up * 1.3
                    b.tube("lift", p + offset, q + offset, 0.1, 4)
                    b.tube("steel", p + offset, p + offset - b.up * 1.32, 0.095, 4)
    a, d = map(b.point, city.data["peace_bridge"])
    axis = (d - a).normalized()
    length = (d - a).length
    normal = b.up.cross(axis)
    angle = atan2(axis.y, axis.x)
    midpoint = (a + d) * 0.5
    b.box("cladding", midpoint - b.up * 0.15, length, 7.75, 0.54, angle)
    b.box("path", midpoint + b.up * 0.11, length, 6.4, 0.1, angle, 4)
    b.box("asphalt", midpoint + b.up * 0.16, length, 2.42, 0.04, angle, 5)
    for side in (-1, 1):
        for z, r, mat in (
            (0.25, 0.27, "sky360"),
            (1.3, 0.075, "cloudlight"),
            (1.42, 0.11, "sky360"),
        ):
            v = normal * side * 3.37 + b.up * z
            b.tube(mat, a + v, d + v, r)
        b.wall(
            "skylight", a + normal * side * 3.33, d + normal * side * 3.33, 0.32, 1.37
        )

    def ring(t, theta):
        return (
            a
            + axis * (t * length)
            + normal * (3.8 * cos(theta))
            + b.up * (1.72 + 3.43 * sin(theta))
        )

    for k in range(12):
        # each double arch leans into its neighbour above the glass roof.
        for side in (-1, 1):
            arch = [
                ring((k + j / 22) / 12, pi / 2 + side * (j / 22 - 0.5) * (pi + 0.85))
                for j in range(23)
            ]
            for p, q in pairwise(arch):
                b.tube("sky360", p, q, 0.23, 6)
        for j in range(8):
            u, v = 0.49 + j * 0.27, 0.49 + (j + 1) * 0.27
            b.quad(
                "skylight",
                ring(k / 12, u),
                ring(k / 12, v),
                ring((k + 1) / 12, v),
                ring((k + 1) / 12, u),
            )


def centre_street(b, city):
    # the fifth avenue entrances and projecting marquees wrap both sides
    # of the intersection. keep each door flush with the collision footprint.
    for x, y, angle, name, width in [
        (-120.6, 109.2, -0.94, "bowname", 12.6),
        (-78.2, 155.7, 0.66, "bowname", 11.2),
        (-130.8, 51.6, -2.38, "suncor", 21),
    ]:
        u = b.radial(angle)
        v = u.cross(b.up)
        o = b.point((x, y))
        for h, depth, tall, mat in [
            (4.8, 3.8, 0.28, "steel"),
            (5.8, 3.7, 1.82, "lift"),
            (6.74, 3.86, 0.14, "rim"),
            (4.63, 3.9, 0.11, "cloudlight"),
        ]:
            b.box(mat, o + v * 0.98 + b.up * h, width, depth, tall, angle)
        centre = o + v * 2.89
        b.wall(
            name,
            centre - u * width * 0.46,
            centre + u * width * 0.46,
            5.1,
            6.5,
            fit=True,
        )
        for j in range(-2, 3):
            p = o + u * j * 2.25 + v * 0.66
            b.box("lobby", p + b.up * 2.32, 2.22, 0.48, 4.64, angle, 8.8)
            b.box("rim", p + u * 1.12 + v * 0.26 + b.up * 2.32, 0.12, 0.17, 4.64, angle)
            b.box("steel", p + v * 0.27 + b.up * 3.1, 2.2, 0.08, 0.095, angle)
            for side in (-1, 1):
                b.box(
                    "rim",
                    p + v * 0.39 + u * side * 0.22 + b.up * 1.26,
                    0.06,
                    0.08,
                    0.9,
                    angle,
                )

    # mapped waiting shelters on both sides of centre street.
    for x, y, side in [(-234.0, 97.6, -1), (-215.5, 68.6, 1)]:
        origin = b.point((x, y), 0.16)
        u = b.radial(-0.04)
        v = b.up.cross(u) * side

        def at(s, d, z=0, origin=origin, u=u, v=v):
            return origin + u * s + v * d + b.up * z

        for k in (-1, 1):
            for depth in (-0.84, 0.8):
                b.box("lift", at(3.02 * k, depth, 1.34), 0.1, 0.1, 2.68, -0.04)
                city.add_obstacle(at(3.02 * k, depth), 0.13)
            b.wall("skylight", at(3 * k, -0.83), at(3 * k, 0.67), 0.33, 2.54)
        b.wall("skylight", at(-3, -0.86), at(3, -0.86), 0.32, 2.54)
        for h, mat, thick in [
            (2.52, "cloudlight", 0.06),
            (2.67, "busred", 0.24),
            (2.84, "lift", 0.1),
        ]:
            b.box(mat, at(0, 0, h), 6.63, 2.13, thick, -0.04)
        b.box("busred", at(-3.19, 0, 2.55), 0.34, 2.14, 0.62, -0.04)
        b.wall(
            "busstop",
            at(-3.37, side * 1.03),
            at(-3.37, -side * 1.03),
            2.54,
            2.87,
            fit=True,
        )
        b.box("wood", at(0, -0.42, 0.52), 4.82, 0.58, 0.16, -0.04)
        for k in (-2, -1, 0, 1, 2):
            city.add_obstacle(at(k, -0.49), 0.54)
            b.box("steel", at(k, -0.42, 0.23), 0.14, 0.52, 0.5, -0.04)

    # a row of marked bays in the open block beside the car rental office.
    # use the existing moving parked vehicles and their collision registration.
    b.box("asphalt", b.point((-202, 114), -0.044), 54, 27, 0.08, -0.04, 5)
    for k in range(16):
        x = -226 + 3.2 * k
        y = 105 - 0.04 * (x + 226)
        b.box("white", b.point((x, y), 0.008), 0.1, 5.8, 0.016, -0.04)
        if k in (0, 1, 3, 4, 7, 8, 10, 11, 13, 14):
            city.cars.append(((x + 1.6, y - 0.06), -0.04 + (k % 3 == 0) * pi))
    for x, y, mat, w, h in [
        (-215, 98.7, "carpark", 1.54, 1.54),
        (-225, 65, "parkname", 3.74, 0.63),
    ]:
        o = b.point((x, y))
        b.box("lift", o + b.up * 1.4, 0.18, 0.18, 2.8)
        b.box("rim", o + b.up * 2.9, 0.22, w + 0.16, h + 0.16)
        b.wall(
            mat,
            o + b.point((-0.12, w / 2)),
            o + b.point((-0.12, -w / 2)),
            2.9 - h / 2,
            2.9 + h / 2,
            fit=True,
        )
        city.add_obstacle(o, 0.2)

    # small planted beds, slatted benches and steel posts outside the
    # walking lanes. each bed includes a stone seat on the sidewalk side.
    for x in (-222, -209, -198, -184, -172):
        for side in (-1, 1):
            y = 83.3 - 0.04 * (x + 222) + side * 14.4
            o = b.point((x, y))
            if not city.clear(o, 2.5) or city.paths.dwithin(Point(x, y), 2.3):
                continue
            u = b.radial(-0.04)
            v = b.up.cross(u) * side
            b.box("stone", o + b.up * 0.36, 4.25, 1.64, 0.76, -0.04, 3)
            b.box("rim", o + b.up * 0.78, 4.34, 1.73, 0.15, -0.04)
            b.box("hedge", o + b.up * 0.95, 4.02, 1.38, 0.45, -0.04, 2)
            for j in range(13):
                p = o + u * (j - 6) * 0.292 + v * (0.32 * sin(j * 4))
                b.box(
                    "flower",
                    p + b.up * (1.16 + 0.045 * sin(j * 2)),
                    0.22,
                    0.31,
                    0.15,
                    j,
                )
            for j in range(4):
                b.box(
                    "wood",
                    o - v * (0.91 + 0.142 * j) + b.up * 0.48,
                    3.4,
                    0.128,
                    0.1,
                    -0.04,
                )
            for i in (-1, 1):
                b.box(
                    "lift",
                    o + u * 1.48 * i - v * 1.11 + b.up * 0.24,
                    0.14,
                    0.51,
                    0.48,
                    -0.04,
                )
            for i in range(-2, 3):
                city.add_obstacle(o + u * i * 0.84 - v * 0.22, 0.94)
    for i in range(9):
        x = -138 + 5 * i
        o = b.point((x, 92.9 - 0.04 * (x + 138)))
        if city.clear(o, 1.7) and not city.paths.dwithin(Point(o[:2]), 0.9):
            b.tube("steel", o, o + b.up * 0.94, 0.17)
            b.tube("cloudlight", o + b.up * 0.79, o + b.up * 0.89, 0.174)
            b.tube("lift", o + b.up * 0.94, o + b.up * 1.02, 0.18, 8, 0.023)
            city.add_obstacle(o, 0.17)
    wonderland(b, city)


def wonderland(b, city):
    # oval wire portrait in the south plaza. use a tapered jaw, a rounded
    # forehead, eye sockets, nose and lips to shape both families of wires.
    centre = b.point((-72.2, 133.6))
    forward = b.radial(-1.28)
    across = b.up.cross(forward)

    def width(h):
        r = max(0, 1 - ((h - 6.18) / 5.86) ** 2) ** 0.5
        return 3.86 * r * (0.62 + 0.38 * min(h / 5, 1))

    def node(theta, h):
        t = (h - 6.18) / 5.86
        r = max(0, 1 - t * t) ** 0.5
        x = width(h) * cos(theta)
        depth = 4.36 * r * sin(theta)
        if sin(theta) > 0:

            def lobe(x0, z0, sx, sz):
                return exp(-(((abs(x) - x0) / sx) ** 2) - ((h - z0) / sz) ** 2)

            depth += sin(theta) * (
                1.44 * lobe(0, 4.51, 0.61, 0.55)
                + 0.83 * lobe(0, 5.35, 0.38, 1.03)
                - 0.84 * lobe(1.48, 5.68, 0.76, 0.4)
                + 0.48 * lobe(1.52, 6.21, 1.1, 0.39)
                + 0.28 * lobe(1.65, 4.7, 0.79, 0.8)
                + 0.47 * lobe(0, 3.19, 1.06, 0.37)
                + 1.12 * lobe(0, 1.91, 1.52, 0.81)
            )
        return centre + across * x + forward * (depth - 0.12 * (h - 5)) + b.up * h

    rows = [[node(k * tau / 32, h * 0.36 + 0.36) for k in range(32)] for h in range(33)]
    for i, row in enumerate(rows):
        for j, p in enumerate(row):
            b.tube("wirework", p, row[j - 1], 0.04, 4)
            if i:
                b.tube("wirework", rows[i - 1][j], p, 0.04, 4)
    b.tube("concrete", centre, centre + b.up * 0.4, 1.12, 24)

    # trace the eyelids, brows, lips and outer ears in additional nested hoops.
    def face_wire(points):
        pts = [node(acos(x / width(z)), z) + forward * 0.06 for x, z in points]
        for a, d in pairwise(pts):
            b.tube("wirework", a, d, 0.073, 4)

    loop = [i * tau / 20 for i in range(21)]
    for side in (-1, 1):
        face_wire([(side * (1.43 + 0.91 * cos(t)), 5.59 + 0.21 * sin(t)) for t in loop])
        face_wire(
            [(side * (1.48 + 1.1 * cos(t)), 6.35 + 0.22 * sin(t)) for t in loop[:11]]
        )
        for r in (1, 0.67):
            ear = [
                centre
                + across * side * (3.72 + 0.51 * r * cos(t))
                + forward * (0.44 * cos(t) - 0.4)
                + b.up * (5.06 + 1.13 * r * sin(t))
                for t in loop
            ]
            for a, d in pairwise(ear):
                b.tube("wirework", a, d, 0.072, 4)
    face_wire([(1.28 * cos(t), 3.18 + 0.23 * sin(t)) for t in loop])
    city.add_obstacle(centre, 3.7)


def cupola(b, centre):
    # the former school's small clock tower rests on a pedestal in harmony park.
    for z, w, depth, mat in [
        (0.4, 5.8, 0.8, "stone"),
        (2.1, 3.4, 2.6, "brick"),
        (3.75, 5.6, 0.7, "concrete"),
        (5.5, 4.58, 3, "foothillstone"),
        (7.12, 5.51, 0.39, "ivory"),
    ]:
        b.box(mat, centre + b.up * z, w, w, depth, -0.04, 4)
    for i in range(4):
        u = b.radial(i * pi / 2 - 0.04)
        v = u.cross(b.up)
        for side in (-1, 1):
            b.box(
                "stone",
                centre + u * side * 2.02 + v * 2.34 + b.up * 5.6,
                0.33,
                0.39,
                2.9,
                i * pi / 2 - 0.04,
            )
        q = centre + v * 2.35
        b.wall("parkclock", q - u * 1.16, q + u * 1.16, 4.36, 6.68, fit=True)
        p = centre + v * 2.86 + b.up * 7.31
        q = centre + v * 0.35 + b.up * 9.84
        b.quad("patina", p - u * 2.86, p + u * 2.86, q + u * 0.35, q - u * 0.35)
    b.tube("bronze", centre + b.up * 9.82, centre + b.up * 10.64, 0.5, 8, 0.08)
