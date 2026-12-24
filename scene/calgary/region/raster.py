# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy>=2", "rasterio>=1.4", "pillow>=11", "scipy>=1.15"]
# ///
"""build the elevation grid that cars and planes share, and the picture of the atlas."""

import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import urlretrieve

import numpy as np
import rasterio
from coordinates import BOUNDS, EAST, LAT, LON, SOUTH
from PIL import Image
from rasterio.merge import merge
from rasterio.windows import Window, from_bounds
from scipy.ndimage import gaussian_filter, grey_opening, map_coordinates

ROOT = Path(__file__).parent
CACHE = Path(sys.argv[1])
CACHE.mkdir(exist_ok=True, parents=True)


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
        tiles = list(
            pool.map(download, [(y, x) for y in (50, 51) for x in range(114, 116)])
        )
    raster, transform = merge(tiles, indexes=[1])
    dem = raster[0]
    n, e, s, w = BOUNDS
    # remove trees, roofs and radar spikes, then sample at the shared 48 m vertices.
    bare = gaussian_filter(grey_opening(dem, size=(7, 9)), (1.25, 1.5))
    city = grid(bare, transform, np.linspace(n, s, 1025)[:, None], np.linspace(w, e, 1025))
    assert 900 < city.min() < 1050 and 1200 < city.max() < 1600
    # regional simulation levels the downtown and runway surfaces at zero.
    print("city heights", city.min(), city.max(), flush=True)
    np.rint(city - 1040).astype("<i2").tofile(ROOT / "world.bin")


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
        tiles = list(
            pool.map(reflectance, [(y, x) for y in (50, 51) for x in range(114, 116)])
        )
    image, transform = merge(tiles)
    n, e, s, w = BOUNDS
    half = (s - n) / 8192
    x = np.linspace(n + half, s - half, 4096)[:, None]
    z = np.linspace(w - half, e + half, 4096)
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
    Image.fromarray(rgb).save(ROOT / "world.webp", quality=88, method=5)
    print("rgb", rgb.mean(axis=(0, 1)), "water", water.mean())


if __name__ == "__main__":
    elevation()
    imagery()
