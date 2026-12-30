"""downtown dubai. use the mapped tower plates, including the separate wings of the burj."""

import math
from itertools import pairwise

from shapely import Point, Polygon, get_parts, union_all
from shapely.affinity import scale

BURJ = 446646206
MALL = -18195959
OPERA = 475848632
# these footprints include the shopping or hotel podium below much narrower towers. the podium
# gets its walls like every other house, and the towers on it are built here.
PODIUMS = {
    47515674: 20,
    382072013: 25,
    382096518: 30,
    727330756: 25,
    457680262: 25,
    238284905: 28,
    1148163194: 20,
    723558047: 19,
    723558400: 19,
}

# the tub of a palm from its foot to the middle: height, radius and what follows. a line of
# light runs below the rim, and low plants cover the earth.
TUB = [
    (0, 0.64, "bronze"),
    (0.42, 0.69, "goldlight"),
    (0.45, 0.7, "bronze"),
    (0.52, 0.7, "bronze"),
    (0.52, 0.61, "bronze"),
    (0.45, 0.6, "hedge"),
    (0.6, 0.5, "hedge"),
    (0.64, 0.24, ""),
]


def custom_ids(data):
    return {BURJ, MALL, OPERA, *PODIUMS}


def build(b, city):
    shells = {
        r["id"]: Polygon(r["points"]).buffer(0)
        for r in city.data["buildings"]
        if r["id"] in custom_ids(city.data)
    }
    plates = {key: [] for key in shells}
    for part in city.data["parts"]:
        key = part.get("parent")
        if key in plates and part["height"] > 0:
            plates[key].append((part["height"], Polygon(part["points"]).buffer(0)))

    def volume(shape, bottom, height, material="gulfglass", repeat=16):
        b.edges(material, shape, bottom, height, repeat)
        b.surface("roofedge", shape, height)

    # merge adjoining wing plates at each setback. the resulting silhouette
    # rotates in plan as each buttress ends, without internal intersecting walls.
    volume(shells[BURJ], 0, 15, "entryglass", 10)
    last = 15
    for height in sorted({h for h, _ in plates[BURJ] if h > 15}):
        shape = (
            union_all([s for h, s in plates[BURJ] if h >= height])
            .buffer(0.08)
            .buffer(-0.08)
            .simplify(0.22)
        )
        skin(b, shape, last, height)
        b.surface("roofedge", shape, height)
        b.edges("steel", shape.buffer(0.18, quad_segs=2), height - 0.4, height + 0.6)
        last = int(height)
    tip = b.point((-2.27, -24.65), 828)
    b.tube("beacon", tip - b.up * 1.4, tip + b.up * 0.04, 0.68)
    # the steel pipe at the top. one place in the texture is one fin all around it.
    for i in range(12):
        a, c = b.radial(math.tau * i / 12), b.radial(math.tau * (i + 1) / 12)
        low, high = tip - b.up * 117, tip - b.up
        corners = low + a * 1.68, low + c * 1.68, high + c * 0.59, high + a * 0.59
        b.quad("burjglass", *corners, uv=[(0, 0)] * 4)
    for key, base in PODIUMS.items():
        outline = shells[key]
        b.edges("goldlight", outline, base, base + 0.42)
        for top, plate in plates[key]:
            if top <= base + 2 or plate.area < 80:
                continue
            # the roof of the podium lies behind a parapet.
            volume(plate, base - 1, top)
            b.edges("rim", plate.buffer(0.35), top - 3, top)
            b.edges("goldlight", plate.buffer(0.55), top - 1.1, top)
            for level in range(base + 28, int(top) - 2, 28):
                b.edges("rim", plate.buffer(0.24, quad_segs=1), level, level + 0.76)
    # sky views observation bridge between the two towers.
    a, c = b.point((-444, -417), 220), b.point((-499, -340), 220)
    angle = math.atan2(c.y - a.y, c.x - a.x)
    for z, w, h, mat in [
        (0, 15, 6, "steel"),
        (4, 16, 2, "gulfglass"),
        (5, 16.5, 0.38, "goldlight"),
    ]:
        b.box(mat, (a + c) * 0.5 + b.up * z, (c - a).length, w, h, angle, 16)
    # a dhow-shaped opera house, with a cantilevered bronze roof.
    opera = shells[OPERA]
    volume(opera, 0, 40, "gulfglass")
    for h in (5, 24, 37):
        b.edges("bronze", opera.buffer(0.8), h, h + 1.2)
    volume(scale(opera, 1.1, 1.04), 40, 44, "bronze")
    b.edges("goldlight", opera.buffer(0.42), 36, 37)
    mall = shells[MALL]
    volume(mall, 0, 20, "tower", 12)
    for material, low, high in [
        ("entryglass", 0.6, 8.5),
        ("bronze", 9, 10),
        ("goldlight", 10, 10.45),
        ("goldlight", 19, 20),
    ]:
        b.edges(material, mall.buffer(0.24, quad_segs=1), low, high, 12)
    # the long glass galleries are inset from the terracotta parapet.
    for line in get_parts(mall.buffer(0.3).exterior):
        for s in range(2, int(line.length), 6):
            q = line.interpolate(s)
            b.tube("ivory", b.point(q.coords[0], 0), b.point(q.coords[0], 10), 0.26, 5)
    for start, end in [
        ((-192.42, 501.03), (-231.54, 436.38)),
        ((-86.43, 675.05), (-120.28, 616.8)),
        ((284.35, 660.35), (205.04, 703.98)),
        ((-257.9, 385.22), (-280.62, 347.84)),
    ]:
        marquee(b, start, end)
    fountain(b)
    palms(b, city)


