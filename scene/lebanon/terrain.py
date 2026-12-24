# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "pillow", "shapely", "osmium", "rasterio", "requests"]
# ///
"""build lebanon's projected heightfield and north-up satellite atlas."""

import argparse
import gzip
import json
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import osmium
import rasterio
import requests
from PIL import Image, ImageDraw
from scipy import ndimage
from shapely import LineString, MultiLineString, line_merge

ROOT = Path(__file__).resolve().parent
LAT, LON = 33.8938, 35.5018
NORTH, WEST = -184320, 138240
SIZE, STEP = 4096, 90
ELEVATION = "https://s3.amazonaws.com/elevation-tiles-prod/skadi"
SENTINEL = "https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com/rgbnir/2021"
CLASS = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map"
ROADS = "https://download.geofabrik.de/asia/lebanon-latest.osm.pbf"


def download(url, path):
    if not path.exists():
        partial = path.with_suffix(".part")
        with requests.get(url, timeout=120, stream=True) as response:
            response.raise_for_status()
            with partial.open("wb") as file:
                for chunk in response.iter_content(1024 * 256):
                    file.write(chunk)
        partial.replace(path)
    return path


def satellite(cache, i, j):
    # use cloud-optimized overviews to avoid downloading full 10 m mosaics.
    tile = f"N{i}E{j:03}"
    dest = cache / f"{tile}.npy"
    if dest.exists():
        return
    url = f"{SENTINEL}/N{i}/ESA_WorldCover_10m_2021_v200_{tile}_S2RGBNIR.tif"
    for attempt in range(3):
        try:
            with (
                rasterio.Env(
                    GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
                    GDAL_HTTP_TIMEOUT="30",
                    GDAL_HTTP_MULTIPLEX="YES",
                    CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif",
                ),
                rasterio.open(url) as src,
            ):
                rgb = src.read(
                    out_shape=(4, 1500, 1500),
                    resampling=rasterio.enums.Resampling.bilinear,
                )
            break
        except rasterio.errors.RasterioIOError as error:
            if "404" in str(error):
                rgb = np.zeros((4, 1500, 1500), np.uint16)
                break
            if attempt == 2:
                raise
            time.sleep(1)
    print(tile, rgb.mean(), flush=True)
    np.save(dest, rgb)


def fetch(cache):
    cache.mkdir(exist_ok=True, parents=True)
    with ThreadPoolExecutor(max_workers=5) as pool:
        tasks = []
        for i in range(32, 36):
            for j in range(34, 38):
                name = f"N{i}E{j:03}.hgt.gz"
                tasks.append(
                    pool.submit(download, f"{ELEVATION}/N{i}/{name}", cache / name)
                )
                tasks.append(pool.submit(satellite, cache, i, j))
        for i in (30, 33):
            for j in (33, 36):
                tile = f"N{i}E{j:03}"
                tasks.append(
                    pool.submit(
                        download,
                        f"{CLASS}/ESA_WorldCover_10m_2021_v200_{tile}_Map.tif",
                        cache / f"{tile}.tif",
                    )
                )
        tasks.append(pool.submit(download, ROADS, cache / "lebanon-latest.osm.pbf"))
        for task in tasks:
            task.result()


def project_height(cache, north, west, step):
    height = np.zeros((SIZE + 1, SIZE + 1), np.float32)
    y0 = LAT - (north + np.arange(SIZE + 1) * step) / 111100
    x0 = LON - (west - np.arange(SIZE + 1) * step) / 92350
    for i in np.unique(y0.astype(int)):
        for j in np.unique(x0.astype(int)):
            tile = f"N{i}E{j:03}"
            with gzip.open(cache / f"{tile}.hgt.gz") as f:
                hgt = np.frombuffer(f.read(), dtype=">i2").reshape(3601, 3601)
            # include shared edge samples exactly once.
            yy, xx = (
                np.flatnonzero(y0.astype(int) == i),
                np.flatnonzero(x0.astype(int) == j),
            )
            coords = np.meshgrid(
                (i + 1 - y0[yy]) * 3600, (x0[xx] - j) * 3600, indexing="ij"
            )
            height[np.ix_(yy, xx)] = ndimage.map_coordinates(hgt, coords, order=1)

    return height


def project(cache):
    # sample the original georeferencing at every pixel centre and height vertex.
    axis = np.arange(SIZE, dtype=np.float64)
    lat = LAT - (NORTH + (axis + 0.5) * STEP) / 111100
    lon = LON - (WEST - (axis + 0.5) * STEP) / 92350
    reflectance = np.zeros((4, SIZE, SIZE), np.float32)
    cover = np.zeros((SIZE, SIZE), np.uint8)
    height = project_height(cache, NORTH, WEST, STEP)
    for i in range(32, 36):
        for j in range(34, 38):
            tile = f"N{i}E{j:03}"
            source = np.load(cache / f"{tile}.npy")
            rows, cols = (
                np.flatnonzero(lat.astype(int) == i),
                np.flatnonzero(lon.astype(int) == j),
            )
            y, x = np.meshgrid(
                (i + 1 - lat[rows]) * 1500 - 0.5,
                (lon[cols] - j) * 1500 - 0.5,
                indexing="ij",
            )
            for out, band in zip(reflectance, source):
                out[np.ix_(rows, cols)] = ndimage.map_coordinates(
                    band, [y, x], order=1, mode="nearest"
                )
    for i in (30, 33):
        for j in (33, 36):
            with rasterio.open(cache / f"N{i}E{j:03}.tif") as src:
                data = src.read(1, out_shape=(4500, 4500))
                rows = np.flatnonzero((lat >= i) & (lat < i + 3))
                cols = np.flatnonzero((lon >= j) & (lon < j + 3))
                cover[np.ix_(rows, cols)] = data[
                    np.ix_(
                        ((i + 3 - lat[rows]) * 1500).astype(int),
                        ((lon[cols] - j) * 1500).astype(int),
                    )
                ]
    return height, reflectance, cover


