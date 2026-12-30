"""midtown street and plaza details. blender horizontal axes point south, east."""

import itertools
import math
import random

from shapely import LineString, Point, Polygon, union_all
from shapely.geometry.polygon import orient


def width(road):
    # lane estimates include clearance at both curbs. divided avenues have separate lines.
    lanes = min(7, max(road["lanes"], 1 if road["one"] else 2))
    return round(3.22 * lanes + (2.3 if lanes <= 2 else 1.65), 2)


def facade(h, key, default):
    if h < 40 and key % 3:
        return "brick" if key % 2 else "sand"
    return default


def parking(roads, buildings, roadway, area, pose, bay, near_crossing):
    pockets, cars = [], []
    # recess pairs of vehicles into side streets without narrowing the travel lanes.
    candidates = sorted(roads, key=lambda row: row[3].distance(Point(0, 0)))
    for name, width, _, line in candidates:
        if not name.endswith("Street") or line.length < 65 or width > 12:
            continue
        for s in range(27, int(line.length) - 23, 41):
            pocket = bay(line, s - 10, s + 10, width / 2)
            if (
                not area.contains(pocket)
                or buildings.dwithin(pocket, 1.55)
                or near_crossing(pocket, 12)
                or any(q.dwithin(pocket, 30) for q in pockets)
            ):
                continue
            seats = [pose(line, s + d, width / 2 + 1.23) for d in (-3.25, 3.25)]
            if min(roadway.distance(Point(p)) for p, _ in seats) < 1.1:
                continue
            pockets.append(pocket)
            cars.extend(seats)
            break
        if len(cars) >= 36:
            break
    return pockets, cars


def coast(data, roadway):
    water = union_all([Polygon(p).buffer(0) for p in data["water"]])
    return water.difference(roadway.buffer(1.6))


def trees(city, plant, streets):
    # fill in park and streetscape gaps outside the theatre district.
    for _, width, _, line in city.roads if streets else ():
        for side in (-1, 1):
            for s in range(23, int(line.length) - 12, 31):
                p, _ = city.pose(line, s, side * (width / 2 + 1.6))
                if math.hypot(*p) > 280 and not city.near_crossing(Point(p), 13):
                    plant(p, 6.5)
    randomizer = random.Random(702)
    for park in city.parts(city.parks):
        x1, y1, x2, y2 = park.bounds
        for _ in range(int(park.area / 85)):
            p = randomizer.uniform(x1, x2), randomizer.uniform(y1, y2)
            if park.contains(Point(p)) and not city.paths.dwithin(Point(p), 0.6):
                plant(p, 6.5)


def ground(b, city):
    # the floor ends with the streets of the city. the land of the region goes on around it, with its rivers. all streets here
    # lie at one height, so a tunnel that comes from below the river goes on over a pier.
    river = city.extent.intersection(city.lake).difference(city.tunnels.intersection(city.area))
    b.surface("path", city.extent.difference(river), -0.055, 3.5)
    border = city.extent.boundary.buffer(0.1)
    for shape in city.parts(river):
        # these walls face the water.
        shape = orient(shape, -1)
        for ring in (shape.exterior, *shape.interiors):
            for start, end in itertools.pairwise(ring.coords):
                if not border.contains(LineString([start, end])):
                    b.wall("concrete", start, end, -0.88, 0, 3)
    b.surface("grass", city.parks.difference(city.asphalt), 0.012, 6)
    city.paths = union_all(
        [LineString(p).buffer(1.15) for p in city.data.get("paths", [])]
    )
    b.surface("path", city.paths.intersection(city.parks).simplify(0.14), 0.035, 3)
    plazas = [Polygon(p).buffer(0) for p in city.data.get("plazas", [])]
    for walk in city.data.get("pedestrian", []):
        if walk["name"] == "Broadway":
            plazas.append(LineString(walk["points"]).buffer(7, cap_style="flat"))
    plaza = union_all(plazas).intersection(city.area).difference(city.asphalt)
    b.surface("path", plaza, 0.16, 3.2)
    for patch in city.parts(plaza):
        if not 60 < patch.area < 30000 or not patch.dwithin(Point(0, 0), 310):
            continue
        perimeter = patch.exterior
        for s in range(5, int(perimeter.length), 8):
            p = perimeter.interpolate(s)
            if not city.clear(p.coords[0], 1) or city.near_crossing(p, 10):
                continue
            pos = b.point(p.coords[0], 0.14)
            if s % 24 == 5:
                b.tube("dark", pos, pos + b.up * 0.71, 0.48, 10, 0.63)
                b.tube("grass", pos + b.up * 0.71, pos + b.up * 0.96, 0.61, 10, 0.43)
                city.add_obstacle(pos, 0.56)
            else:
                city.prop("bollard", pos, 0)
