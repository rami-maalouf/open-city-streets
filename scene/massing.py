# /// script
# requires-python = "==3.13.*"
# dependencies = [
#   "fiona==1.10.1",
#   "numpy>=2,<3",
#   "pillow>=11,<13",
#   "pyproj>=3.7,<4",
#   "rasterio>=1.4,<2",
#   "scipy>=1.15,<2",
#   "shapely==2.2.0",
# ]
# ///
"""measure real roof levels and write scene/massing.json for the model builder.

usage: uv run scene/massing.py <3d massing multipatch .gdb> <cache folder>

every ordinary footprint in district.py becomes a partition: disjoint roof regions
that share exact edges, each with one height above grade. the outline never moves,
so streets, collisions and saved replays stay the same.

two public surveys measure each building. the city of toronto's 3d massing has
sharp drawn edges. the federal 2023 lidar surface is a direct measurement. where
they agree the drawn edges win. where lidar found a taller structure than the city
drew, the shape comes from lidar. where the city draws something taller than lidar
saw, it was built after the flight, so the city wins.

the same lidar also shows where the trees stand. scene/cover.webp keeps their
share of each square of five metres in green, and the railway's gravel in red, for
the ground between the mapped buildings. scene/pack/cover.mjs cuts it into cells.
add --cover to draw only that picture again.
"""

import itertools
import json
import math
import pickle
import sys
from collections import Counter, defaultdict
from pathlib import Path

import fiona
import numpy as np
import pyproj
import rasterio
import shapely
from affine import Affine
from area import BOUNDS
from district import ROOT, buildings, data, parts, special
from PIL import Image
from rasterio.features import rasterize, shapes
from rasterio.windows import from_bounds
from scipy import ndimage
from shapely import MultiPolygon, Polygon, STRtree

LAT, LON, NORTH, EAST, RADIUS = 43.6407061, -79.3915229, 111100, 80500, 6378137
# the city draws pitched roofs as triangle fans. below this height they are houses.
LOW = 22
LIDAR = "https://canelevation-dem.s3.ca-central-1.amazonaws.com/hrdem-lidar/TRCA-GTA_2023-1m-"
# read the surveys a little past the edge of the map.
WEST_, NORTH_ = BOUNDS[1] - 200, BOUNDS[0] - 270
EAST_, SOUTH_ = BOUNDS[3] + 300, BOUNDS[2] + 220


def ground(points):
    """web mercator to metres south and east of the drive's origin."""
    lon = np.degrees(points[:, 0] / RADIUS)
    lat = np.degrees(np.arctan(np.sinh(points[:, 1] / RADIUS)))
    return np.column_stack(((LAT - lat) * NORTH, (lon - LON) * EAST, points[:, 2]))


def loops(geometry):
    if geometry.type == "GeometryCollection":
        for item in geometry.geometries:
            yield from loops(item)
        return
    faces = geometry.coordinates or []
    for face in faces if geometry.type == "MultiPolygon" else [faces]:
        yield from (ring for ring in face or () if ring and len(ring) >= 3)


def plates(source):
    """every upward or downward facing city polygon as an outline and its height."""
    shapes_, heights, skipped = [], [], 0
    for layer in fiona.listlayers(source):
        if not layer.startswith("Multipatch"):
            continue
        with fiona.open(source, layer=layer) as rows:
            for row in rows:
                rings = list(loops(row.geometry))
                if not rings:
                    continue
                size = np.array([len(r) for r in rings])
                xyz = ground(np.array([p[:3] for r in rings for p in r], float))
                low, high = xyz.min(0), xyz.max(0)
                if (
                    high[0] < NORTH_
                    or low[0] > SOUTH_
                    or high[1] < WEST_
                    or low[1] > EAST_
                ):
                    continue
                tall = row.properties["bldheight"]
                if tall is None or not math.isfinite(tall):
                    # no rated height means no grade either. lidar covers these.
                    skipped += 1
                    continue
                # the models continue below the street. their rated height does not.
                xyz[:, 2] -= high[2] - tall
                start = np.r_[0, np.cumsum(size)[:-1]]
                owner = np.repeat(np.arange(len(size)), size)
                following = np.arange(len(xyz)) + 1
                following[np.cumsum(size) - 1] = start
                first = xyz[start][owner]
                normal = np.zeros((len(size), 3))
                np.add.at(
                    normal, owner, np.cross(xyz - first, xyz[following] - first) / 2
                )
                plan = abs(normal[:, 2])
                level = np.bincount(owner, xyz[:, 2]) / size
                roof = np.flatnonzero(
                    (plan > 0.17 * np.linalg.norm(normal, axis=1))
                    & (plan > 0.08)
                    & (level > 1.5)
                )
                for i in roof:
                    ring = xyz[start[i] : start[i] + size[i], :2]
                    if len(ring) == 3 and np.allclose(ring[0], ring[-1]):
                        continue
                    shapes_.append(shapely.polygons(ring))
                    heights.append(level[i])
        print(layer, len(shapes_), "plates", flush=True)
    print(skipped, "city solids without a rated height")
    return np.array(shapes_, dtype=object), np.array(heights)


