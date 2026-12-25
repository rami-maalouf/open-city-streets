# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy==2.5.5", "scipy==1.18.1", "rasterio>=1.4", "pillow>=12", "osmium==4.2.0", "shapely==2.2.0"]
# ///
"""cut the land around a city into tiles for the game: its colour, its cover, its relief and its houses.

run it after a build of the city, because the drawn relief follows the levelled heights
that the cars and the planes touch:
  uv run scene/editions/land.py beirut <cache> <build>/deck <openstreetmap extract> [--near x z km]
world/land-worker.js opens the files.
"""

import argparse
import gzip
import io
import json
import math
import shutil
import struct
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from dataclasses import KW_ONLY, dataclass, field
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import urlretrieve

import numpy as np
import rasterio
from footprints import footprints
from PIL import Image, ImageDraw
from rasterio.enums import Resampling
from rasterio.windows import Window
from scipy import ndimage
from scipy.spatial import KDTree

SCENE = Path(__file__).resolve().parents[1]
# a tile is a square picture with a rim that its neighbours share, so that the graphics
# card can blend across the edge. the relief has a sample at every second pixel.
SIDE, RIM = 256, 4
RELIEF, SPARE = 128, 4
# four by four tiles travel in one file. the coarse levels travel together.
PACK, FAR = 4, 4
# how many of the finest tiles from a road each level still covers.
REACH = [0, 2, 8, 20]
# the brightest ground reflects two thirds of the light.
GAIN = 1.5
# how many samples away a hill can still hide the sky, and how many pixels away a shore still counts.
HORIZON, MARGIN = 64, 48
# from above a bridge hides the water below it. the satellite sees it up to so many metres beside its edge, and an island below
# it is wider than twice the second number.
SPILL, STRAIT = 30, 55


@dataclass
class City:
    # the local origin, the metres in a degree and the height above the sea that counts as nought.
    lat: float
    lon: float
    south: float
    east: float
    # physics cells along the finest tile, and where the physics lie among 128 by 128 tiles.
    cells: int
    at: tuple[int, int]
    # the heights before the city and its runways were levelled.
    raw: str
    # the degrees that are read in full, and the box of degrees that only the far views need.
    near: list[tuple[int, int]]
    wide: tuple[int, int, int, int]
    zero: float = 0
    # where the land is ready for roads that the game does not have yet.
    ahead: list[tuple[float, float]] = field(default_factory=list)
    # the vegetation index at which a pixel begins to hold crowns, and how far it is to a full one.
    crowns: tuple[float, float] = (0.17, 0.4)
    # the colour is the median of a year. this share of the green season goes back into the plants.
    season: float = 0
    # the vegetation index from which a plant is still green when the grass around it is dry.
    alive: float = 0.24
    # how many heights the houses have whose floors nobody counted.
    spread: int = 3
    # how much of its blue the shade on a mountain loses.
    shade: float = 0
    _: KW_ONLY
    # the tone of the ground and of the sea, where the median of a year is paler than a good day.
    ground: tuple[float, float, float] = (1, 1, 1)
    sea: tuple[float, float, float] = (1, 1, 1)
    # places that somebody keeps free of trees, for the view, and how far around them in metres.
    views: list[tuple[float, float, float]] = field(default_factory=list)


CITIES = {
    "beirut": City(
        33.8938, 35.5018, 111100, 92350, 16, (0, 0), "lebanon/lebanon-height.bin",
        [(32, 35), (33, 35), (33, 36), (34, 35), (34, 36)], (32, 34, 35, 37), season=0.7,
    ),
    # the rockies stand in the west, so most of the land lies there.
    "calgary": City(
        51.047, -114.064, 111200, 70000, 64, (56, 96), "calgary/region/world.bin",
        [(50, -114), (50, -115), (50, -116), (51, -114), (51, -115), (51, -116)], (49, -119, 52, -114), 1040,
        [(51.08, -114.4), (51.12, -114.6), (51.13, -114.8), (51.09, -115.0), (51.06, -115.2), (51.09, -115.36), (51.166, -115.74), (51.19, -115.8), (51.235, -115.86)],
        (0.5, 0.3), 1, 0.42, 2, 1, views=[(51.16726, -115.56024, 60), (51.16667, -115.56075, 60)],
    ),
    "dubai": City(
        25.1972, 55.2744, 110780, 100800, 32, (56, 56), "dubai/region/world.bin",
        [(24, 55), (25, 55)], (23, 53, 27, 57), crowns=(0.14, 0.35),
        ground=(1.06, 0.95, 0.76), sea=(0.72, 1.55, 1.75),
    ),
    "sf": City(
        37.794, -122.397, 111000, 88080, 64, (56, 56), "sf/region/world.bin",
        [(37, -122), (37, -123), (38, -122), (38, -123)], (36, -125, 39, -121), crowns=(0.42, 0.4),
    ),
    "nyc": City(
        40.7579, -73.9855, 111100, 84440, 32, (56, 56), "nyc/region/world.bin",
        [(40, -74), (40, -75)], (38, -77, 42, -72), crowns=(0.45, 0.35), season=0.4,
    ),
}


