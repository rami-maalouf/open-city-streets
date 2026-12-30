# /// script
# requires-python = "==3.13.*"
# dependencies = ["bpy==5.3.1", "mapbox-earcut==2.0.0", "numpy", "pillow", "shapely==2.2.0"]
# ///
"""bake the bays that a city uses into two sheets, and list its styles for deck/facades.js.

usage: uv run scene/modules/sheet.py <toronto|nyc|beirut|dubai|sf|calgary> [folder that keeps finished bays]
with --styles instead of the folder only the rows of the styles are new, and the baked bays stay.
a sheet holds the bays from the bottom of the picture up, four in a row.
"""

import hashlib
import importlib
import itertools
import json
import pickle
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

SCENE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(SCENE))

from modules import bake
from modules.kit import finishes
from styles import Styles, coats, crowns, reflect

size, columns = 512, 4


def used(table):
    """the bays that the table names, in the order in which it names them."""
    for style in table["style"].values():
        yield from style["front"][:2]
        yield from (style[k] for k in ("middle", "side") if k in style)
        yield style["top"][0]
        yield from (style[k] for k in ("edge", "base", "cap") if k in style)
        yield from style.get("hang", ())[:1]
    for street in table["streets"].values():
        yield from (*street["wide"], *street["narrow"], street["door"], *street.get("hang", ())[:1])


def short(value):
    if isinstance(value, dict):
        return {k: short(v) for k, v in value.items()}
    if isinstance(value, list):
        return [short(v) for v in value]
    return round(value, 4) if isinstance(value, float) else value


def facts(module):
    """what the shader must know about a bay, as shares of its width and height."""
    w, h = module.width, module.height
    out = {"name": module.name, "height": h, "room": module.facts.get("room", "")}
    if recess := module.recess():
        (x0, x1, z0, z1, depth, trim, rise, point), count, pitch = recess
        out |= {"open": [x0 / w, x1 / w, z0 / h, z1 / h], "depth": depth, "lining": int(trim)}
        out |= {"count": count, "pitch": pitch / w, "rise": rise / h, "point": point}
    if board := module.facts.get("board"):
        out["board"] = [board[0] / h, board[1] / h]
    if door := module.facts.get("door"):
        out["door"] = [door[0] / w, door[1] / w]
    if rail := module.facts.get("rail"):
        x0, x1, z0, z1, y, pitch = rail
        out["rail"] = [x0 / w, x1 / w, z0 / h, z1 / h, y, pitch]
    if stair := module.facts.get("stair"):
        x0, x1, *y = stair
        out["stair"] = [x0 / w, x1 / w, *y]
    if spot := module.facts.get("spot"):
        # where something may hang, and how large it is there when it has to fit.
        x, z, *room = spot
        out["spot"] = [x / w, z / h, *([room[0] / w, room[1] / h] if room else [0, 0])]
    if module.parts:
        # a slant lets the far edge fall, like an awning. below zero the right end climbs, like a stair.
        slant = module.facts.get("slant", 0)
        out["parts"] = [[x[0] / w, x[1] / w, z[0] / h, z[1] / h, *y, finishes.index(f), (own or [slant])[0] / h] for f, x, z, y, *own in module.parts]
    out["width"] = w
    return short(out)


# the shop windows of scene/modules/goods.py, in the order of its sheet, and the room behind each
# of them, see scene/modules/rooms.py.
gifts, wool, phones, saloon, cakes, gear = range(6)
goods = {
    "fruit": gifts, "greens": gifts, "cans": gear, "dresses": wool, "suits": wool, "bags": gifts, "books": gifts, "antiques": gifts,
    "cakes": cakes, "radios": phones, "plants": gifts, "cafe": saloon, "sale": wool, "care": phones, "furniture": gifts, "watches": phones,
}


def signs(names, group):
    """where the names of a group begin, and how many there are."""
    before = list(names)[: list(names).index(group)] if group else []
    return [sum(map(len, itertools.chain(*(names[g].values() for g in before)))), sum(map(len, names[group].values())) if group else 1]


def trades(names):
    """what stands in the window under each name, and the room behind it."""
    for group in names.values():
        for kind, list_ in group.items():
            yield from [list(goods).index(kind) + 16 * goods[kind] if kind in goods else 0] * len(list_)


def odds(share):
    """a share that falls between two sides of the dice, so that no rounding decides."""
    return round((round(share * 255) - 0.5) / 255, 4)


def hung(row, names):
    name, share = row.get("hang", (None, 0))
    return [names.index(name), odds(share)] if name else [-1, 0]


def book(table, names):
    """the styles and the streets with a number for every bay, and minus one for none."""

    def find(name):
        return names.index(name) if name else -1

    for style in table["style"].values():
        first, *second = style["front"]
        yield {
            "front": [find(first), find(second[0]) if second else find(first), odds(second[1]) if second else 0],
            **{k: find(style.get(k)) for k in ("middle", "side", "base", "cap")},
            "top": find(style["top"][0]),
            "coat": coats.index(style["coat"]),
            "glass": style.get("glass", 0.1),
            "edge": find(style.get("edge", style["top"][0])),
            "loose": int(style.get("loose", False)),
            "bay": style["bay"],
            "hang": hung(style, names),
        }


