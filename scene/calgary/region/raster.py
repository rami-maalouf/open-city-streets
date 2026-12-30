# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy>=2", "rasterio>=1.4", "pillow>=11", "scipy>=1.15"]
# ///
"""build the two elevation grids that cars and planes share, and the two pictures of the atlas.

run it after build.py, because the ground of the valley follows its roads.
"""

import gzip
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from itertools import pairwise
from math import ceil, dist
from pathlib import Path
from urllib.request import urlretrieve

import numpy as np
import rasterio
from coordinates import BOUNDS, CELLS, CITY, EAST, LAT, LON, SOUTH, VALLEY
from PIL import Image
from rasterio.merge import merge
from rasterio.windows import Window, from_bounds
from scipy.ndimage import gaussian_filter, grey_opening, map_coordinates
from scipy.spatial import KDTree

ROOT = Path(__file__).parent
CACHE = Path(sys.argv[1])
CACHE.mkdir(exist_ok=True, parents=True)
HIGHWAY = "Trans-Canada Highway"
# the degrees that the region touches.
TILES = [(y, x) for y in (50, 51) for x in (114, 115, 116)]


def download(tile):
    lat, lon = tile
    name = f"Copernicus_DSM_COG_10_N{lat}_00_W{lon}_00_DEM"
    dest = CACHE / "dem" / f"N{lat}W{lon}.tif"
    dest.parent.mkdir(exist_ok=True)
    if not dest.exists():
        tmp = dest.with_suffix(".part")
        urlretrieve(
            f"https://copernicus-dem-30m.s3.amazonaws.com/{name}/{name}.tif", tmp
        )
        tmp.replace(dest)
    return dest


def grid(dem, transform, x, z):
    row = ((LAT - x / SOUTH) - transform.f) / transform.e - 0.5
    col = ((LON - z / EAST) - transform.c) / transform.a - 0.5
    return map_coordinates(dem, np.broadcast_arrays(row, col), order=1, mode="nearest")


def elevation():
    with ThreadPoolExecutor(4) as pool:
        tiles = list(pool.map(download, TILES))
    raster, transform = merge(tiles, indexes=[1])
    dem = raster[0]
    n, e, s, w = CITY
    # remove trees, roofs and radar spikes, then sample at the shared 48 m vertices.
    bare = gaussian_filter(grey_opening(dem, size=(7, 9)), (1.25, 1.5))
    city = grid(bare, transform, np.linspace(n, s, 1025)[:, None], np.linspace(w, e, 1025))
    assert 900 < city.min() < 1050 and 1200 < city.max() < 1600
    # regional simulation levels the downtown and runway surfaces at zero.
    print("city heights", city.min(), city.max(), flush=True)
    city = np.rint(city - 1040)
    # every second vertex of the western edge is also one of the valley. the others lie halfway
    # between their neighbours, so that both grids have the same edge to the last bit.
    city[::2, 0] = 2 * np.rint(city[::2, 0] / 2)
    city[1::2, 0] = (city[:-1:2, 0] + city[2::2, 0]) / 2
    city.astype("<i2").tofile(ROOT / "world.bin")
    ground = valley(lambda x, z: grid(bare, transform, x, z) - 1040, city[::2, 0])
    print("valley heights", ground.min(), ground.max(), flush=True)
    np.rint(10 * ground).astype("<i2").tofile(ROOT / "valley.bin")


