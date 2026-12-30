"""bridges for animals over the highway: earth and spruces on two arches of concrete.

openstreetmap draws such a bridge as a short tunnel on each of the two roads of the highway. the arches stand around
the paved lanes and shoulders of these pieces. their height and the slope of the earth are estimates.
"""

from math import atan2, dist

HIGHWAY = "Trans-Canada Highway"
# half the width of an arch, how far its middle lies outside the middle of the lanes, because the outer shoulder is
# the wide one, and how high the earth lies above the road.
HALF, ASIDE, HIGH = 8.4, 0.8, 9.6
# so far out the earth comes down to the ground of the forest.
FOOT = 62


def crossings(roads):
    """each bridge as its middle, the way of the westbound road, its length along it, and where its arches stand."""
    below = [road for road in roads if road[0] == HIGHWAY and road[2] < 0]
    found = []
    for _, _, _, _, path in below:
        a, b = tuple(path[:2]), tuple(path[-2:])
        if b[1] < a[1]:
            continue
        # the other road goes the other way beside it.
        back = min((r[4] for r in below if r[4][-1] < r[4][1]), key=lambda p: dist(p[-2:], a))
        assert dist(back[-2:], a) < 60
        long = dist(a, b)
        dx, dz = (b[0] - a[0]) / long, (b[1] - a[1]) / long
        middle = [(a[0] + b[0] + back[0] + back[-2]) / 4, (a[1] + b[1] + back[1] + back[-1]) / 4]
        # to the right of somebody who drives to the west.
        right = lambda p: (p[1] - middle[1]) * dx - (p[0] - middle[0]) * dz
        arches = [(right(a) + right(b)) / 2 + ASIDE, (right(back) + right(back[-2:])) / 2 - ASIDE]
        found.append({"at": [round(v, 1) for v in middle], "way": [round(dx, 4), round(dz, 4)], "long": round(long, 1), "arches": [round(v, 2) for v in arches], "half": HALF, "high": HIGH, "foot": FOOT})
    return found


def walls(crossing):
    """the concrete between the arches and outside of them, as blocks that a car can hit."""
    (x, z), (dx, dz), (right, left), half = crossing["at"], crossing["way"], crossing["arches"], crossing["half"]
    angle, out = atan2(dz, dx), []
    for a, b in ((left - half - 16, left - half), (left + half, right - half), (right + half, right + half + 16)):
        s = (a + b) / 2
        out.append([round(x - dz * s, 1), round(z + dx * s, 1), crossing["long"], round(b - a, 1), crossing["high"] - 1, round(angle, 4)])
    return out
