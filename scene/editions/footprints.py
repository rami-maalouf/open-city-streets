"""the mapped outlines of houses, each as an upright box."""

import numpy as np
import osmium
import shapely


def footprints(extract, lat, lon, south, east, spread=3):
    """x, z, two sides, a height and an angle for every house of an openstreetmap extract, in metres from the origin.

    a house without a count of floors has two or more, one of as many heights as the spread."""
    outlines, floors = [], []
    source = osmium.FileProcessor(extract, osmium.osm.NODE | osmium.osm.WAY).with_locations("flex_mem")
    for way in source.with_filter(osmium.filter.KeyFilter("building")):
        if not way.is_way() or not way.is_closed() or len(way.nodes) < 4 or not way.nodes[0].location.valid():
            continue
        if way.tags["building"] in ("no", "construction", "ruins", "military") or "military" in way.tags:
            continue
        points = [(n.lat, n.lon) for n in way.nodes if n.location.valid()]
        if len(points) == len(way.nodes):
            outlines.append(np.array(points))
            levels = way.tags.get("building:levels", "")
            floors.append(int(levels) if levels.isdigit() else 0)
    points = np.concatenate(outlines)
    points = np.stack([(lat - points[:, 0]) * south, (lon - points[:, 1]) * east], 1)
    rings = shapely.linearrings(points, indices=np.repeat(np.arange(len(outlines)), [len(o) for o in outlines]))
    polygons = shapely.polygons(rings)
    area = shapely.area(polygons)
    fine = (area > 24) & (area < 40000)
    area, floors = area[fine], np.array(floors)[fine]
    with np.errstate(divide="ignore", invalid="ignore"):
        corners = shapely.get_coordinates(shapely.oriented_envelope(polygons[fine])).reshape(-1, 5, 2)
    centre = (corners[:, 0] + corners[:, 2]) / 2
    side = corners[:, 1] - corners[:, 0]
    sizes = np.linalg.norm(np.diff(corners[:, :3], axis=1), axis=2)
    # an uneven outline becomes a box of the same area.
    sizes *= np.minimum(1, np.sqrt(area / np.maximum(1, sizes.prod(1))))[:, None]
    guess = 2 + (np.abs(centre).sum(1).astype(int) % spread) + (area > 240)
    height = np.where((floors > 0) & (floors < 80), floors, guess) * 3.2
    houses = np.column_stack([centre, sizes, height, np.arctan2(side[:, 1], side[:, 0])])
    return houses[(sizes.min(1) > 3.5) & (sizes.max(1) < 127)]