def valley(bare, edge):
    """heights every 96 m between the city and the mountains, level across the main roads."""
    n, e, s, w = VALLEY
    x, z = np.linspace(n, s, CELLS[0] + 1), np.linspace(w, e, CELLS[1] + 1)
    ground = bare(x[:, None], z)
    posts = np.stack(np.meshgrid(x, z, indexing="ij"), -1).reshape(-1, 2)
    roads = json.loads(gzip.open(ROOT / "world.json.gz").read())["roads"]
    west = [r for r in roads if max(r[4][1::2]) > e - 300]
    kept = np.zeros(ground.shape)
    # the highway comes last, so where two roads meet the ground belongs to it.
    for chosen, smooth in (([r for r in west if r[1] > 7], 60), ([r for r in west if r[0] == HIGHWAY], 110)):
        points = np.concatenate(
            [
                np.linspace(a, b, ceil(dist(a, b) / 24), endpoint=False)
                for _, _, _, _, path, *_ in chosen
                for a, b in pairwise(zip(path[::2], path[1::2]))
            ]
        )
        far, near = KDTree(points).query(posts, 48, distance_upper_bound=400)
        close = np.isfinite(far[:, 0])
        far, near = far[close], near[close]
        # a road is as high as the ground along it, and the posts of every cell that it crosses follow it.
        weight = np.where(np.isfinite(far), np.exp((far[:, :1] ** 2 - far**2) / (2 * smooth**2)), 0)
        level = np.append(bare(*points.T), 0)
        height, share = np.zeros(len(posts)), np.zeros(len(posts))
        height[close] = (weight * level[near]).sum(1) / weight.sum(1)
        share[close] = 1 - fade((far[:, 0] - 140) / 120)
        ground += (height.reshape(ground.shape) - ground) * share.reshape(ground.shape)
        kept = np.maximum(kept, share.reshape(ground.shape))
    # it leaves the edge of the city within four hundred metres.
    ground += (edge - ground[:, -1])[:, None] * (1 - fade((z - e) / 400))
    # only the roads need decimetres. the fields around them lie on whole metres, like the city.
    ground = np.where(kept > 0, ground, np.rint(ground))
    ground[:, -1] = edge
    return ground


def fade(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def reflectance(tile):
    y, x = tile
    dest = CACHE / f"composite-N{y}W{x}.tif"
    if dest.exists():
        return dest
    n, e, s, w = BOUNDS
    url = (
        f"/vsicurl/https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com/rgbnir/2021/N{y}/"
        f"ESA_WorldCover_10m_2021_v200_N{y}W{x}_S2RGBNIR.tif"
    )
    with (
        rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MAX_RETRY="3"),
        rasterio.open(url) as src,
    ):
        bounds = (
            max(-x, LON - w / EAST),
            max(y, LAT - s / SOUTH),
            min(1 - x, LON - e / EAST),
            min(y + 1, LAT - n / SOUTH),
        )
        crop = from_bounds(*bounds, src.transform)
        window = Window(
            int(crop.col_off),
            int(crop.row_off),
            int(crop.width) + 2,
            int(crop.height) + 2,
        ).intersection(Window(0, 0, src.width, src.height))
        data = src.read(window=window)
        transform = src.window_transform(window)
        with rasterio.open(
            dest.with_suffix(".part"),
            "w",
            driver="GTiff",
            count=4,
            width=data.shape[2],
            height=data.shape[1],
            crs=src.crs,
            dtype=src.dtypes[0],
            transform=transform,
        ) as out:
            out.write(data)
    dest.with_suffix(".part").replace(dest)
    return dest


def imagery():
    with ThreadPoolExecutor(4) as pool:
        tiles = list(pool.map(reflectance, TILES))
    image, transform = merge(tiles)
    picture(image, transform, CITY, 12, "world.webp")
    picture(image, transform, VALLEY, 24, "valley.webp")


def picture(image, transform, bounds, pixel, name):
    """the land from space, with a pixel that covers so many metres."""
    n, e, s, w = bounds
    x = np.arange(n + pixel / 2, s, pixel)[:, None]
    z = np.arange(w - pixel / 2, e, -pixel)
    r, g, b, ir = (
        grid(channel.astype("float32"), transform, x, z) for channel in image
    )
    assert (r == 0).mean() < 0.001
    # near-infrared distinguishes the bow and the reservoir from dark streets.
    water = np.clip((g - ir + 50) / 230, 0, 1) * np.clip((700 - ir) / 440, 0, 1)
    green = np.clip((ir - r - 700) / 2200, 0, 1)
    rgb = np.stack((r, g, b), axis=2)
    rgb = np.clip((rgb - [160, 150, 130]) / 3200, 0, 1) ** 0.68 * 253
    rgb += green[:, :, None] * [-10, 13, -9]
    rgb += ([32, 104, 119] - rgb) * water[:, :, None]
    rgb = np.clip(rgb, 0, 255).astype("uint8")
    Image.fromarray(rgb).save(ROOT / name, quality=88, method=5)
    print(name, rgb.shape, "rgb", rgb.mean(axis=(0, 1)), "water", water.mean())


if __name__ == "__main__":
    elevation()
    imagery()
