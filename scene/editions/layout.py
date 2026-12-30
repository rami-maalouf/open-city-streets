"""street dimensions, vegetation and waterfront for independent city builds."""

import random
from collections import Counter

from shapely import LineString, Point, Polygon, union_all

from .street import parking

__all__ = [
    "coast",
    "facade",
    "ground",
    "main_streets",
    "parking",
    "trees",
    "water_faces",
    "width",
]


def width(road):
    return road["width"]


def facade(h, key, default):
    if h < 37:
        return "sand" if key % 4 else default
    return default


def coast(data, roadway):
    water = union_all([Polygon(p).buffer(0) for p in data["water"]])
    return water.difference(roadway.buffer(1.6))


def main_streets(roads):
    """the streets whose crossings have traffic lights."""
    lengths = Counter()
    for name, width, _, way in roads:
        if name and width >= 7:
            lengths[name] += way.length * width
    return [name for name, _ in lengths.most_common(72)]


def trees(city, plant, streets):
    rng = random.Random(33)
    for park in city.parts(city.parks):
        x1, y1, x2, y2 = park.bounds
        for _ in range(int(park.area / 145)):
            p = rng.uniform(x1, x2), rng.uniform(y1, y2)
            if park.contains(Point(p)) and not city.paths.dwithin(Point(p), 0.6):
                plant(p, 6.5)
    for _, width, _, line in city.roads if streets else ():
        if width < 7:
            continue
        for s in range(19, int(line.length) - 10, 33):
            p, _ = city.pose(line, s, rng.choice([-1, 1]) * (width / 2 + 1.7))
            if not city.near_crossing(Point(p), 12):
                plant(p, 6.5)


def ground(b, city):
    # the floor ends with the streets of the city. the land of the region goes on around it, with its rivers.
    b.surface("path", city.extent.difference(city.lake), -0.055, 3.5)
    b.surface("lake", city.lake, -0.85)
    b.edges("concrete", city.lake, -0.88, 0)
    b.surface("grass", city.parks.difference(city.asphalt), 0.012, 6)
    city.paths = union_all([LineString(p).buffer(1.15) for p in city.data["paths"]])
    b.surface("path", city.paths.intersection(city.parks).simplify(0.14), 0.035, 3)
    plazas = union_all([Polygon(p).buffer(0) for p in city.data["plazas"]])
    b.surface(
        "path", plazas.intersection(city.area).difference(city.asphalt), 0.16, 3.2
    )


def water_faces(water):
    # the sim consumes simple rings. split at islands and bridges before export.
    from shapely import box, get_parts

    for face in get_parts(water):
        if not isinstance(face, Polygon) or face.is_empty:
            continue
        if not face.interiors:
            yield face
            continue
        x1, y1, x2, y2 = face.bounds
        x = Polygon(face.interiors[0]).representative_point().x
        for half in (box(x1, y1, x, y2), box(x, y1, x2, y2)):
            yield from water_faces(face.intersection(half))