class Lidar:
    """height of the first return above bare earth, in the drive's own metres."""

    def __init__(self, cache):
        path = cache / "lidar.npz"
        if not path.exists():
            self.fetch(path)
        with np.load(path) as saved:
            self.surface = saved["dsm"] - saved["dtm"]
            self.origin = ~Affine(*saved["transform"])
            self.project = pyproj.Transformer.from_crs(
                4326, str(saved["crs"]), always_xy=True
            ).transform

    @staticmethod
    def fetch(path):
        with (
            rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR"),
            rasterio.open(LIDAR + "dsm.tif") as top,
            rasterio.open(LIDAR + "dtm.tif") as earth,
        ):
            project = pyproj.Transformer.from_crs(4326, top.crs, always_xy=True)
            corners = [
                project.transform(LON + y / EAST, LAT - x / NORTH)
                for x in (NORTH_, (NORTH_ + SOUTH_) / 2, SOUTH_)
                for y in (WEST_, (WEST_ + EAST_) / 2, EAST_)
            ]
            xs, ys = zip(*corners)
            window = (
                from_bounds(
                    min(xs) - 50,
                    min(ys) - 50,
                    max(xs) + 50,
                    max(ys) + 50,
                    top.transform,
                )
                .round_offsets()
                .round_lengths()
            )
            np.savez_compressed(
                path,
                dsm=top.read(1, window=window, masked=True).filled(np.nan),
                dtm=earth.read(1, window=window, masked=True).filled(np.nan),
                transform=np.array(top.window_transform(window))[:6],
                crs=str(top.crs),
            )

    def at(self, x, y):
        col, row = self.origin * self.project(LON + y / EAST, LAT - x / NORTH)
        row, col = np.floor(row).astype(int), np.floor(col).astype(int)
        rows, cols = self.surface.shape
        known = (row >= 0) & (col >= 0) & (row < rows) & (col < cols)
        out = np.full(np.shape(x), np.nan)
        out[known] = self.surface[row[known], col[known]]
        return out


class Cells:
    """one metre samples of a footprint, aligned with its longest walls."""

    def __init__(self, shape, lidar):
        ring = np.array(shape.exterior.coords)
        step = np.diff(ring, axis=0)
        length, angle = np.hypot(*step.T), np.arctan2(step[:, 1], step[:, 0])
        self.angle = (
            math.atan2(
                (length * np.sin(4 * angle)).sum(), (length * np.cos(4 * angle)).sum()
            )
            / 4
        )
        c, s = math.cos(self.angle), math.sin(self.angle)
        self.turn = np.array([[c, -s], [s, c]])
        flat = ring @ self.turn
        self.low = np.floor(flat.min(0)) - 1
        count = (np.ceil(flat.max(0)) + 1 - self.low).astype(int)
        u, v = np.meshgrid(*(np.arange(n) + 0.5 for n in count), indexing="ij")
        at = (np.stack((u, v), -1) + self.low) @ self.turn.T
        self.x, self.y = at[..., 0], at[..., 1]
        self.inside = shapely.contains_xy(shape, self.x, self.y)
        # a wall's own cells mix the roof with the street, so sample inside them.
        inner = shape.buffer(-1.1)
        self.core = shapely.contains_xy(inner, self.x, self.y)
        if self.core.sum() < 8:
            self.core = self.inside
        self.height = lidar.at(self.x, self.y)
        self.known = self.core & np.isfinite(self.height)

    def outlines(self, labels):
        """trace a label image back into drive coordinates."""
        for geometry, label in shapes(labels.astype("int32"), connectivity=4):
            if label < 0:
                continue
            ring = [np.array(r)[:, ::-1] for r in geometry["coordinates"]]
            ring = [(r + self.low) @ self.turn.T for r in ring]
            yield Polygon(ring[0], ring[1:]), int(label)