class Mosaic:
    """rasters that lie side by side on one grid of degrees, read as one. a later file covers an earlier one."""

    def __init__(self, files):
        self.files = []
        for file in files:
            with rasterio.open(file) as src:
                self.files.append((file, src.bounds, src.count))

    def read(self, north, south, west, east, rows, cols, how):
        """resample a box of degrees. what no file covers stays nought."""
        out = np.zeros((self.files[0][2], rows, cols), np.float32)
        lat, lon = (north - south) / rows, (east - west) / cols
        for file, box, count in self.files:
            # the part of the output whose pixel centres lie in this file.
            a = max(0, math.ceil((north - box.top) / lat - 0.5))
            b = min(rows, math.ceil((north - box.bottom) / lat - 0.5))
            c = max(0, math.ceil((box.left - west) / lon - 0.5))
            d = min(cols, math.ceil((box.right - west) / lon - 0.5))
            if a >= b or c >= d:
                continue
            with rasterio.open(file) as src:
                fine_y, fine_x = -1 / src.transform.e, 1 / src.transform.a
                window = Window(
                    (west + c * lon - box.left) * fine_x,
                    (box.top - north + a * lat) * fine_y,
                    (d - c) * lon * fine_x,
                    (b - a) * lat * fine_y,
                )
                # a rim pixel may reach half a pixel over the edge of the file.
                window = window.intersection(Window(0, 0, src.width, src.height))
                out[:, a:b, c:d] = src.read(window=window, out_shape=(count, b - a, d - c), resampling=how)
        return out


def degree(lat, lon):
    return f"{'N' if lat >= 0 else 'S'}{abs(lat):02}{'E' if lon >= 0 else 'W'}{abs(lon):03}"


def fetch(cache, name, url):
    """a remote raster in full. the open sea has no file."""
    path = cache / name / (name + ".tif")
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        part = path.with_suffix(".part")
        try:
            urlretrieve(url, part)
        except HTTPError as error:
            if error.code == 404:
                return None
            raise
        part.replace(path)
    return path


def overview(cache, name, url, side):
    """a small copy of a remote raster."""
    path = cache / "wide" / (name + ".tif")
    if path.exists():
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    options = dict(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MAX_RETRY="3")
    try:
        with rasterio.Env(**options), rasterio.open("/vsicurl/" + url) as src:
            data = src.read(out_shape=(src.count, side, side), resampling=Resampling.average)
            transform = src.transform * rasterio.Affine.scale(src.width / side, src.height / side)
            crs = src.crs
    except rasterio.errors.RasterioIOError as error:
        if "404" in str(error) or "403" in str(error):
            return None
        raise
    part = path.with_suffix(".part")
    shape = dict(count=len(data), width=side, height=side, dtype=data.dtype, crs=crs, transform=transform)
    with rasterio.open(part, "w", driver="GTiff", compress="deflate", **shape) as out:
        out.write(data)
    part.replace(path)
    return path