def beyond(table):
    """the styles of the houses around the survey, where only the size of a house is known."""
    styles, streets = list(table["style"]), list(table["streets"])
    for row in table.get("far", ()):
        style = table["style"][row["style"]]
        street = row.get("street", style.get("street", "home"))
        yield {
            "style": styles.index(row["style"]),
            "street": streets.index(street),
            "shops": streets.index(row.get("shops", style.get("shops", street))),
            "roof": crowns.index(row.get("roof", style.get("roof", "flat"))),
            "ends": int(row.get("ends", False)),
            "often": row["often"],
            # a town with houses of its own kind: its middle, and how far it goes. its roofs may stand on top of the walls.
            **({"near": row["near"]} if "near" in row else {}),
            **({"loft": 1} if style.get("loft") else {}),
            **{k: row.get(k, [0, 1e6]) for k in ("high", "wide", "over")},
            **{k: style[k] for k in ("floor", "ground", "dirt")},
            "crown": style["top"][1],
            **{k: [reflect(c) for c in row.get(k, style[k])] for k in ("walls", "trims", "accents", "roofs")},
        }


def restyle(folder, table, names):
    """write the rows of the styles again. the bays and their pictures stay."""
    file = folder / "deck/facades.json"
    data = json.loads(file.read_text())
    if names != [m["name"] for m in data["modules"]]:
        raise SystemExit("the styles name other bays than the sheets hold, so bake them all")
    data |= {"styles": list(book(table, names)), "far": list(beyond(table))}
    save(file, data)


def save(file, data):
    text = json.dumps(data, separators=(",", ":"))
    file.write_text(text.replace("},{", "},\n{") + "\n")


def matter(face, form):
    """the shares of trim, accent, glass and metal."""
    return np.dstack([face[..., :3], form[..., 3]])


def relief(face, form):
    """which way the surface turns, how high the sun must stand to reach it, and how much sky it sees."""
    # the shade comes from a few hundred rays, so it is grainy.
    sky = np.asarray(Image.fromarray(np.rint(face[..., 3]).astype(np.uint8)).filter(ImageFilter.MedianFilter(5)))
    both = np.dstack([form[..., :3], sky]).astype(float)
    half = both.reshape(len(both) // 2, 2, -1, 2, 4).mean((1, 3))
    half[..., 3] = np.rint(half[..., 3] / 4) * 4
    return np.rint(half).clip(0, 255)


def main(city, keep):
    folder = SCENE if city == "toronto" else SCENE / city
    table = Styles(folder).table
    names = list(dict.fromkeys(used(table)))
    if keep is None:
        return restyle(folder, table, names)
    made = {}
    for source in ("common", "america", city):
        if (SCENE / "modules" / f"{source}.py").exists():
            for make in importlib.import_module("modules." + source).modules:
                module = make()
                made[module.name] = module
    if missing := [n for n in names if n not in made]:
        raise SystemExit(f"nobody has built {missing}")
    keep.mkdir(parents=True, exist_ok=True)
    scene, materials, pictures = None, None, []
    for name in names:
        module = made[name]
        mark = hashlib.sha1(pickle.dumps((size, module.width, module.height, module.faces))).hexdigest()[:16]
        saved = keep / f"{name}-{mark}.npz"
        if not saved.exists():
            if scene is None:
                scene = bake.studio(size)
                materials = bake.materials()
            face, form = bake.bake(scene, module, materials)
            np.savez_compressed(saved, face=face, form=form)
        pictures.append(np.load(saved))
    out = SCENE.parent / "deck" if city == "toronto" else folder / "deck"
    out.mkdir(exist_ok=True)
    rows = -(-len(names) // columns)
    # what a spot is made of needs sharp edges. light and shade change slowly, so the
    # second sheet needs half the size.
    for kind, side, layer in (("face", size, matter), ("form", size // 2, relief)):
        sheet = np.zeros((rows * side, columns * side, 4), np.uint8)
        for i, picture in enumerate(pictures):
            y, x = i // columns * side, i % columns * side
            sheet[y : y + side, x : x + side] = layer(picture["face"], picture["form"])
        Image.fromarray(sheet).save(out / f"facade-{kind}.webp", lossless=True, exact=True, quality=80, method=5)
        print(kind, sheet.shape, (out / f"facade-{kind}.webp").stat().st_size)
    data = {
        "size": size,
        "columns": columns,
        "modules": [facts(made[n]) for n in names],
        "styles": list(book(table, names)),
        "streets": [
            {"wide": [names.index(n) for n in s["wide"]], "narrow": [names.index(n) for n in s["narrow"]]}
            | {"door": names.index(s["door"]), "single": int(s.get("single", False)), "hang": hung(s, names)}
            | {"names": signs(table["names"], s.get("names"))}
            for s in table["streets"].values()
        ],
        "far": list(beyond(table)),
        "trades": list(trades(table["names"])),
        "notes": signs(table["names"], "notes")[0],
        "boards": table.get("boards", []),
    }
    save(out / "facades.json", data)


if __name__ == "__main__":
    where = sys.argv[2] if len(sys.argv) > 2 else SCENE.parent / "artifacts/bays"
    main(sys.argv[1], None if where == "--styles" else Path(where))