def smallest(shape):
    # a stair head or cooling tower counts on a small block, not on a mall.
    return max(9, 0.012 * shape.area)


def solid(shape):
    # an overlay can leave a stray line or point where two outlines only touch.
    return MultiPolygon([p for p in parts(shape) if p.area > 0.001])


# every overlay snaps to centimetres. a survey outline can cross itself by less.
def without(shape, other):
    return solid(shapely.difference(shape, other, grid_size=0.01))


def opened(shape, width, within):
    """drop slivers narrower than twice the width, then stay inside the outline."""
    wide = shape.buffer(-width, join_style="mitre").buffer(
        width + 0.005, join_style="mitre"
    )
    wide = solid(shapely.make_valid(wide))
    return solid(shapely.intersection(wide, within, grid_size=0.01))


def drawn(shape, index, outlines, heights, cells):
    """walk down through the city's roof elevations and claim the uncovered area."""
    near = index.query(shape, predicate="intersects")
    if not len(near):
        return []
    near = near[np.argsort(-heights[near])]
    whole = shapely.make_valid(outlines[near])
    cut = np.array([solid(c) for c in shapely.intersection(whole, shape)], dtype=object)
    area = shapely.area(cut)
    keep = area > 0.05
    near, cut, area = near[keep], cut[keep], area[keep]
    if not len(near):
        return []
    level = heights[near]
    regions, covered, start = [], Polygon(), 0
    while start < len(level):
        reach = max(2, 0.03 * level[start])
        end = start + np.searchsorted(-level[start:], -(level[start] - reach), "right")
        roof = solid(shapely.union_all(cut[start:end], grid_size=0.01))
        fresh = without(opened(without(roof, covered), 0.8, shape), covered)
        high = np.average(level[start:end], weights=area[start:end])
        for part in shapely.get_parts(fresh):
            if part.area >= smallest(shape):
                regions.append((part, high))
                covered = solid(shapely.union(covered, part, grid_size=0.01))
        start = end
        if covered.area > 0.995 * shape.area:
            break
    # a wing outside the city's solid still stands if lidar saw it.
    for part in shapely.get_parts(opened(without(shape, covered), 0.8, shape)):
        if part.area < smallest(shape):
            continue
        seen = cells.height[
            cells.known & shapely.contains_xy(part.buffer(-0.6), cells.x, cells.y)
        ]
        if len(seen) > 5 and np.median(seen) > 2.5:
            regions.append((part, float(np.median(seen))))
    return regions


def split(values):
    """the threshold that best separates two roof levels, as in otsu's method."""
    values = np.sort(values)
    n = len(values)
    total = np.cumsum(values)
    count = np.arange(1, n)
    low, high = total[:-1] / count, (total[-1] - total[:-1]) / (n - count)
    gain = count * (n - count) * (high - low) ** 2
    i = int(np.argmax(gain))
    return (values[i] + values[i + 1]) / 2, low[i], high[i]


def nearest(labels):
    near = ndimage.distance_transform_edt(
        labels < 0, return_distances=False, return_indices=True
    )
    return labels[tuple(near)]


def squared(part, inside):
    """the wall-aligned rectangle behind a ragged one metre outline, if there is one."""
    if part.all() or not part.any():
        return None
    block = np.ones(part.shape, bool)
    for axis in (0, 1):
        run = part.sum(1 - axis)
        full = np.flatnonzero(run > 0.5 * np.percentile(run[run > 0], 90))
        keep = np.zeros(len(run), bool)
        keep[full[0] : full[-1] + 1] = True
        block &= keep[:, None] if axis == 0 else keep[None]
    block &= inside
    return block if (part & block).sum() > 0.82 * (part | block).sum() else None


