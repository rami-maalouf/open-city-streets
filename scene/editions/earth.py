# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy==2.5.5", "scipy==1.18.1", "pillow>=12"]
# ///
"""turn free scans of soil, grass and rock into the fine grain of the land close to the car.

the colour of the land comes from the satellite. a scan only says how much brighter, darker or
greener each spot is than the ground around it, and how high it stands:
  uv run scene/editions/earth.py <cache>
world/land-worker.js opens the pictures: the colour above, the height below.
"""

import json
import sys
from pathlib import Path
from urllib.request import Request, urlopen

import numpy as np
from PIL import Image
from scipy import ndimage

OUT = Path(__file__).parent / "world" / "earth"
SIZE = 512
# scans of poly haven, cc0.
SCANS = {
    "stones": "rocky_trail",
    "straw": "withered_grass",
    "grass": "leafy_grass",
    "rock": "rock_face_03",
    "sand": "sandy_gravel",
    "ripples": "aerial_beach_01",
    "paving": "concrete_pavement_02",
}
# a spot of the mean tone is stored as this share of full light, so it can be brighter too.
MEAN = 0.4


def fetch(cache, url):
    path = cache / url.rsplit("/", 1)[1]
    if not path.exists():
        cache.mkdir(parents=True, exist_ok=True)
        path.write_bytes(urlopen(Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=60).read())
    return path


def scan(cache, name, kind):
    files = json.loads(fetch(cache, f"https://api.polyhaven.com/files/{name}").read_text())
    sizes = next(files[k] for k in kind if k in files)["1k"]
    return Image.open(fetch(cache, (sizes.get("jpg") or sizes["png"])["url"]))


def main():
    cache = Path(sys.argv[1])
    OUT.mkdir(exist_ok=True)
    for out, name in SCANS.items():
        colour = np.asarray(scan(cache, name, ("Diffuse", "diff_png", "col_01")).convert("RGB").resize((SIZE, SIZE), Image.BOX), np.float32) / 255
        light = np.where(colour < 0.04045, colour / 12.92, ((colour + 0.055) / 1.055) ** 2.4)
        # a large pale patch would show from afar that the scan repeats.
        share = light / ndimage.gaussian_filter(light, (SIZE / 7, SIZE / 7, 0), mode="wrap") * MEAN
        share = np.clip(share, 0, 1)
        picture = np.where(share < 0.0031308, 12.92 * share, 1.055 * np.maximum(share, 1e-6) ** (1 / 2.4) - 0.055)
        height = np.asarray(scan(cache, name, ("Displacement",)).convert("F").resize((SIZE, SIZE), Image.BOX), np.float32)
        height = height - ndimage.gaussian_filter(height, SIZE / 7, mode="wrap")
        low, high = np.percentile(height, (0.5, 99.5))
        height = np.clip((height - low) / (high - low), 0, 1)
        both = np.vstack([picture, np.repeat(height[..., None], 3, 2)])
        Image.fromarray(np.rint(both * 255).astype(np.uint8)).save(OUT / f"{out}.webp", quality=66, method=6)
        print(out, name, (OUT / f"{out}.webp").stat().st_size, "bytes, mean height", round(float(height.mean()), 2))


if __name__ == "__main__":
    main()