def skin(b, shape, bottom, height):
    """walls that count on around the tower, so that the fins of deck/burj.js keep their distance."""
    for poly in b.parts(shape):
        for ring in (poly.exterior, *poly.interiors):
            far = 0
            for a, c in pairwise(ring.coords):
                corners = [
                    b.point(p, h)
                    for p, h in ((a, bottom), (c, bottom), (c, height), (a, height))
                ]
                on, up = far + math.dist(a, c), height - bottom
                uv = [
                    (u / 16, v / 16)
                    for u, v in ((far, 0), (on, 0), (on, up), (far, up))
                ]
                b.quad("burjglass", *corners, uv=uv)
                far = on % 1.4


def marquee(b, start, end):
    a, d = b.point(start), b.point(end)
    axis = (d - a).normalized()
    normal = axis.cross(b.up)
    if normal.dot((a + d) * 0.5 - b.point((0, 444))) < 0:
        a, d, normal = d, a, -normal
    a, d = a + normal * 1.48, d + normal * 1.48
    b.box(
        "bronze",
        (a + d) * 0.5 - normal * 1.1 + b.up * 14.6,
        (d - a).length + 0.78,
        2,
        8.5,
        math.atan2(axis.y, axis.x),
    )
    b.wall("mallgold", a, d, 10.7, 18.5, fit=True)


def fountain(b):
    # five rings connected by curved lines of illuminated jets in the lake.
    centres = [
        (252, 60, 15),
        (204, 118, 23),
        (151, 179, 32),
        (134, 238, 24),
        (175, 292, 16),
    ]

    def jet(x, y, height):
        q = b.point((x, y))
        b.tube("waterjet", q, q + b.up * height, 0.64, 5, 0.23)
        b.tube("goldlight", q - b.up, q + b.up * 0.15, 0.87, 5)

    for j, (x, y, r) in enumerate(centres):
        jet(x, y, (35, 64, 123, 73, 28)[j])
        n = round(r * 1.45)
        for k in range(n):
            t = math.tau * k / n
            jet(
                x + r * math.cos(t), y + r * math.sin(t), 11 + 16 * math.cos(3 * t) ** 2
            )
        if j > 0:
            a, c, _ = centres[j - 1]
            for k in range(1, 19):
                t = k / 19
                jet(
                    a + (x - a) * t + 6 * math.sin(math.pi * t),
                    c + (y - c) * t,
                    19 + 14 * math.sin(math.pi * t),
                )


def palms(b, city):
    occupied = []
    for name, width, _, road in city.roads:
        if name not in ("Sheikh Mohammed bin Rashid Boulevard", "Burj Khalifa Street"):
            continue
        for step in range(9, int(road.length), 17):
            for side in (-1, 1):
                xy, _ = city.pose(road, step, side * (width / 2 + 2.65))
                centre = Point(xy)
                if (
                    not city.clear(xy, 1.45)
                    or city.near_crossing(centre, 12)
                    or any(centre.dwithin(q, 9) for q in occupied)
                ):
                    continue
                occupied.append(centre)
                city.add_obstacle(xy, 0.7)
                city.tree(xy, "datePalm", 10.4 + math.sin(step) * 1.3)
                b.revolved(b.point(xy, 0.12), TUB, 10)
