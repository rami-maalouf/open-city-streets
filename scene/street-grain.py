# /// script
# requires-python = "==3.13.*"
# dependencies = ["numpy==2.3.5", "pillow==12.0.0", "scikit-image==0.26.0", "scipy==1.16.3"]
# ///
"""make the four pictures that every street in every city shares.

usage: uv run scene/street-grain.py <folder for the scans>

red and green lean the surface, blue is its tone against the average, stored as a root
so that dark gaps keep their steps. the scans are cc0, from ambientcg and poly haven.
"""

import io
import sys
import urllib.request
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt
from skimage.morphology import remove_small_objects, skeletonize

ROOT = Path(__file__).resolve().parent.parent
scans = Path(sys.argv[1])
SIZE = 1024
agent = {"User-Agent": "asset-fetch/1.0"}


def fetch(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=agent), timeout=180).read()


def ambient(name, kind):
    path = scans / f"{name}_{kind}.jpg"
    if not path.exists():
        with zipfile.ZipFile(io.BytesIO(fetch(f"https://ambientcg.com/get?file={name}_2K-JPG.zip"))) as pack:
            for part in ("Color", "NormalGL", "Displacement"):
                (scans / f"{name}_{part}.jpg").write_bytes(pack.read(f"{name}_2K-JPG_{part}.jpg"))
    return Image.open(path).convert("RGB")


def haven(name, kind):
    path = scans / f"{name}_{kind}.jpg"
    if not path.exists():
        path.write_bytes(fetch(f"https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/{name}/{name}_{kind}_2k.jpg"))
    return Image.open(path).convert("RGB")


def values(picture):
    return np.asarray(picture.resize((SIZE, SIZE), Image.LANCZOS), dtype=np.float64) / 255


def linear(v):
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def soft(field, sigma):
    """a blur that wraps around, because every picture repeats."""
    f = np.fft.fftfreq(SIZE) * SIZE
    gain = np.exp(-2 * (np.pi * sigma / SIZE) ** 2 * (f[:, None] ** 2 + f[None, :] ** 2))
    return np.fft.ifft2(np.fft.fft2(field) * gain).real


def grain(colour, normal, strength=1.0):
    tone = linear(values(colour)).mean(2)
    # large stains would show how often the picture repeats. the last picture has them.
    tone /= soft(tone, 40)
    lean = (values(normal)[..., :2] * 2 - 1) * strength
    lean -= np.stack([soft(lean[..., i], 60) for i in (0, 1)], 2)
    return np.dstack([lean * 0.5 + 0.5, np.sqrt(tone / tone.mean()) * 0.5])


def cloud(seed, power):
    """noise with this much more of its large shapes, spread evenly from nought to one."""
    f = np.fft.fftfreq(SIZE) * SIZE
    size = np.hypot(f[:, None], f[None, :])
    size[0, 0] = np.inf
    phase = np.fft.fft2(np.random.default_rng(seed).standard_normal((SIZE, SIZE)))
    field = np.fft.ifft2(phase * np.maximum(size, 2.0) ** -power * (size > 1)).real
    return field.argsort(axis=None).argsort().reshape(field.shape) / field.size


def cracks(height, rim=64):
    """a thin line along the middle of every long crack. as wide as the scan has them,
    they would look like chips of tar."""
    deep = np.clip((soft(height, 22) - soft(height, 1.2)) / 0.34, 0, 1)
    deep = np.pad(soft(deep, 1), rim, mode="wrap")
    line = skeletonize(remove_small_objects(deep > 0.12, max_size=220))
    line = remove_small_objects(line, max_size=80, connectivity=2)
    wide = 0.9 + 2.2 * deep
    drawn = np.clip(1.5 - distance_transform_edt(~line) / wide, 0, 1) * np.clip(0.35 + 1.6 * deep, 0, 1)
    return drawn[rim:-rim, rim:-rim]


def wear():
    """red: cracks. green: stains. blue: hollows that fill with water."""
    height = values(ambient("Asphalt026A", "Displacement"))[..., 0]
    tone = linear(values(haven("asphalt_04", "diff"))).mean(2)
    stain = soft(tone, 3)
    stain = (stain - stain.mean()) / stain.std() * 0.16 + 0.35 * cloud(11, 1.6) + 0.33
    return np.dstack([cracks(height), np.clip(stain, 0, 1), cloud(5, 2.1)])


scans.mkdir(parents=True, exist_ok=True)
pictures = {
    "street-worn": grain(ambient("Asphalt032", "Color"), ambient("Asphalt032", "NormalGL")),
    "street-smooth": grain(ambient("Asphalt031", "Color"), ambient("Asphalt031", "NormalGL")),
    "street-concrete": grain(haven("granular_concrete", "diff"), haven("granular_concrete", "nor_gl")),
    "street-wear": wear(),
}
for name, data in pictures.items():
    picture = Image.fromarray((np.clip(data, 0, 1) * 255 + 0.5).astype(np.uint8))
    for folder, size in (("deck/materials", SIZE), ("deck/materials/mobile", SIZE // 2)):
        path = ROOT / folder / f"{name}.jpg"
        picture.resize((size, size), Image.BOX).save(path, quality=84, subsampling=0, optimize=True)
        print(path.relative_to(ROOT), path.stat().st_size, data.mean((0, 1)).round(3))
