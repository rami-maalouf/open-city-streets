"""sample bridge grades for both the web renderer and rust tyre contacts."""

from itertools import pairwise
from math import ceil, cos, dist, sin
from pathlib import Path
from struct import pack

from shapely import LineString, Polygon, STRtree

ROOT = Path(__file__).parent

# x or negative z in game space, followed by upper road surface elevation.
# the western crossing carries eastbound cars on the lower deck.
GOLD = [
    (-4256, 65.4),
    (-3970, 68),
    (-3430, 72),
    (-2740, 78),
    (-2170, 76),
    (-1820, 65),
    (-1560, 52),
]
BAY = [
    (610, 0),
    (1080, 36),
    (1440, 66),
    (2360, 69),
    (2700, 61),
    (2870, 60),
    (3240, 57),
    (3700, 45),
    (4750, 20),
    (5400, 12),
    (6040, 5.6),
    (6112, 3.9),
]


def interpolate(points, x):
    for (a, h), (b, k) in pairwise(points):
        if x <= b:
            return h + max(0, (x - a) / (b - a)) * (k - h)
    return points[-1][1]


def clear_approaches(buildings, centerlines):
    # mapped towers, piers and buildings under the viaduct cannot be extruded
    # as solid offices. test the rotated footprints used by the renderer.
    index = STRtree(centerlines)
    for building in buildings:
        x, z, w, d, _, angle = building
        if not (-4500 < x < 1150 and (-6400 < z < -300 or 6700 < z < 7700)):
            yield building
            continue
        c, s = cos(angle) * 0.5, sin(angle) * 0.5
        footprint = Polygon(
            (x + a * c - b * s, z + a * s + b * c)
            for a, b in ((w, d), (w, -d), (-w, -d), (-w, d))
        )
        if not index.query(footprint, predicate="dwithin", distance=13).size:
            yield building


def export(roads):
    data = bytearray()
    centerlines = []
    for r, (name, width, layer, one, p) in enumerate(roads):
        golden = name == "Golden Gate Bridge"
        if not one or not (golden or name == "Bay Bridge"):
            continue
        if golden and not layer and max(p[::2]) > -1560:
            continue
        if not golden and (min(p[1::2]) < -6250 or max(p[1::2]) > -530):
            continue
        centerlines.append(LineString(list(zip(p[::2], p[1::2]))))
        # maintain lane identity even when two carriageways are directly stacked.
        lane = (1 if p[0] > p[-2] else 2) if golden else (3 if p[1] > p[-1] else 4)

        def profile(x, z, lane=lane, golden=golden):
            # match the staged terrain at the portals. interpolating the raw dem
            # under an elevated road would reintroduce shoreline cliffs.
            if golden:
                # the northbound deck begins eight metres further on, where the road before it is lower.
                south = 0.55 * max(0, (x + 1640) / 72) if lane == 1 else 0
                return interpolate(GOLD, x) - south + (0.56 if lane == 1 else -0.52) * max(
                    0, min(1, (-x - 4130) / 120)
                )
            y = interpolate(BAY, -z)
            if lane == 3:
                y -= 10 * max(0, min(1, (-z - 610) / 140, (z + 3340) / 415))
            return y + (0.64 if lane == 3 else -0.79) * max(
                0, min(1, (-z - 5990) / 118)
            )

        for k in range(0, len(p) - 2, 2):
            x, z, u, v = p[k : k + 4]
            length = dist((x, z), (u, v))
            steps = ceil(length / 14)

            def point(i, x=x, z=z, u=u, v=v, steps=steps, profile=profile):
                t = i / steps
                a, b = x + (u - x) * t, z + (v - z) * t
                return (a, b, profile(a, b))

            for i in range(steps):
                data.extend(
                    pack(
                        "<12f",
                        *point(i),
                        *point(i + 1),
                        4.68 if golden else 10.15,
                        lane,
                        r,
                        k,
                        i,
                        steps,
                    )
                )
    (ROOT.parent / "deck/bridges.bin").write_bytes(data)
    print("bridge sections", len(data) // 48)
    return centerlines
