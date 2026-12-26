"""the middle of banff: one avenue instead of two roads, and what stands along it.

openstreetmap has the trees and the benches. the strip in the middle of the avenue, its flower tubs, its lamps with
banners and the pillars at the corners follow photographs, and their places on it are estimates.
"""

from math import atan2, dist

from shapely import LineString, Point, STRtree

AVENUE = "Banff Avenue"
# the north end of the bridge and the corner of wolf street, and the corners between them, in metres along the avenue.
START, END = (-14060.7, 105500.7), (-14613.7, 105471.9)
CORNERS = (104.2, 352.3, 553.7)
# from kerb to kerb. the strip in the middle ends this far from the middle of a corner.
WIDTH, GAP = 15.8, 14
# the part of the town that has its trees from the map: north, east, south, west.
TOWN = (-14760, 105330, -14010, 105640)

long = dist(START, END)
way = ((END[0] - START[0]) / long, (END[1] - START[1]) / long)


def along(p):
    """metres along the avenue, and to the west of the line between its ends."""
    x, z = p[0] - START[0], p[1] - START[1]
    return x * way[0] + z * way[1], x * way[1] - z * way[0]


def pairs(flat):
    return list(zip(flat[::2], flat[1::2]))


def in_one(roads):
    """the two roads of the avenue lie closer together than they are wide. in the middle of the town one road takes
    their place, and the streets that cross them meet it in one point. it runs before connected() of the network."""

    def inside(p):
        s, aside = along(p)
        return -1 < s < long + 1 and abs(aside) < 8

    mine = [road for road in roads if road[0] == AVENUE and road[3] and all(map(inside, road[4]))]
    ahead, back = [], []
    for _, _, _, _, path, *_ in sorted(mine, key=lambda road: along(road[4][0])[0]):
        north = along(path[-1])[0] > along(path[0])[0]
        (ahead if north else back).extend(path if north else path[::-1])
    line = LineString(sorted(set(back), key=along))
    middle = []
    for p in dict.fromkeys(ahead):
        q = line.interpolate(line.project(Point(p)))
        middle.append((round((p[0] + q.x) / 2, 1), round((p[1] + q.y) / 2, 1)))
    one = [AVENUE, WIDTH, 0, 0, middle, *mine[0][5:]]

    out = []
    for road in roads:
        if road in mine:
            if road is mine[0]:
                out.append(one)
            continue
        if any(map(inside, road[4])):
            path = []
            for p in road[4]:
                near = min(middle, key=lambda c: dist(c, p))
                p = near if dist(near, p) < 6 else p
                if not path or p != path[-1]:
                    path.append(p)
            if len(path) < 2:
                continue
            road = [*road[:4], path, *road[5:]]
        out.append(road)
    return out


def strips():
    """the strip in the middle of each block, as its two ends in metres along the avenue."""
    ends = [46, *(c + side for c in CORNERS for side in (-GAP, GAP))][:-1]
    return list(zip(ends[::2], ends[1::2]))


def tubs(line):
    """the flower tubs: one near each end of a strip, and the others about thirty metres apart."""
    spots = []
    for a, b in strips():
        a, b = a + 2.2, b - 2.2
        count = round((b - a) / 31)
        spots += [(*line.interpolate(a + k * (b - a) / count).coords[0], int(k % 2 == 0)) for k in range(count + 1)]
    return spots


def course(roads):
    return LineString(pairs(next(r[4] for r in roads if r[0] == AVENUE and r[1] == WIDTH and not r[3])))


def blocks(roads):
    """what a car can hit there: the tubs, as houses that are drawn by the model of the avenue."""
    angle = round(atan2(way[1], way[0]), 4)
    return [[round(x, 1), round(z, 1), 1.3, 1.3, 1.1, angle] for x, z, _ in tubs(course(roads))]


def avenue(nodes, world):
    """what the model of the avenue gets."""
    roads, line = world["roads"], course(world["roads"])
    near = Point(START).buffer(1200)
    paths = [(LineString(pairs(r[4])), r[1] / 2) for r in roads if r[2] >= 0 and near.contains(Point(r[4][:2]))]
    streets = STRtree([path for path, _ in paths])
    trees, benches = [], []
    for tags, (x, z) in nodes:
        if not (TOWN[0] < x < TOWN[2] and TOWN[1] < z < TOWN[3]):
            continue
        here = Point(x, z)
        # a road of the survey may be wider than the real one, so a tree in it goes back behind the kerb.
        for k in streets.query(here, predicate="dwithin", distance=9):
            path, half = paths[k]
            gap, foot = path.distance(here), path.interpolate(path.project(here))
            if 0.5 < gap < half + 0.7:
                x, z = foot.x + (x - foot.x) * (half + 0.7) / gap, foot.y + (z - foot.y) * (half + 0.7) / gap
        if any(paths[k][0].distance(Point(x, z)) < paths[k][1] + 0.3 for k in streets.query(Point(x, z), predicate="dwithin", distance=9)):
            continue
        if tags.get("natural") == "tree":
            needles = tags.get("leaf_type") == "needleleaved" or tags.get("genus") in ("Picea", "Pinus")
            trees.append([round(x, 1), round(z, 1), int(needles)])
        elif tags.get("amenity") == "bench":
            foot = line.interpolate(line.project(Point(x, z)))
            size = dist((foot.x, foot.y), (x, z))
            # it looks at the avenue.
            benches.append([round(x, 1), round(z, 1), round((foot.x - x) / size, 3), round((foot.y - z) / size, 3)])
    return {
        "at": [round(v, 1) for v in line.interpolate(330).coords[0]],
        "line": [round(v, 1) for p in line.coords for v in p],
        "half": WIDTH / 2,
        "corners": list(CORNERS),
        "strips": [[round(v, 1) for v in strip] for strip in strips()],
        "tubs": [[round(x, 1), round(z, 1), lamp] for x, z, lamp in tubs(line)],
        "trees": trees,
        "benches": benches,
    }