def sources(cache, tiles, side=None):
    """the ten metre colour and cover of esa worldcover, and the thirty metre heights of copernicus."""
    jobs = []
    for lat, lon in tiles:
        s2 = f"ESA_WorldCover_10m_2021_v200_{degree(lat, lon)}_S2RGBNIR"
        jobs.append(("colour", s2, f"https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com/rgbnir/2021/{s2[29:32]}/{s2}.tif"))
        cover = f"ESA_WorldCover_10m_2021_v200_{degree(lat // 3 * 3, lon // 3 * 3)}_Map"
        jobs.append(("cover", cover, f"https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/{cover}.tif"))
        cell = degree(lat, lon)
        dem = f"Copernicus_DSM_COG_10_{cell[:3]}_00_{cell[3:]}_00_DEM"
        jobs.append(("heights", dem, f"https://copernicus-dem-30m.s3.amazonaws.com/{dem}/{dem}.tif"))
    jobs = sorted(set(jobs))
    # the classes of the cover cannot be averaged, so they are always read in full.
    get = lambda job: overview(cache, *job[1:], side) if side and job[0] != "cover" else fetch(cache, *job[1:])
    with ThreadPoolExecutor(4) as pool:
        paths = list(pool.map(get, jobs))
    return {kind: [p for (k, *_), p in zip(jobs, paths) if k == kind and p] for kind in ("colour", "cover", "heights")}


