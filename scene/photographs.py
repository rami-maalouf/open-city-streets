# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2", "pillow>=11.3"]
# ///
# saves the photographs of the materials as webp, at half the size of a good jpeg and
# with the same look: about 40 db for a colour, two degrees for a relief.
#   uv run scene/photographs.py <picture of 1024 pixels> ...
# the sheets of the bays come from scripts of their own. this makes the halves with which
# a game opens, see deck/photographs.js:
#   uv run scene/photographs.py --half
# a relief with hard edges, like the brick, and a picture whose channels are no colours,
# like the streets, have to stay jpeg: webp keeps only a quarter of the colour.
import sys
from pathlib import Path

import numpy as np
from PIL import Image

root = Path(__file__).resolve().parents[1]
out = root / "deck/materials"


# the mean of four points, like the smaller copies that the graphics card makes.
def half(file, target, **quality):
    points = np.asarray(Image.open(file)).astype(np.uint16)
    points = points[0::2, 0::2] + points[1::2, 0::2] + points[0::2, 1::2] + points[1::2, 1::2]
    Image.fromarray(((points + 2) // 4).astype(np.uint8)).save(target, "WEBP", method=6, exact=True, **quality)
    print(target.relative_to(root), target.stat().st_size)


if sys.argv[1:] == ["--half"]:
    for name in ("rooms.webp", "goods.webp"):
        half(out / name, out / "mobile" / name, quality=84, alpha_quality=80)
    for file in sorted([*root.glob("deck/facade-form.webp"), *root.glob("scene/*/deck/facade-form.webp")]):
        half(file, file.with_stem("facade-form-half"), lossless=True, quality=80)
    sys.exit()
for file in map(Path, sys.argv[1:]):
    picture = Image.open(file).convert("RGB")
    for folder, side in ((out, 1024), (out / "mobile", 512)):
        small = picture if picture.width == side else picture.resize((side, side), Image.LANCZOS)
        target = folder / (file.stem + ".webp")
        small.save(target, "WEBP", quality=92, method=6, use_sharp_yuv=True)
        print(target.relative_to(out), target.stat().st_size)
