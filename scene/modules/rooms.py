# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy", "opencv-python-headless", "pillow"]
# ///
"""photographs of real rooms, laid out as the inside of a box, for the windows of the city.

usage: uv run scene/modules/rooms.py <folder that keeps the downloads>
the panoramas are from poly haven (cc0). a picture shows the four walls of a room as a
camera in the window would see them: the wall opposite in the middle, the sides around it.
deck/facades.js finds the spot where a line of sight ends and looks it up in the picture.
"""

import sys
import urllib.request
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

# the panorama, and where in it the window looks to, as a share of the whole turn.
rooms = {
    "home": [("hotel_room", 0.24), ("lythwood_room", 0.72), ("kiara_interior", 0.5), ("wooden_lounge", 0.52), ("hotel_room", 0.82), ("reading_room", 0.74)],
    "office": [("poly_haven_studio", 0.2), ("newman_cafeteria", 0.28)],
    "shop": [("decor_shop", 0.4), ("witsand_woolshop", 0.84), ("phone_shop", 0.88), ("cowboy_town_saloon", 0.78), ("comfy_cafe", 0.16), ("gear_store", 0.74)],
    "lobby": [("entrance_hall", 0.22), ("vestibule", 0.5)],
}
# the name of a real company on a sign: where it stands in the picture of the room, in pixels.
brands = {"phone_shop": [(156, 170, 215, 203), (224, 78, 247, 92), (250, 92, 272, 106), (24, 212, 64, 246)]}
# width, height and depth in metres. a camera stood in the middle, a and b say how high and how deep.
boxes = {"home": (3.6, 2.9, 4.6), "office": (9.6, 3.0, 9.0), "shop": (6.4, 3.1, 6.6), "lobby": (5.0, 3.2, 7.0)}
size, shrink = (512, 256), 0.6


def panorama(name, keep):
    path = keep / f"{name}_2k.hdr"
    if not path.exists():
        url = f"https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/{name}_2k.hdr"
        request = urllib.request.Request(url, headers={"User-Agent": "asset-fetch/1.0"})
        with urllib.request.urlopen(request, timeout=120) as answer:
            path.write_bytes(answer.read())
    return cv2.imread(str(path), cv2.IMREAD_UNCHANGED)[:, :, ::-1]


def unfold(photo, turn, box):
    w, h, d = box
    fine = 2
    x, y = np.meshgrid(*(((np.arange(n * fine) + 0.5) / (n * fine)) * 2 - 1 for n in size))
    edge = np.maximum(np.abs(x), np.abs(y))
    # nought at the window and one at the wall opposite.
    deep = np.clip((1 / np.maximum(edge, 1e-6) - 1) / shrink, 0, 1)
    spot = np.stack([x * (1 + shrink * deep) * w / 2, (1 - y * (1 + shrink * deep)) * h / 2 - 1.5, deep * d - d * 0.2], -1)
    around = np.arctan2(spot[..., 0], spot[..., 2]) / (2 * np.pi) + turn
    up = np.arcsin(spot[..., 1] / np.linalg.norm(spot, axis=-1)) / np.pi
    high, wide = photo.shape[:2]
    u, v = ((around % 1) * wide - 0.5).astype(np.float32), ((0.5 - up) * high - 0.5).astype(np.float32)
    out = cv2.remap(photo, u, v, cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
    out = out.reshape(size[1], fine, size[0], fine, 3).mean((1, 3))
    # every room gets the same brightness. the lamps of the game decide the rest.
    out = out / np.median(out.mean(-1)) * 0.22
    return np.rint(np.sqrt(np.clip(out, 0, 1)) * 255).astype(np.uint8)


def nameless(picture, marks):
    """the picture without the names of real companies: their ground closes over them."""
    cover = np.zeros(picture.shape[:2], np.uint8)
    for left, top, right, bottom in marks:
        cover[top:bottom, left:right] = 255
    return cv2.inpaint(picture, cover, 4, cv2.INPAINT_TELEA) if marks else picture


def main(keep):
    keep.mkdir(parents=True, exist_ok=True)
    pictures = [nameless(unfold(panorama(name, keep), turn, boxes[kind]), brands.get(name, ())) for kind, list_ in rooms.items() for name, turn in list_]
    rows = [np.hstack(pictures[i : i + 4]) for i in range(0, len(pictures), 4)]
    out = Path(__file__).resolve().parents[2] / "deck/materials/rooms.webp"
    Image.fromarray(np.vstack(rows)).save(out, quality=84, method=6)
    print(len(pictures), "rooms", out.stat().st_size)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