def measured(shape, cells):
    """segment the lidar surface into level roofs along the building's own axes."""
    known = cells.known
    if known.sum() < 12:
        return []
    near = ndimage.distance_transform_edt(
        ~known, return_distances=False, return_indices=True
    )
    surface = ndimage.median_filter(cells.height[tuple(near)], 3)
    least = smallest(shape)
    square = np.ones((3, 3))
    labels = np.full(known.shape, -1)
    found = []

    def divide(mask, depth):
        values = surface[mask]
        if depth and len(values) > 2 * least:
            level, low, high = split(values)
            if high - low > max(3.6, 0.07 * high):
                sides = [
                    ndimage.binary_opening(mask & side, square)
                    for side in (surface > level, surface <= level)
                ]
                if all(side.sum() >= least for side in sides):
                    for side in sides:
                        divide(side, depth - 1)
                    return
        blobs, count = ndimage.label(mask)
        for i in range(1, count + 1):
            part = blobs == i
            if part.sum() < least:
                continue
            inner = ndimage.binary_erosion(part, square)
            labels[part] = len(found)
            found.append(float(np.median(surface[inner if inner.sum() > 4 else part])))

    divide(cells.inside, 4)
    if not found:
        return []
    # roofs are drawn low to high, so a tower is squared off over its own podium.
    for label in sorted(range(len(found)), key=found.__getitem__):
        part = labels == label
        block = squared(part, cells.inside)
        if block is None:
            continue
        labels[block] = label
        spill = part & ~block
        labels[spill] = nearest(np.where(part | block, -1, labels))[spill]
    return [
        (outline, found[label]) for outline, label in cells.outlines(nearest(labels))
    ]


def blade(i, groups, levels):
    """neighbours of a tall strip that is too thin to stand, or none if it is a tower.

    surveys disagree by a metre or two, so a tower can leak over a footprint's edge.
    """
    if not levels[i] or levels[i] < 30:
        return None
    body, edge = {i}, [i]
    beside = set()
    while edge:
        at = groups[edge.pop()]
        for j, other in groups.items():
            if j in body or not at.intersects(other):
                continue
            if at.intersection(other).length < 0.5:
                continue
            if levels[j] and levels[j] > 0.6 * levels[i]:
                body.add(j)
                edge.append(j)
            else:
                beside.add(j)
    whole = shapely.coverage_union_all([groups[j] for j in body])
    widest = max(
        2 * shapely.maximum_inscribed_circle(p, 0.5).length
        for p in shapely.get_parts(whole)
    )
    return beside if levels[i] > 10 * widest else None


def assemble(shape, regions, owned, guess, tolerance=1.05):
    """share exact edges between regions, absorb slivers and simplify the seams."""
    outline = shapely.set_precision(shape, 0.01)
    if outline.geom_type != "Polygon":
        outline = max(shapely.get_parts(outline), key=lambda p: p.area)
    lines = [outline.boundary]
    lines += [r.intersection(outline).boundary for r, _ in regions]
    lines += [o.intersection(outline).boundary for o in owned]
    faces = [
        face
        for face in shapely.get_parts(
            shapely.polygonize(
                [*shapely.get_parts(shapely.union_all(lines, grid_size=0.01))]
            )
        )
        if outline.contains(face.representative_point())
    ]
    levels, weights = [], []
    for face in faces:
        probe = face.representative_point()
        if any(o.contains(probe) for o in owned):
            levels.append(0.0)
        else:
            levels.append(
                next((high for r, high in regions if r.contains(probe)), None)
            )
        weights.append(face.area)
    # join by the longest shared wall until every region is a real roof.
    groups = dict(enumerate(faces))
    least = smallest(shape)
    while len(groups) > 1:
        flaw = None
        for i, face in groups.items():
            thin = face.area < least or face.buffer(-0.75).is_empty
            if (levels[i] is None or thin) and (
                flaw is None or face.area < groups[flaw].area
            ):
                flaw = i
        pair = None
        if flaw is not None:
            pair = (
                flaw,
                max(
                    (j for j in groups if j != flaw),
                    key=lambda j: (
                        groups[flaw].intersection(groups[j]).length,
                        levels[j] is not None,
                        groups[j].area,
                    ),
                ),
            )
        else:
            for i, j in itertools.combinations(groups, 2):
                a, b = levels[i], levels[j]
                if not a or not b or abs(a - b) > max(1.6, 0.03 * max(a, b)):
                    continue
                if groups[i].intersection(groups[j]).length > 0.5:
                    pair = (i, j) if groups[i].area < groups[j].area else (j, i)
                    break
        if pair is None:
            break
        i, j = pair
        if levels[j] is None:
            levels[j] = levels[i]
        elif flaw is None:
            levels[j] = (levels[i] * weights[i] + levels[j] * weights[j]) / (
                weights[i] + weights[j]
            )
            weights[j] += weights[i]
        groups[j] = shapely.coverage_union(groups[i], groups[j])
        del groups[i]
    for i in sorted(groups, key=lambda i: -(levels[i] or 0)):
        beside = blade(i, groups, levels)
        if beside is None:
            continue
        roofs = [j for j in beside if levels[j]]
        touching = max(
            roofs, key=lambda j: groups[i].intersection(groups[j]).length, default=None
        )
        levels[i] = guess if touching is None else levels[touching]
    result = [
        (part, levels[i])
        for i, group in groups.items()
        for part in shapely.get_parts(group)
        if part.area > 0.01
    ]
    if len(result) == 1:
        return tidy(result)
    for limit in (tolerance, 0):
        seams = shapely.coverage_simplify(
            [part for part, _ in result], limit, simplify_boundary=False
        )
        level = tidy([(part, high) for part, (_, high) in zip(seams, result)])
        if all(Polygon(rings[0], rings[1:]).is_valid for rings, _ in level):
            return level
    # a ring that touches itself is really two roofs meeting at one corner.
    return [
        ([r.coords[:-1] for r in (part.exterior, *part.interiors)], high)
        for rings, high in level
        for part in parts(shapely.make_valid(Polygon(rings[0], rings[1:])))
    ]


