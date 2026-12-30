# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy==2.6.0", "rasterio==1.5.2", "scipy==1.18.1", "pillow==13.0.0", "shapely==2.2.0"]
# ///
"""the relief, land cover and waterfront of the greater toronto map."""

import gzip
import json
import sys
from math import floor
from pathlib import Path
from urllib.request import urlretrieve

import numpy as np
import shapely
from coordinates import BOUNDS, EAST, LAT, LON, SITES, SOUTH, STEP
from PIL import Image, ImageDraw
from rasterio.merge import merge
from scipy.ndimage import gaussian_filter, grey_opening, map_coordinates
from shapely import LineString, Polygon, box, get_parts
from shapely.ops import linemerge

OUT = Path(__file__).resolve().parents[2] / "deck/gta"
N, E, S, W = BOUNDS
PIXEL = STEP / 3


def tile(folder, lat, lon):
    name = f"Copernicus_DSM_COG_10_N{lat}_00_W{lon:03}_00_DEM"
    path = folder / f"{name}.tif"
    if not path.exists():
        urlretrieve(f"https://copernicus-dem-30m.s3.amazonaws.com/{name}/{name}.tif", path)
    return path


def terrain(cache, core):
    folder = cache / "dem"
    folder.mkdir(exist_ok=True)
    sources = [tile(folder, y, x) for y in (43, 44) for x in (79, 80, 81)]
    raster, transform = merge(sources, indexes=[1])
    x = np.arange(N, S + 1, STEP)[:, None]
    z = np.arange(W, E - 1, -STEP)
    rows = ((LAT - x / SOUTH) - transform.f) / transform.e - 0.5
    cols = ((LON - z / EAST) - transform.c) / transform.a - 0.5
    bare = grey_opening(raster[0], size=(7, 9))
    # the lake and downtown share the game's zero height. smooth the grade
    # over a few blocks to take individual roofs and bridge decks out of it.
    levels = map_coordinates(bare, np.broadcast_arrays(rows, cols), order=1, mode="nearest")
    ground = gaussian_filter(np.maximum(0, levels - 75), 1.05)

    def blend(bounds, target, margin):
        n, e, s, w = bounds
        away = np.maximum(np.maximum(n - x, x - s), np.maximum(e - z, z - w))
        t = np.clip((away - 2 * STEP) / margin, 0, 1)
        ground[:] = target + (ground - target) * t * t * (3 - 2 * t)

    blend(core, 0, 4700)
    for bounds in SITES.values():
        n, e, s, w = bounds
        centre = ground[((n + s) // 2 - N) // STEP, (W - (w + e) // 2) // STEP]
        blend(bounds, centre, 1100)
    # constrain the steepest motorway grades on the escarpment.
    for _ in range(4):
        for axis in (0, 1):
            diff = np.diff(ground, axis=axis)
            excess = (diff - np.clip(diff, -12, 12)) / 2
            a, b = (
                (slice(None, -1), slice(1, None))
                if axis == 0
                else ((slice(None), slice(None, -1)), (slice(None), slice(1, None)))
            )
            ground[a] += excess
            ground[b] -= excess
    print("elevation above the lake", ground.shape, ground.min(), ground.max(), flush=True)
    assert 300 < ground.max() < 600
    return ground


def shoreline(cache):
    waters = {}
    for row in (cache / "shore.jsonl").open():
        _, members, points = json.loads(row)
        for i, role in members:
            waters.setdefault(i, {"outer": [], "inner": []})[role or "outer"].append(points)
    polygons = []
    for rings in waters.values():
        islands = [Polygon(p) for p in get_parts(linemerge(rings["inner"])) if p.is_ring]
        for shore in get_parts(linemerge(rings["outer"])):
            if shore.is_ring:
                surface = Polygon(shore).buffer(0)
                polygons.append(surface.difference(shapely.union_all(islands)))
    lake = shapely.union_all(polygons).intersection(box(*BOUNDS)).simplify(1.2)
    assert lake.contains(shapely.Point(16000, 0))
    # retain the uncut shoreline for the map. collision cells below leave
    # gaps under bridges and exclude the open water away from the shore.
    coast = [
        [round(v) for point in ring.coords for v in point]
        for part in get_parts(lake)
        for ring in [part.exterior, *part.interiors]
    ]
    (cache / "coast.json").write_text(json.dumps(coast, separators=(",", ":")))
    return lake


def waterfront(cache, roads):
    lake = shoreline(cache)
    # a chip of shoreline for each partly wet physics cell. allow the mapped
    # bridges through and keep the space below their rails free for the car.
    outlines = [LineString(zip(p[::2], p[1::2])) for *_, p in roads]
    tree = shapely.STRtree(outlines)
    walls = {}
    for i, j in coast_cells(lake):
        region = box(i * 512 - 6, j * 512 - 6, (i + 1) * 512 + 6, (j + 1) * 512 + 6)
        edge = lake.intersection(region)
        for k in tree.query(region):
            width = roads[k][1] / 2 + 3
            if edge.dwithin(outlines[k], width):
                edge = edge.difference(outlines[k].buffer(width, quad_segs=3))
        polygons = []
        for part in get_parts(shapely.set_precision(edge.simplify(0.5), 0.1)):
            if part.area <= 2:
                continue
            # do not fill in islands or a bridge approach enclosed by water.
            faces = get_parts(shapely.constrained_delaunay_triangles(part)) if part.interiors else [part]
            polygons.extend([v for pt in face.exterior.coords[:-1] for v in pt] for face in faces)
        if polygons:
            walls[f"{i},{j}"] = polygons
    (cache / "water.json").write_text(json.dumps(walls, separators=(",", ":")))
    print(len(walls), "coastal cells", flush=True)
    return lake


def coast_cells(lake):
    cells = set()
    for part in get_parts(lake.boundary.segmentize(200)):
        for x, z in part.coords:
            a, b = floor(x / 512), floor(z / 512)
            for i in range(a - 1, a + 2):
                for j in range(b - 1, b + 2):
                    cells.add((i, j))
    shore = lake.boundary
    shapely.prepare(shore)
    for i, j in sorted(cells):
        if shore.intersects(box(i * 512 - 6, j * 512 - 6, (i + 1) * 512 + 6, (j + 1) * 512 + 6)):
            yield i, j


def chart(cache, lake, ground):
    size = (round((W - E) / PIXEL), round((S - N) / PIXEL))
    land = Image.new("RGB", size, "#989961")
    pen = ImageDraw.Draw(land)
    # percent of the planting sites under tree cover. keep this independent
    # of the terrain colours and of the quality of the compressed image.
    trees = Image.new("L", size, 7)
    leaf = ImageDraw.Draw(trees)

    def uv(points):
        return [((W - z) / PIXEL, (x - N) / PIXEL) for x, z in points]

    # broad land uses first, parks and rivers over them.
    layers = [[] for _ in range(5)]
    for row in (cache / "land.jsonl").open():
        i, tags, p = json.loads(row)
        kind = tags.get("natural") or tags.get("landuse") or tags.get("leisure")
        if tags.get("waterway") in ("river", "canal"):
            layers[4].append((uv(p), "#346673", 0))
        if p[0] != p[-1]:
            continue
        if kind in ("farmland", "farmyard", "orchard", "meadow", "vineyard"):
            layers[0].append((uv(p), ["#a09e63", "#889450", "#a39968", "#999157"][i % 4], 2))
        elif kind in ("industrial", "commercial", "retail", "railway"):
            layers[1].append((uv(p), "#928d83", 5))
        elif kind == "residential":
            layers[1].append((uv(p), "#898e74", 21))
        elif kind in ("recreation_ground", "park", "grass", "golf_course", "pitch", "garden"):
            layers[2].append((uv(p), "#7d924f", 26))
        elif kind in ("forest", "wood", "wetland", "scrub"):
            layers[2].append((uv(p), ["#546d42", "#4e6741", "#637b49"][i % 3], 74))
        elif kind in ("water", "reservoir"):
            layers[3].append((uv(p), "#326578", 0))
    for priority, features in enumerate(layers):
        paint = pen.line if priority == 4 else pen.polygon
        plant = leaf.line if priority == 4 else leaf.polygon
        for outline, tint, cover in features:
            paint(outline, tint)
            plant(outline, cover)
    for part in get_parts(lake):
        pen.polygon(uv(part.exterior.coords), "#23576b")
        leaf.polygon(uv(part.exterior.coords), 0)
        for ring in part.interiors:
            pen.polygon(uv(ring.coords), "#668150")
            leaf.polygon(uv(ring.coords), 38)
    rows, cols = ground.shape
    cover = trees.resize((cols - 1, rows - 1), Image.Resampling.BOX)
    heights = np.rint(ground * 10).astype("<i2")
    survey = heights.tobytes() + cover.tobytes()
    (OUT / "terrain.bin").write_bytes(gzip.compress(survey, compresslevel=9, mtime=0))
    # illuminate the relief from the north-west on the atlas. the ground
    # renderer adds finer detail in world metres around the car.
    dx, dz = np.gradient(ground)
    shade = np.clip(1 + (dx + dz) * 0.013, 0.76, 1.2)
    field = np.asarray(Image.fromarray(shade.astype(np.float32)).resize(size, Image.Resampling.BILINEAR))
    rgb = np.uint8(np.clip(np.array(land) * field[:, :, None], 0, 255))
    Image.fromarray(rgb).save(OUT / "land.webp", quality=88, method=6)
    Image.fromarray(rgb).resize((2232, 1872), Image.Resampling.LANCZOS).save(
        OUT / "chart.webp", quality=89, method=6
    )


if __name__ == "__main__":
    cache = Path(sys.argv[1])
    if "--coast-only" in sys.argv:
        shoreline(cache)
        sys.exit()
    network = json.loads((cache / "network.json").read_text())
    OUT.mkdir(parents=True, exist_ok=True)
    grid = terrain(cache, network["core"])
    lake = waterfront(cache, network["roads"])
    chart(cache, lake, grid)
