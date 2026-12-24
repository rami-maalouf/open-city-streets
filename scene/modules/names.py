# /// script
# requires-python = ">=3.12"
# dependencies = ["freetype-py", "numpy", "pillow", "scipy", "uharfbuzz"]
# ///
"""write the names over the shops of a city on one sheet. all of them are invented.

usage: uv run scene/modules/names.py <toronto|nyc|beirut|dubai|sf|calgary> <folder that keeps the fonts>
the sheet holds the distance to the edge of each letter, so a small picture stays sharp
near the player. a name is eight times as wide as it is high, two in a row. the fonts are
from google fonts, under the open font license. only the pictures of the names ship.
"""

import random
import sys
import tomllib
import urllib.parse
import urllib.request
from pathlib import Path

import freetype
import numpy as np
import uharfbuzz as hb
from PIL import Image
from scipy.ndimage import distance_transform_edt

SCENE = Path(__file__).resolve().parent.parent
cell, fine, spread = (512, 64), 4, 8
fonts = {
    "latin": [
        "bebasneue/BebasNeue-Regular", "playfairdisplay/PlayfairDisplay[wght]", "archivoblack/ArchivoBlack-Regular", "oswald/Oswald[wght]",
        "pacifico/Pacifico-Regular", "abrilfatface/AbrilFatface-Regular", "righteous/Righteous-Regular", "josefinsans/JosefinSans[wght]", "cairo/Cairo[slnt,wght]",
    ],
    "arabic": ["cairo/Cairo[slnt,wght]", "lalezar/Lalezar-Regular", "arefruqaa/ArefRuqaa-Bold", "reemkufi/ReemKufi[wght]", "tajawal/Tajawal-ExtraBold", "amiri/Amiri-Bold"],
    "korean": ["notosanskr/NotoSansKR[wght]", "blackhansans/BlackHanSans-Regular"],
    "chinese": ["notosanstc/NotoSansTC[wght]", "notoseriftc/NotoSerifTC[wght]", "lxgwwenkaitc/LXGWWenKaiTC-Bold"],
}

# the hours on a door are small, so all of them have simple letters.
plain = {"latin": "oswald/Oswald[wght]", "arabic": "tajawal/Tajawal-ExtraBold", "chinese": "notosanstc/NotoSansTC[wght]", "korean": "notosanskr/NotoSansKR[wght]"}


def font(name, keep):
    path = keep / (name.split("/")[1] + ".ttf")
    if not path.exists():
        keep.mkdir(parents=True, exist_ok=True)
        url = "https://raw.githubusercontent.com/google/fonts/main/ofl/" + urllib.parse.quote(name) + ".ttf"
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "asset-fetch/1.0"}), timeout=120) as answer:
            path.write_bytes(answer.read())
    return path


def line(text, path, size):
    """the ink of one line, cut to its edges. harfbuzz joins the letters of arabic."""
    face, shaper = freetype.Face(str(path)), hb.Font(hb.Face(hb.Blob.from_file_path(str(path))))
    if "[" in path.name:
        axes = face.get_variation_info().axes
        face.set_var_design_coords([min(a.maximum, 700) if a.tag == "wght" else a.default for a in axes])
        shaper.set_variations({"wght": 700})
    face.set_pixel_sizes(0, size)
    shaper.scale = size * 64, size * 64
    run = hb.Buffer()
    run.add_str(text)
    run.guess_segment_properties()
    hb.shape(shaper, run)
    reach = sum(p.x_advance for p in run.glyph_positions) // 64
    ink, x = np.zeros((size * 4, reach + size * 2), np.uint8), size * 64
    for glyph, place in zip(run.glyph_infos, run.glyph_positions):
        face.load_glyph(glyph.codepoint, freetype.FT_LOAD_RENDER | freetype.FT_LOAD_NO_HINTING)
        mark = face.glyph.bitmap
        if mark.width:
            shape = np.array(mark.buffer, np.uint8).reshape(mark.rows, mark.pitch)[:, : mark.width]
            left = (x + place.x_offset) // 64 + face.glyph.bitmap_left
            top = size * 2 - place.y_offset // 64 - face.glyph.bitmap_top
            spot = ink[top : top + mark.rows, left : left + mark.width]
            np.maximum(spot, shape, out=spot)
        x += place.x_advance
    rows, columns = np.flatnonzero(ink.max(1) > 127), np.flatnonzero(ink.max(0) > 127)
    return ink[rows[0] : rows[-1] + 1, columns[0] : columns[-1] + 1]


def script(text):
    if any("\u0600" <= c <= "\u06ff" for c in text):
        return "arabic"
    if any("\uac00" <= c <= "\ud7a3" for c in text):
        return "korean"
    return "chinese" if any("\u4e00" <= c <= "\u9fff" for c in text) else "latin"


def written(name, keep, small=False):
    """one name. a bar parts two languages, which stand side by side. small letters are plain ones."""
    pick = random.Random(name)
    wide, high = (n * fine for n in cell)
    edge = spread * fine
    size, parts = high, [p.strip() for p in name.split("|")]
    paths = [font(plain.get(script(p)) if small else pick.choice(fonts[script(p)]), keep) for p in parts]
    while True:
        lines = [line(p, path, size) for p, path in zip(parts, paths)]
        gap = int(size * 0.55)
        across = sum(l.shape[1] for l in lines) + gap * (len(parts) - 1)
        if across <= wide - edge * 2 and max(l.shape[0] for l in lines) <= high - edge * 1.5:
            break
        size = int(size * 0.95)
    image = np.zeros((high, wide), np.uint8)
    x = (wide - across) // 2
    for ink in lines:
        y = (high - ink.shape[0]) // 2
        image[y : y + ink.shape[0], x : x + ink.shape[1]] = ink
        x += ink.shape[1] + gap
    ink = image > 127
    far = distance_transform_edt(ink) - distance_transform_edt(~ink)
    out = np.clip(0.5 + far / (2 * spread * fine), 0, 1) * 255
    return out.reshape(cell[1], fine, cell[0], fine).mean((1, 3))


def main(city, keep):
    folder = SCENE if city == "toronto" else SCENE / city
    groups = tomllib.loads((folder / "styles.toml").read_text())["names"]
    names = [written(n, keep, trade == "hours") for group in groups.values() for trade, list_ in group.items() for n in list_]
    names += [np.zeros_like(names[0])] * (len(names) % 2)
    sheet = np.vstack([np.hstack(names[i : i + 2]) for i in range(0, len(names), 2)])
    out = (SCENE.parent if city == "toronto" else folder) / "deck/facade-names.webp"
    Image.fromarray(np.rint(sheet).astype(np.uint8)).save(out, quality=88, method=6)
    print(sheet.shape, out.stat().st_size)


if __name__ == "__main__":
    main(sys.argv[1], Path(sys.argv[2]))