def tidy(regions):
    """remove survey nodes left on straight walls, in every region that shares them."""
    links = defaultdict(set)
    rings = [
        [
            [tuple(p) for p in np.round(r.coords, 2)[:-1]]
            for r in (part.exterior, *part.interiors)
        ]
        for part, _ in regions
    ]
    for ring in itertools.chain.from_iterable(rings):
        for a, b in itertools.pairwise([*ring, ring[0]]):
            links[a].add(b)
            links[b].add(a)
    dropped = set()
    for p, ends in links.items():
        if len(ends) != 2:
            continue
        a, b = ends
        run = math.dist(a, b)
        off = abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]))
        if run and off / run < 0.012 and not ends & dropped:
            dropped.add(p)
    return [
        (
            [
                kept
                for ring in part
                if len(kept := [p for p in ring if p not in dropped]) > 2
            ],
            high,
        )
        for part, (_, high) in zip(rings, regions)
    ]


def heights_on(cells, regions):
    out = np.zeros(cells.x.shape)
    for rings, high in regions:
        out[shapely.contains_xy(Polygon(rings[0], rings[1:]), cells.x, cells.y)] = high
    return out


def halves(shape, cells):
    """a tall front block and its lower rear wing, across the long side of a lot."""
    flat = np.array(shape.exterior.coords) @ cells.turn
    span = np.ptp(flat, axis=0)
    axis = int(span[1] > span[0])
    surface = np.where(cells.known, cells.height, np.nan)
    rows = np.flatnonzero(cells.known.sum(1 - axis) >= 2)
    if len(rows) < 9:
        return None
    line = np.nanmedian(np.take(surface, rows, axis), axis=1 - axis)
    whole = ((line - line.mean()) ** 2).sum()
    best = None
    for i in range(4, len(line) - 3):
        a, b = line[:i], line[i:]
        rest = ((a - a.mean()) ** 2).sum() + ((b - b.mean()) ** 2).sum()
        if abs(np.median(a) - np.median(b)) > 1.9 and (best is None or rest < best[0]):
            best = rest, rows[i] + cells.low[axis]
    if best is None or best[0] > 0.5 * whole:
        return None
    at = best[1]
    sides = []
    for near, far in ((-1e4, at), (at, 1e4)):
        low, high = np.array([-1e4, -1e4]), np.array([1e4, 1e4])
        low[axis], high[axis] = near, far
        corners = [low, (high[0], low[1]), high, (low[0], high[1])]
        part = shape.intersection(Polygon(np.array(corners) @ cells.turn.T))
        seen = cells.height[cells.known & shapely.contains_xy(part, cells.x, cells.y)]
        sides.append((part, float(np.median(seen))))
    return sides