class Land:
    """everything a worker needs to cut one pack."""

    def __init__(self, name, cache, deck, extract):
        self.city = city = CITIES[name]
        profile = json.loads((deck / "region-profile.json").read_text())
        survey = json.loads(gzip.open(SCENE / name / "region/world.json.gz").read())
        # the ground that the wheels touch: the grid of the city, on which the tiles lie, and the
        # one of a valley west of it, in decimetres.
        grids = [(profile["grid"], deck / "world.bin", 1)]
        if "valley" in survey:
            grids.append((survey["valley"], SCENE / name / "region/valley.bin", 0.1))
        self.felt = []
        for grid, file, metre in grids:
            (north, east, south, west), (rows, cols) = grid["bounds"], grid["cells"]
            heights = np.fromfile(file, "<i2").reshape(rows + 1, cols + 1) * np.float32(metre)
            self.felt.append((heights, north, west, (south - north) / rows, (west - east) / cols))
        levelled, self.north, self.west, self.step, self.column = self.felt[0]
        raw = np.fromfile(SCENE / city.raw, "<i2").reshape(levelled.shape).astype(np.float32)
        # how far the staging has lowered the ground: nought under the streets, one in the hills.
        known = np.abs(raw) >= 8
        scale = np.where(np.abs(raw - levelled) <= 1, 1, levelled / np.where(known, raw, 1))
        weight = ndimage.gaussian_filter(known.astype(np.float32), 3)
        filled = ndimage.gaussian_filter(np.where(known, scale, 0), 3) / np.maximum(weight, 1e-4)
        self.scale = np.clip(np.where(known, scale, np.where(weight > 1e-3, filled, 1)), 0, 1)
        a, b, c, d = city.wide
        everything = [(lat, lon) for lat in range(a, c + 1) for lon in range(b, d + 1)]
        near, wide = sources(cache, city.near), sources(cache, everything, 1500)
        self.wide = {kind: Mosaic(files) for kind, files in wide.items()}
        self.near = {kind: Mosaic(wide[kind] + files) for kind, files in near.items()}
        # a cut takes minutes, so the old tiles stay in place until the new ones are complete.
        self.place = SCENE / name / "land"
        self.out = SCENE / name / "land.part"
        self.houses = np.empty((0, 6))
        if extract:
            # the survey of the game has some of them already.
            houses = footprints(extract, city.lat, city.lon, city.south, city.east, city.spread)
            known = KDTree([b[:2] for b in survey["buildings"]])
            self.houses = houses[known.query(houses[:, :2])[0] > 4]
        self.bridges = [(np.reshape(line, (-1, 2)), width) for _, width, layer, _, line, *_ in survey["roads"] if layer > 0]
        # how far each of the finest tiles lies from a road, counted in tiles.
        points = np.concatenate([np.reshape(road[4], (-1, 2)) for road in survey["roads"]])
        ahead = [((city.lat - lat) * city.south, (city.lon - lon) * city.east) for lat, lon in city.ahead]
        for (x, z), (u, v) in zip(ahead, ahead[1:]):
            points = np.concatenate([points, np.linspace((x, z), (u, v), 40)])
        reached = np.zeros((128, 128), bool)
        row, col = self.tile(points[:, 0], points[:, 1])
        reached[row.astype(int), col.astype(int)] = True
        self.away = ndimage.distance_transform_cdt(~reached, "chessboard")

    def tile(self, x, z):
        """the finest tile of a place, with the part of the tile as a fraction."""
        c = self.city
        return (x - self.north) / self.step / c.cells + c.at[0], (self.west - z) / self.column / c.cells + c.at[1]

    def wanted(self, level, i, j):
        size = 2**level
        block = self.away[i * size : (i + 1) * size, j * size : (j + 1) * size]
        return level >= FAR or block.min() <= REACH[level]

    def source(self, level):
        return self.near if level < 3 else self.wide

    def corner(self, level, i, j):
        """metres south and west of the origin at the north-west corner of a tile."""
        across = self.city.cells * 2**level
        return (
            self.north + (i * across - self.city.at[0] * self.city.cells) * self.step,
            self.west - (j * across - self.city.at[1] * self.city.cells) * self.column,
        )

    def degrees(self, x0, x1, z0, z1):
        c = self.city
        return c.lat - x0 / c.south, c.lat - x1 / c.south, c.lon - z0 / c.east, c.lon - z1 / c.east

    def cover(self, level, i, j, count, spare):
        """the kinds of ground of a square of tiles, four to a pixel."""
        side = count * SIDE + 2 * spare
        x0, z0 = self.corner(level, i, j)
        x1, z1 = self.corner(level, i + count, j + count)
        dx, dz = (x1 - x0) / (count * SIDE), (z1 - z0) / (count * SIDE)
        box = self.degrees(x0 - spare * dx, x1 + spare * dx, z0 - spare * dz, z1 + spare * dz)
        return box, side, self.source(level)["cover"].read(*box, 2 * side, 2 * side, Resampling.nearest)[0]

    def beneath(self, water, x0, z0, dx, dz):
        """the water that a bridge hides: a gap in it that a bridge covers. a pixel is dx metres long and dz wide."""
        rows, cols = water.shape
        mask = Image.new("1", (cols, rows))
        pen = ImageDraw.Draw(mask)
        for line, width in self.bridges:
            row, col = (line[:, 0] - x0) / dx, (line[:, 1] - z0) / dz
            if row.max() < 0 or row.min() > rows or col.max() < 0 or col.min() > cols:
                continue
            pen.line(list(zip(col.tolist(), row.tolist())), fill=1, width=max(1, round((width + 2 * SPILL) / dx)))
        far = max(1, round(STRAIT / dx))
        a, b = np.mgrid[-far : far + 1, -far : far + 1]
        return np.array(mask) & ndimage.binary_closing(water, a * a + b * b <= far * far) & ~water

    def pictures(self, level, i, j, count):
        """colour and cover of a square of tiles, with the rim around it."""
        spare = RIM + MARGIN
        box, side, kinds = self.cover(level, i, j, count, spare)
        colour = self.source(level)["colour"].read(*box, side, side, Resampling.bilinear if level < 1 else Resampling.average)
        share = lambda mask: mask.reshape(side, 2, side, 2).mean((1, 3))
        clear = share((kinds == 80) | (kinds == 0)) > 0.5
        (x0, z0), (x1, z1) = self.corner(level, i, j), self.corner(level, i + count, j + count)
        dx, dz = (x1 - x0) / (count * SIDE), (z1 - z0) / (count * SIDE)
        water = clear | self.beneath(clear, x0 - spare * dx, z0 - spare * dz, dx, dz)
        # the distance to the shore in pixels, positive on land. it stays sharp when it is enlarged.
        shore = ndimage.distance_transform_edt(~water) - ndimage.distance_transform_edt(water)
        built, planes = share(kinds == 50) * ~water, np.zeros((5, side, side), np.float32)
        planes[1], planes[3] = np.clip(128 + 8 * shore, 0, 255), built * 255
        # waves run where the water is wide. a harbour and a river lie still.
        pixel = self.city.cells * 2**level * self.step / SIDE
        planes[4] = np.clip((ndimage.maximum_filter(-shore * pixel, 2 * math.ceil(500 / pixel) + 1) - 120) / 280, 0, 1) * 255
        red, near = colour[0], colour[3]
        plants = (near - red) / (near + red + 1)
        if level == 0:
            # evergreen crowns keep their near infrared all year, dry grass does not. so the
            # yearly picture tells how much of a pixel is crowns, also in gardens and on scree.
            crowns = np.clip((plants - self.city.crowns[0]) / self.city.crowns[1], 0, 1)
            fields = share(kinds == 40)
            woods = share(np.isin(kinds, (10, 95)))
            crowns = np.maximum(crowns * (0.8 - 0.72 * fields), woods * (0.5 + 0.5 * crowns)) * ~water
            row, col = np.mgrid[:side, :side] + 0.5 - spare
            south, west = x0 + row * dx, z0 + col * dz
            for lat, lon, reach in self.city.views:
                crowns[np.hypot(south - (self.city.lat - lat) * self.city.south, west - (self.city.lon - lon) * self.city.east) < reach] = 0
            planes[0], planes[2] = crowns * 255, fields * 255
        # the lens of the satellite spreads each pixel over its neighbours. take a part of that back.
        light = np.moveaxis(colour[:3], 0, 2) / 10000 * GAIN * np.where(water[..., None], self.city.sea, self.city.ground)
        if self.city.season:
            # dry grass turns golden, and what still has leaves turns green.
            grown, alive = np.clip((plants - 0.1) / 0.1, 0, 1), np.clip((plants - self.city.alive) / 0.26, 0, 1)
            tint = np.multiply.outer(1 - alive, (-0.03, 0.17, -0.14)) + np.multiply.outer(alive, (-0.26, 0.2, -0.24))
            light *= 1 + self.city.season * grown[..., None] * tint
            # no field is as red then as frost and bare stems make it in the median.
            light[..., 0] = np.minimum(light[..., 0], light[..., 1] * (1.6 - 0.5 * self.city.season))
            # in the shade of a mountain the satellite sees the blue of the sky on woods and rock.
            light[..., 0] = np.maximum(light[..., 0], 0.66 * self.city.shade * grown * light[..., 1])
            light[..., 2] -= self.city.shade * np.maximum(0, light[..., 2] - (1.04 - 0.36 * grown) * light[..., 1])
        light = light + 0.7 * (light - ndimage.gaussian_filter(light, (1.2, 1.2, 0)))
        # a sea has no edges to sharpen, and in dark water the noise of the satellite would show. it is smoothed instead, and
        # below a bridge it has the colour of the water around it.
        soft = lambda part: ndimage.gaussian_filter(part, (2.5, 2.5, 0)[: part.ndim])
        calm = soft(light * clear[..., None]) / np.maximum(1e-3, soft(clear.astype(np.float32)))[..., None]
        light = np.clip(np.where(water[..., None], calm, light), 0, 1)
        picture = np.where(light < 0.0031308, 12.92 * light, 1.055 * np.maximum(light, 1e-6) ** (1 / 2.4) - 0.055) * 255
        cut = slice(MARGIN, side - MARGIN)
        return picture[cut, cut], planes[:, cut, cut]

    def relief(self, level, i, j, count):
        """the true relief, lowered like the ground that the cars touch."""
        x0, z0 = self.corner(level, i, j)
        x1, z1 = self.corner(level, i + count, j + count)
        margin = SPARE + HORIZON
        side = count * RELIEF + 2 * margin + 1
        dx, dz = (x1 - x0) / (count * RELIEF), (z1 - z0) / (count * RELIEF)
        reach = margin + 0.5
        box = self.degrees(x0 - reach * dx, x1 + reach * dx, z0 - reach * dz, z1 + reach * dz)
        heights = self.source(level)["heights"].read(*box, side, side, Resampling.bilinear if level < 1 else Resampling.average)[0]
        heights = ndimage.gaussian_filter(heights - self.city.zero, 0.7)
        x, z = (start + (np.arange(side) - margin) * d for start, d in ((x0, dx), (z0, dz)))
        place = np.meshgrid((x - self.north) / self.step, (self.west - z) / self.column, indexing="ij")
        heights *= ndimage.map_coordinates(self.scale, place, order=1, mode="nearest")
        # the radar measured roofs, not streets. a town lies on the ground of the game.
        *_, kinds = self.cover(level, i, j, count, 2 * margin)
        built = (kinds == 50).reshape(side - 1, 4, side - 1, 4).mean((1, 3))
        built = np.clip(2 * ndimage.gaussian_filter(np.pad(built, (0, 1), "edge"), 2), 0, 1)
        for grid, north, west, step, column in self.felt:
            row, col = (x - north) / step, (west - z) / column
            felt = ndimage.map_coordinates(grid, np.meshgrid(row, col, indexing="ij"), order=1, mode="nearest")
            inside = np.outer((row > 0) & (row < grid.shape[0] - 1), (col >= 0) & (col < grid.shape[1] - 1))
            heights += (ndimage.gaussian_filter(felt, 1.5) - heights) * built * inside
        cut = np.s_[HORIZON:-HORIZON, HORIZON:-HORIZON]
        return heights[cut], opening(heights, dx, abs(dz))[cut]


