# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow>=11.3"]
# ///
# saves the photographs of the materials as webp, at half the size of a good jpeg and
# with the same look: about 40 db for a colour, two degrees for a relief.
#   uv run scene/photographs.py <picture of 1024 pixels> ...
# a relief with hard edges, like the brick, and a picture whose channels are no colours,
# like the streets, have to stay jpeg: webp keeps only a quarter of the colour.
import sys
from pathlib import Path
from PIL import Image

out = Path(__file__).resolve().parents[1] / "deck/materials"
for file in map(Path, sys.argv[1:]):
    picture = Image.open(file).convert("RGB")
    for folder, side in ((out, 1024), (out / "mobile", 512)):
        small = picture if picture.width == side else picture.resize((side, side), Image.LANCZOS)
        target = folder / (file.stem + ".webp")
        small.save(target, "WEBP", quality=92, method=6, use_sharp_yuv=True)
        print(target.relative_to(out), target.stat().st_size)