def ridge(shape, cells):
    """the eaves, the peak and the ridge line of a pitched roof, if lidar shows one."""
    flat = np.array(shape.exterior.coords) @ cells.turn
    known = cells.known
    if shape.area > 450 or known.sum() < 15:
        return None
    seen = cells.height[known]
    at = np.column_stack((cells.x[known], cells.y[known])) @ cells.turn
    best = None
    for axis in (0, 1):
        low, high = flat[:, axis].min(), flat[:, axis].max()
        middle, half = (low + high) / 2, (high - low) / 2
        away = abs(at[:, axis] - middle) / half
        fall, peak = np.polyfit(away, seen, 1)
        fit = np.corrcoef(away, seen)[0, 1] ** 2
        # shallower than this is a flat roof with a parapet. steeper is a tree.
        if not (1.4 < -fall < 5.5 and 0.25 < -fall / half < 1.3):
            continue
        if fit > 0.42 and (best is None or fit > best[0]) and peak + fall > 2.6:
            ends = np.zeros((2, 2))
            ends[:, axis] = middle
            ends[:, 1 - axis] = flat[:, 1 - axis].min(), flat[:, 1 - axis].max()
            best = fit, peak + fall, peak, ends @ cells.turn.T
    if best is None:
        return None
    _, eaves, peak, ends = best
    return [round(eaves, 1), round(peak, 1), *np.round(ends, 2).tolist()]


def survey(shape, tagged, guess, index, outlines, heights, lidar, owned):
    """choose one measured partition, or none when both surveys are silent."""
    cells = Cells(shape, lidar)
    known = cells.known.copy()
    for other in owned:
        known &= ~shapely.contains_xy(other, cells.x, cells.y)
    seen = cells.height[known]
    city = drawn(shape, index, outlines, heights, cells)
    covered = shapely.area([r for r, _ in city]).sum() / shape.area if city else 0
    city = assemble(shape, city, owned, guess) if covered > 0.5 else []
    if len(seen) < 12 or known.sum() < 0.35 * cells.core.sum():
        return ("city", city) if city else ("none", [])
    typical, top = np.median(seen), np.percentile(seen, 98)
    drawn_top = max((high for _, high in city), default=0)
    if tagged and typical < 8 and tagged > 1.2 * max(drawn_top, top) + 6:
        # the site was empty for both surveys and has since been mapped as built.
        return "map", []
    if city:
        drawn_on = heights_on(cells, city)[known]
        slack = np.maximum(6, 0.15 * np.maximum(seen, drawn_on))
        newer = np.mean(drawn_on > seen + slack)
        older = np.mean((seen > drawn_on + slack) & (seen > 15))
        if newer > 0.12 and newer >= older:
            if drawn_top < LOW:
                middle = np.median(drawn_on[drawn_on > 0])
                city = assemble(shape, [(shape, float(middle))], owned, guess)
            return "newer", city
        if older < 0.1 and drawn_top > LOW:
            return "city", city
    if typical < 2.5 and top < 8:
        return "none", []
    if shape.area < 450 and top < LOW:
        # trees and dormers are not roof levels. use the middle of a small roof.
        level = halves(shape, cells) or [(shape, float(typical))]
        return "lidar", assemble(shape, level, owned, guess)
    return "lidar", assemble(shape, measured(shape, cells), owned, guess, 1.7)