def opening(heights, dx, dz):
    """the share of the sky that a place sees over the ground around it."""
    seen = np.zeros_like(heights)
    # past the edge of the picture the ground goes on as it ends.
    wide = np.pad(heights, HORIZON, "edge")
    turns = [(a, b) for a, b in ((0, 1), (1, 2), (1, 1), (2, 1), (1, 0), (2, -1), (1, -1), (1, -2))]
    for a, b in turns + [(-a, -b) for a, b in turns]:
        steepest = np.zeros_like(heights)
        reach = 1
        while reach * max(abs(a), abs(b)) <= HORIZON:
            r, c = a * reach, b * reach
            away = math.hypot(r * dx, c * dz)
            there = wide[HORIZON + r :, HORIZON + c :][: heights.shape[0], : heights.shape[1]]
            steepest = np.maximum(steepest, (there - heights) / away)
            reach = max(reach + 1, round(reach * 1.5))
        # a matte surface counts the sky overhead for more than the sky at the horizon.
        seen += 1 / (1 + steepest**2)
    return seen / (2 * len(turns))


def shrink(plane, by=2):
    return plane.reshape(plane.shape[0] // by, by, plane.shape[1] // by, by).mean((1, 3))


def webp(pixels, **options):
    file = io.BytesIO()
    Image.fromarray(np.rint(np.clip(pixels, 0, 255)).astype(np.uint8)).save(file, "WEBP", method=6, **options)
    return file.getvalue()


def carve(heights, level):
    """the relief as a picture of the differences from the plane through three neighbours."""
    span = np.ptp(heights)
    unit = (0.25 if span < 80 else 0.5 if span < 320 else 1) * 2**level
    while True:
        h = np.rint(heights / unit).astype(np.int32)
        d = h.copy()
        d[1:, 1:] = h[1:, 1:] - h[1:, :-1] - h[:-1, 1:] + h[:-1, :-1]
        d[0, 1:], d[1:, 0], d[0, 0] = np.diff(h[0]), np.diff(h[:, 0]), 0
        if np.abs(d).max() < 128:
            return h[0, 0] * unit, unit, webp(d + 128, lossless=True, quality=100, exact=True)
        unit *= 2


def pack_houses(land, i, j):
    """the houses of one tile, eight bytes each, column by column."""
    row, col = land.tile(land.houses[:, 0], land.houses[:, 1])
    here = (row.astype(int) == i) & (col.astype(int) == j)
    if not here.any():
        return b""
    _, _, w, d, h, angle = land.houses[here].T
    places = [((part[here] % 1) * 65536).astype("<u2") for part in (row, col)]
    # an angle and its opposite are the same box.
    turn = np.rint((angle % math.pi) / math.pi * 256).astype(int) % 256
    columns = [np.clip(np.rint(v), 0, 255).astype(np.uint8) for v in (w * 2, d * 2, h * 2, turn)]
    order = np.lexsort((places[1], places[0]))
    split = [part[order] for p in places for part in (p & 255, p >> 8)]
    return gzip.compress(b"".join(part.astype(np.uint8).tobytes() for part in split + [c[order] for c in columns]), 9, mtime=0)


def cut(land, level, i, j, count):
    """one file: a row of numbers for each tile, then its relief, its colour, its planes and its houses."""
    colour, planes = land.pictures(level, i, j, count)
    heights, opened = land.relief(level, i, j, count)
    # the relief stands on the corners of the pixels and the pictures on their centres.
    opened = opened[SPARE - RIM // 2 : opened.shape[0] - SPARE + RIM // 2, SPARE - RIM // 2 : opened.shape[1] - SPARE + RIM // 2]
    opened = 255 * (opened[1:, 1:] + opened[:-1, 1:] + opened[1:, :-1] + opened[:-1, :-1]) / 4
    header, parts, kept = b"", [], []
    for a in range(count):
        for b in range(count):
            part = np.s_[a * SIDE : (a + 1) * SIDE + 2 * RIM, b * SIDE : (b + 1) * SIDE + 2 * RIM]
            if not land.wanted(level, i + a, j + b) or (level < FAR and planes[1][part].max() == 0):
                header += bytes(24)
                continue
            kept.append((level, i + a, j + b))
            half = np.s_[a * RELIEF : (a + 1) * RELIEF + RIM, b * RELIEF : (b + 1) * RELIEF + RIM]
            crowns, shore, fields, built, waves = (plane[part] for plane in planes)
            side = np.vstack([shrink(fields, 4), shrink(built, 4)]), np.vstack([shrink(opened[half]), shrink(waves, 4)])
            tile = heights[a * RELIEF : (a + 1) * RELIEF + 2 * SPARE + 1, b * RELIEF : (b + 1) * RELIEF + 2 * SPARE + 1]
            base, unit, relief = carve(tile, level)
            data = [
                relief,
                webp(colour[part], quality=50),
                webp(np.hstack([shrink(crowns), shrink(shore), *side]), quality=45),
                pack_houses(land, i + a, j + b) if level == 0 else b"",
            ]
            header += struct.pack("<4I2f", *map(len, data), base, unit)
            parts += data
    return header + b"".join(parts) if kept else None, kept


def begin(land):
    global LAND
    LAND = land


def work(job):
    level, i, j, count = job
    data, kept = cut(LAND, level, i, j, count)
    if data and level < FAR:
        (LAND.out / f"{level}-{i // PACK}-{j // PACK}.bin").write_bytes(data)
    return kept, data if level >= FAR else None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("city", choices=CITIES)
    parser.add_argument("cache", type=Path)
    parser.add_argument("deck", type=Path, help="the deck folder of a finished build of the city")
    parser.add_argument("map", nargs="?", help="an openstreetmap extract that covers the region")
    parser.add_argument("--near", type=float, nargs=3, metavar=("X", "Z", "KM"), help="cut only the files around a place")
    args = parser.parse_args()
    land = Land(args.city, args.cache, args.deck, args.map)
    print(f"{len(land.houses)} houses beside the survey", flush=True)
    shutil.rmtree(land.out, ignore_errors=True)
    land.out.mkdir()
    jobs = [(level, 0, 0, 128 >> level) for level in range(FAR, 8)]
    for level in range(FAR):
        for i in range(0, 128 >> level, PACK):
            for j in range(0, 128 >> level, PACK):
                if args.near:
                    x, z, km = args.near
                    (n, w), (s, e) = land.corner(level, i, j), land.corner(level, i + PACK, j + PACK)
                    if max(n - x, x - s, e - z, z - w) > km * 1000:
                        continue
                if any(land.wanted(level, i + a, j + b) for a in range(PACK) for b in range(PACK)):
                    jobs.append((level, i, j, PACK))
    kept, far = set(), []
    with ProcessPoolExecutor(6, initializer=begin, initargs=(land,)) as pool:
        for tiles, data in pool.map(work, jobs):
            kept.update(tiles)
            if data:
                far.append(data)
    # where the tiles lie on the physics, one bit for each tile that has a file, then the coarse levels.
    grid = struct.pack("<3i", land.city.cells, *land.city.at)
    index = b"".join(
        np.packbits([[(level, i, j) in kept for j in range(128 >> level)] for i in range(128 >> level)]).tobytes()
        for level in range(FAR)
    )
    (land.out / "far.bin").write_bytes(grid + index + struct.pack(f"<{len(far)}I", *map(len, far)) + b"".join(far))
    for level in range(FAR):
        size = sum(file.stat().st_size for file in land.out.glob(f"{level}-*.bin"))
        print(f"level {level}: {sum(k[0] == level for k in kept)} tiles, {size / 1e6:.1f} mb")
    print(f"far {(land.out / 'far.bin').stat().st_size / 1e6:.2f} mb")
    shutil.rmtree(land.place, ignore_errors=True)
    land.out.rename(land.place)


if __name__ == "__main__":
    main()