def roads_and_border(cache):
    # keep the linework thin in the map even where streets overlap.
    mask = Image.new("L", (SIZE * 2, SIZE * 2))
    draw = ImageDraw.Draw(mask)
    paths = []
    weights = {
        "motorway": (165, 3),
        "trunk": (152, 3),
        "primary": (130, 2),
        "secondary": (96, 2),
        "tertiary": (72, 1),
        "runway": (193, 3),
    }
    extract = cache / "lebanon-latest.osm.pbf"
    for country in osmium.FileProcessor(extract, osmium.osm.RELATION):
        if (
            country.tags.get("ISO3166-1") == "LB"
            and country.tags.get("admin_level") == "2"
        ):
            members = {
                m.ref for m in country.members if m.type == "w" and m.role != "inner"
            }
            break
    else:
        raise ValueError("missing country relation")
    ways = (
        osmium.FileProcessor(extract)
        .with_locations("flex_mem")
        .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
    )
    for obj in ways:
        tags = obj.tags
        road = weights.get(tags.get("highway") or tags.get("aeroway"))
        border = obj.id in members and tags.get("maritime") != "yes"
        coast = tags.get("natural") == "coastline"
        if not (road or border or coast):
            continue
        coords = [
            ((LAT - n.lat) * 111100, (LON - n.lon) * 92350)
            for n in obj.nodes
            if n.location.valid()
        ]
        if len(coords) < 2:
            continue
        if border or coast:
            paths.append(LineString(coords))
        if road:
            value, width = road
            draw.line(
                [((WEST - z) * 2 / STEP, (x - NORTH) * 2 / STEP) for x, z in coords],
                fill=value,
                width=width,
            )
    mask = np.asarray(mask.resize((SIZE, SIZE), Image.Resampling.LANCZOS))
    lines = line_merge(MultiLineString(paths))
    polylines = [
        [[round(x), round(z)] for x, z in line.simplify(110).coords]
        for line in getattr(lines, "geoms", [lines])
        if line.length > 20000 or (line.is_ring and line.length > 900)
    ]
    (ROOT / "lebanon-border.json").write_text(
        json.dumps(polylines, separators=(",", ":")) + "\n"
    )
    print(
        "coast and border",
        len(polylines),
        "lines",
        round(lines.length / 1000),
        "km",
        flush=True,
    )
    return mask


def colorize(height, rgb, cover, roads):
    # identify the mediterranean by connectivity so inland depressions keep their elevation.
    channels = (cover == 80) | (height[:-1, :-1] <= 0)
    seed = np.zeros_like(channels)
    seed[:, 0] = True
    ocean = ndimage.binary_propagation(seed, mask=channels)
    height[:-1, :-1][ocean] = 0
    height[-1, :-1][ocean[-1]] = 0
    if height.min() < -500 or height.max() > 3500:
        raise ValueError("check elevation outliers")
    print("terrain", height.min(), height.max(), "ocean", ocean.mean(), flush=True)

    distance = ndimage.distance_transform_cdt(ocean, metric="chessboard").astype(np.float32)
    dy, dx = np.gradient(ndimage.gaussian_filter(height, 1.25), STEP)
    shade = np.clip(1 + 0.78 * dx + 0.47 * dy, 0.53, 1.48)
    image = np.empty((SIZE, SIZE, 3), np.uint8)
    for row in range(0, SIZE, 256):
        part = np.s_[row : row + 256, :SIZE]
        h = height[part]
        red, green, blue, nir = rgb[:, part[0], :]
        vegetation = np.clip(((nir - red) / (nir + red + 1) - 0.20) * 2.4, 0, 1)
        snow = np.clip(
            (h - 2080 + 180 * dy[part] - 100 * dx[part] + 0.05 * (blue - 800)) / 470,
            0,
            1,
        )
        city = (cover[part] == 50).astype(np.float32)
        forest = (cover[part] == 10).astype(np.float32)
        shoal = np.exp(-distance[part] / 13)
        marine = ocean[part]
        for k, band in enumerate((red, green, blue)):
            base = np.power(band / (3670, 3420, 3200)[k], 0.64) * 250
            base += (
                (3, 6, 11)[k]
                + vegetation * (-1, 14, 0)[k]
                + forest * (-5, 6, 3)[k]
                + city * (22, 23, 25)[k]
            )
            base += (220 - base) * (roads[part] / 255)
            base += snow * ((244, 247, 250)[k] - base)
            base *= shade[part]
            base[cover[part] == 80] = (45, 113, 131)[k]
            sea = (
                (20, 73, 111)[k]
                + shoal * (10, 80, 61)[k]
                + np.exp(-distance[part] / 260) * (0, 11, 9)[k]
            )
            image[part[0], :, k] = np.clip(np.where(marine, sea, base), 0, 255).astype(
                np.uint8
            )
    return Image.fromarray(image)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    args = parser.parse_args()
    cache = args.cache
    fetch(cache)
    height, rgb, cover = project(cache)
    roads = roads_and_border(cache)
    colorize(height, rgb, cover, roads).save(
        ROOT / "lebanon-color.webp", quality=87, method=4
    )
    height[::2, ::2].astype("<i2").tofile(ROOT / "lebanon-height.bin")


if __name__ == "__main__":
    main()