def ground_cover(lidar, outlines, margin=180, cell=512, side=96):
    """trees and rail gravel in the squares of every cell, as the drive's x across and z down."""
    north, west, south, east = BOUNDS
    x = np.arange(north - margin + 0.5, south + margin)
    # z runs west, against the survey's metres east.
    y = np.arange(east + margin - 0.5, west - margin, -1)
    index = STRtree([s.buffer(2) for s in outlines])
    rows = []
    for top in range(0, len(y), 200):
        band = y[top - 1 if top else 0 : top + 201]
        height = lidar.at(*np.meshgrid(x, band))
        height[~np.isfinite(height)] = 0
        # leaves scatter the pulses. a roof or a deck nobody mapped is smooth.
        rough = ndimage.generic_gradient_magnitude(height, ndimage.sobel) / 8 > 0.45
        leaf = (height > 2.5) & (height < 32) & ndimage.median_filter(rough, 3)
        rows.append(leaf[1 if top else 0 :][:200])
    # close the smooth top of a round crown. then drop tram wires, cranes and the
    # lip of a wall, which are all thinner than any tree.
    leaf = ndimage.binary_closing(np.concatenate(rows), np.ones((3, 3)), 2)
    leaf = ndimage.binary_opening(leaf, np.ones((3, 3)))
    grid = np.array(np.nonzero(leaf))
    points = shapely.points(x[grid[1]], y[grid[0]])
    hidden = index.query(points, "within")[0]
    leaf[grid[0][hidden], grid[1][hidden]] = False
    # fill whole cells. past the edge of the survey its last metre goes on.
    first = math.floor((north - margin) / cell), math.floor((-east - margin) / cell)
    last = math.ceil((south + margin) / cell), math.ceil((margin - west) / cell)
    before = north - margin - first[0] * cell, -east - margin - first[1] * cell
    after = last[0] * cell - south - margin, last[1] * cell + west - margin
    leaf = np.pad(leaf, ((before[1], after[1]), (before[0], after[0])), "edge")
    wide, high = ((b - a) * side for a, b in zip(first, last))
    share = Image.fromarray(leaf.astype(np.uint8) * 255).resize((wide, high), Image.BOX)
    # sixteen steps are finer than the grain of the ground.
    trees = np.rint(np.asarray(share) / 17).astype(np.uint8) * 17
    # gravel fills the yard between neighbouring tracks and stops just past the last.
    tracks = shapely.MultiLineString([p for kind, p in data["rails"] if kind == "rail"])
    square = cell / side
    across = Affine(square, 0, first[0] * cell, 0, -square, -first[1] * cell)
    gravel = rasterize(
        parts(tracks.buffer(14, quad_segs=2).buffer(-8, quad_segs=2)),
        (high, wide),
        default_value=255,
        transform=across,
        all_touched=True,
        dtype="uint8",
    )
    # signal bridges and overpasses cross the tracks. no tree stands between them.
    trees[gravel > 0] = 0
    image = Image.fromarray(np.dstack([gravel, trees, np.zeros_like(trees)]))
    image.save(ROOT / "scene/cover.webp", lossless=True, method=6)
    print(f"trees over {leaf.mean():.0%} of {wide} x {high} squares")


def main():
    source, cache = Path(sys.argv[1]), Path(sys.argv[2])
    cache.mkdir(parents=True, exist_ok=True)
    saved = cache / "city-plates.pkl"
    if saved.exists():
        outlines, heights = pickle.loads(saved.read_bytes())
    else:
        outlines, heights = plates(source)
        saved.write_bytes(pickle.dumps((outlines, heights)))
    lidar = Lidar(cache)
    index = STRtree(outlines)
    tags = {b["id"]: b["height"] for b in data["buildings"]}
    everything = [s for s, _, _ in buildings] + special
    if "--cover" in sys.argv:
        return ground_cover(lidar, everything)
    others = STRtree(everything)
    result, tally, slopes = [], Counter(), 0
    for i, (shape, guess, key) in enumerate(buildings):
        # a tower mapped inside its podium belongs to the smaller outline.
        owned = [
            everything[j]
            for j in others.query(shape, predicate="intersects")
            if j != i
            and (everything[j].area, j) < (shape.area, i)
            and everything[j].intersection(shape).area > 3
        ]
        kind, regions = survey(
            shape, tags[key], guess, index, outlines, heights, lidar, owned
        )
        if not regions and owned:
            regions = assemble(shape, [(shape, guess)], owned, guess)
        tally[kind] += 1
        # shops are 4.3 metres tall. keep their wall behind them.
        least = 4.6 if guess >= 4.6 else 3
        gables = {}
        if kind == "lidar" and shape.area < 450:
            for j, (rings, high) in enumerate(regions):
                part = Polygon(rings[0], rings[1:])
                line = high and high < LOW and ridge(part, Cells(part, lidar))
                if line:
                    gables[j] = line
        slopes += len(gables)
        result.append(
            {
                "id": key,
                "from": kind,
                **({"ridges": gables} if gables else {}),
                # a level roof follows the mapped outline and only needs its height.
                "roofs": [
                    [round(max(high, least), 1) if high else 0]
                    + (rings if len(regions) > 1 else [])
                    for rings, high in regions
                ],
            }
        )
        if i % 1000 == 0:
            print(i, dict(tally), flush=True)
    rows = ",\n".join(json.dumps(r, separators=(",", ":")) for r in result)
    (ROOT / "scene/massing.json").write_text(f"[\n{rows}\n]\n")
    ground_cover(lidar, everything)
    levels = sum(len(r["roofs"]) for r in result)
    print(dict(tally), levels, "roofs", slopes, "of them pitched")


if __name__ == "__main__":
    main()
