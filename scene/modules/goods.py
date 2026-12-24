# /// script
# requires-python = "==3.13.*"
# dependencies = ["bpy==5.3.1", "numpy", "pillow"]
# ///
"""what stands behind the glass of a shop: sixteen windows, photographed from the street.

usage: uv run scene/modules/goods.py <folder that keeps the downloads>
the fruit, the cakes, the vases, the clocks and the plants are models from poly haven
(cc0). the mannequins, the shelves, the boxes and the books are made here. x runs along
the window, y into the shop and z up, in metres. a window is 3.2 wide and 3 high.
"""

import itertools
import json
import math
import random
import sys
import tempfile
import urllib.request
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image, ImageDraw

wide, high, size, foot = 3.2, 3.0, 512, 0.44
api = "https://api.polyhaven.com/files/"


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "open-city-streets"}), timeout=120) as answer:
        return answer.read()


class Store:
    """the models and the materials that the windows share."""

    def __init__(self, keep):
        self.keep, self.models, self.paints = keep, {}, {}

    def model(self, name):
        if name in self.models:
            return self.models[name]
        folder = self.keep / name
        file = folder / f"{name}_1k.gltf"
        if not file.exists():
            entry = json.loads(get(api + name))["gltf"]["1k"]["gltf"]
            for path, part in entry["include"].items():
                (folder / path).parent.mkdir(parents=True, exist_ok=True)
                (folder / path).write_bytes(get(part["url"]))
            file.write_bytes(get(entry["url"]))
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(file))
        bpy.context.view_layer.update()
        found = [o for o in bpy.data.objects if o not in before]
        group = bpy.data.collections.new(name)
        corners = [o.matrix_world @ Vector(c) for o in found if o.type == "MESH" for c in o.bound_box]
        for item in found:
            for owner in item.users_collection:
                owner.objects.unlink(item)
            group.objects.link(item)
        low, top = (Vector(f(c[k] for c in corners) for k in range(3)) for f in (min, max))
        self.models[name] = group, low, top
        return self.models[name]

    def paint(self, colour, rough=0.6, glow=0.0, metal=0.0, picture=None):
        key = (colour, rough, glow, metal, picture and picture.name)
        if key not in self.paints:
            material = bpy.data.materials.new(str(key)[:60])
            tree = material.node_tree
            face = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
            tint = [((c / 255) ** 2.2) for c in bytes.fromhex(colour)] + [1]
            face.inputs["Base Color"].default_value = tint
            face.inputs["Roughness"].default_value, face.inputs["Metallic"].default_value = rough, metal
            if picture:
                image = tree.nodes.new("ShaderNodeTexImage")
                image.image = picture
                tree.links.new(image.outputs["Color"], face.inputs["Base Color"])
                if glow:
                    tree.links.new(image.outputs["Color"], face.inputs["Emission Color"])
            elif glow:
                face.inputs["Emission Color"].default_value = tint
            face.inputs["Emission Strength"].default_value = glow
            self.paints[key] = material
        return self.paints[key]


class Window:
    def __init__(self, store, seed):
        self.store, self.dice = store, random.Random(seed)
        self.items = bpy.data.collections.new("window")
        bpy.context.scene.collection.children.link(self.items)

    def put(self, name, x, y, z, tall=None, turn=0.0, lean=0.0, across=None):
        """a model with its feet on the spot, scaled to a height or a width."""
        group, low, top = self.store.model(name)
        scale = tall / (top.z - low.z) if tall else across / (top.x - low.x) if across else 1
        item = bpy.data.objects.new(name, None)
        item.instance_type, item.instance_collection = "COLLECTION", group
        middle = Vector(((low.x + top.x) / 2, (low.y + top.y) / 2, low.z))
        item.matrix_world = (
            Matrix.Translation((x, y, z)) @ Matrix.Rotation(lean, 4, "X") @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Scale(scale, 4) @ Matrix.Translation(-middle)
        )
        self.items.objects.link(item)
        return (top - low) * scale

    def mesh(self, points, faces, paint, smooth=False, spots=None):
        mesh = bpy.data.meshes.new("part")
        mesh.from_pydata(points, [], faces)
        mesh.materials.append(paint)
        if smooth:
            mesh.shade_smooth()
        if spots:
            layer = mesh.uv_layers.new()
            for i, spot in enumerate(spots):
                layer.data[i].uv = spot
        item = bpy.data.objects.new("part", mesh)
        self.items.objects.link(item)
        return item

    def box(self, x, y, z, paint, turn=0.0, cell=None):
        """a box between two corners. a cell of the printed sheet covers its front."""
        c = [(a, b, d) for d in z for b in y for a in x]
        faces = [(0, 1, 5, 4), (1, 3, 7, 5), (3, 2, 6, 7), (2, 0, 4, 6), (4, 5, 7, 6), (2, 3, 1, 0)]
        spots = None
        if cell is not None:
            u, v = cell % 8 / 8, cell // 8 / 8
            spots = [(u + a / 8.2, v + b / 8.2) for _ in faces for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))]
        item = self.mesh(c, faces, paint, spots=spots)
        if turn:
            middle = Matrix.Translation((sum(x) / 2, sum(y) / 2, 0))
            item.matrix_world = middle @ Matrix.Rotation(turn, 4, "Z") @ middle.inverted()
        return item

    def loft(self, rings, paint, sides=28):
        """a skin over ellipses: (x, y, z, half width, half depth, folds)."""
        points, faces = [], []
        for x, y, z, a, b, folds in rings:
            for i in range(sides * 2):
                t = math.tau * i / (sides * 2)
                k = 1 + folds * math.sin(t * 11 + z * 3)
                points.append((x + a * k * math.cos(t), y + b * k * math.sin(t), z))
        n = sides * 2
        for r in range(len(rings) - 1):
            faces += [(r * n + i, r * n + (i + 1) % n, (r + 1) * n + (i + 1) % n, (r + 1) * n + i) for i in range(n)]
        faces += [tuple(range(n))[::-1], tuple(range(len(points) - n, len(points)))]
        return self.mesh(points, faces, paint, smooth=True)

    def limb(self, joints, paint):
        """a round arm or leg through its joints: (x, y, z, radius)."""
        points, faces, n = [], [], 16
        for x, y, z, r in joints:
            points += [(x + r * math.cos(math.tau * i / n), y + r * math.sin(math.tau * i / n), z) for i in range(n)]
        for k in range(len(joints) - 1):
            faces += [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for i in range(n)]
        self.mesh(points, faces, paint, smooth=True)

    def plinth(self, colour="d8d2c6", x=(0, wide), y=(0.0, 1.0), top=foot):
        self.box(x, y, (0, top), self.store.paint(colour, 0.7))

    def shelves(self, levels, x=(0.06, 3.14), y=(0.5, 0.85), colour="c9c4ba", back=None):
        paint = self.store.paint(colour, 0.5)
        for z in levels:
            self.box(x, y, (z - 0.03, z), paint)
        for a in (*x, (x[0] + x[1]) / 2):
            self.box((a - 0.015, a + 0.015), y, (foot, levels[-1] + 0.4), paint)
        if back:
            self.box(x, (y[1], y[1] + 0.02), (foot, levels[-1] + 0.4), self.store.paint(back, 0.8))


def printed(kind):
    """sixty-four packages, spines of books or posters on one sheet."""
    dice, s = random.Random(kind), 128
    sheet = Image.new("RGB", (s * 8, s * 8))
    draw = ImageDraw.Draw(sheet)
    inks = ["b3202a", "1f4e8c", "2f7d3a", "e2a92b", "f0ece2", "d9d4c6", "23262b", "7a2f6b", "d8682a", "2a8f9a", "efc9b8", "8a5a34"]
    if kind == "care":
        inks = ["f4f6f4", "e9f0ee", "d7e8ea", "2f8f6a", "f7f3ea", "3a7fb5", "e8b7c4", "f2f2ee"]
    for i in range(64):
        x, y = i % 8 * s, i // 8 * s
        ground, *rest = ("#" + c for c in dice.sample(inks, 4))
        draw.rectangle((x, y, x + s, y + s), fill=ground)
        if kind == "books":
            for at in (0.08, 0.16, 0.78, 0.9):
                draw.rectangle((x, y + s * at, x + s, y + s * (at + 0.03)), fill=rest[0])
            draw.rectangle((x + s * 0.3, y + s * 0.26, x + s * 0.7, y + s * dice.uniform(0.5, 0.72)), fill=rest[1])
            continue
        band = dice.uniform(0.3, 0.6)
        draw.rectangle((x, y + s * band, x + s, y + s * (band + dice.uniform(0.12, 0.35))), fill=rest[0])
        if dice.random() < 0.6:
            r, cx, cy = s * dice.uniform(0.12, 0.26), x + s * dice.uniform(0.35, 0.65), y + s * dice.uniform(0.25, 0.7)
            draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=rest[1])
        for k in range(dice.randrange(2, 5)):
            a, b = x + s * 0.12, y + s * (0.08 + 0.09 * k)
            draw.rectangle((a, b, a + s * dice.uniform(0.3, 0.75), b + s * 0.04), fill=rest[2])
    path = Path(tempfile.gettempdir()) / f"printed-{kind}.png"
    sheet.save(path)
    return bpy.data.images.load(str(path))


def fruit(w, kinds=("food_apple_01", "food_avocado_01", "lemon", "food_pomegranate_01", "food_kiwi_01", "food_apple_01", "lemon", "food_pears_asian_01")):
    # sloping crates, step after step, as in front of every grocer.
    wood, green = w.store.paint("9a6b3f", 0.8), w.store.paint("2f5d34", 0.8)
    w.plinth("4a5a44", y=(0.5, 1.1))
    for row in range(4):
        for i in range(4):
            x, y, z = 0.02 + i * 0.795, 0.05 + row * 0.3, foot + 0.02 + row * 0.33
            w.box((x, x + 0.77), (y, y + 0.03), (z - 0.02, z + 0.09), wood if (row + i) % 3 else green)
            w.box((x, x + 0.77), (y + 0.02, y + 0.45), (z - 0.05, z), wood)
            for a in (x, x + 0.755):
                w.box((a, a + 0.015), (y, y + 0.42), (z - 0.02, z + 0.26), wood)
            kind = kinds[(row * 3 + i * 5 + row // 2) % len(kinds)]
            across = 0.066 if "kiwi" in kind else 0.085
            for b in range(5):
                for a in range(int(0.72 / across)):
                    w.put(kind, x + 0.05 + a * across + w.dice.uniform(-0.01, 0.01), y + 0.06 + b * 0.075, z + 0.02 + b * 0.05 + w.dice.uniform(0, 0.02),
                          across=across * 1.06, turn=w.dice.uniform(0, 6.3), lean=w.dice.uniform(-0.5, 0.5))
            card = w.store.paint("f2ead0", 0.8)
            if w.dice.random() < 0.6:
                w.box((x + 0.3, x + 0.46), (y + 0.2, y + 0.21), (z + 0.2, z + 0.32), card)


def greens(w):
    fruit(w, ("yellow_onion", "food_avocado_01", "sweet_potato", "food_apple_01", "food_kiwi_01", "yellow_onion", "food_pomegranate_01", "lemon"))
    for i in range(5):
        w.put("bananas", 0.35 + i * 0.62, 0.5, 1.95 + w.dice.uniform(-0.05, 0.1), tall=0.3, turn=w.dice.uniform(0, 6), lean=0.4)


def boxes(w, sheet, levels, sizes, y=0.5, gaps=0.12):
    paint = w.store.paint("ffffff", 0.45, picture=sheet)
    for z in levels:
        x = 0.1
        while x < 3.0:
            a, h, cell = w.dice.uniform(*sizes[0]), w.dice.uniform(*sizes[1]), w.dice.randrange(64)
            for _ in range(w.dice.randrange(2, 6)):
                if x + a > 3.1:
                    break
                w.box((x, x + a * 0.96), (y + 0.02, y + 0.2), (z, z + h), paint, cell=cell)
                x += a
            x += w.dice.uniform(0, gaps)


def cans(w):
    w.plinth("b9b2a4")
    levels = [foot + 0.02 + 0.42 * i for i in range(5)]
    w.shelves(levels, back="d8d4ca")
    boxes(w, printed("food"), levels[1::2], ((0.1, 0.2), (0.16, 0.34)))
    for z in levels[::2]:
        x = 0.16
        while x < 3.0:
            name = w.dice.choice(["russian_food_cans_01", "long_life_food", "wine_bottles_01", "plastic_bottle_gallon"])
            x += w.put(name, x + 0.1, 0.62, z, tall=0.3 if "wine" in name or "gallon" in name else 0.2).x * 0.6 + 0.08


def body(w, x, y, skin, z=foot):
    w.loft([(x, y, z + h, a, b, 0) for h, a, b in (
        (1.40, 0.19, 0.09), (1.455, 0.11, 0.07), (1.49, 0.055, 0.055), (1.555, 0.05, 0.052), (1.575, 0.058, 0.072), (1.62, 0.072, 0.09),
        (1.69, 0.078, 0.1), (1.75, 0.07, 0.09), (1.785, 0.045, 0.058), (1.80, 0.01, 0.015))], skin)


def arms(w, x, y, cloth, skin, z=foot, bend=0.0):
    for s in (-1, 1):
        w.limb([(x + s * 0.185, y, z + 1.41, 0.05), (x + s * 0.235, y, z + 1.3, 0.052), (x + s * 0.27, y + 0.02, z + 1.1, 0.044), (x + s * 0.26, y - 0.05 - bend, z + 0.88, 0.036)], cloth)
        w.limb([(x + s * 0.26, y - 0.05 - bend, z + 0.88, 0.024), (x + s * 0.25, y - 0.09 - bend, z + 0.74, 0.03), (x + s * 0.25, y - 0.1 - bend, z + 0.7, 0.012)], skin)


def dresses(w):
    skin, black = w.store.paint("e8e0d4", 0.35), w.store.paint("1c1b1e", 0.4)
    w.plinth("cfc7b8")
    for i, (colour, hem, flare) in enumerate((("8e1f2f", 0.35, 0.3), ("1d2a4a", 0.72, 0.2), ("d9b65c", 0.12, 0.36))):
        x, y = 0.55 + i * 1.05, 0.45 + 0.12 * (i % 2)
        cloth = w.store.paint(colour, 0.75)
        body(w, x, y, skin)
        arms(w, x, y, skin if i != 1 else cloth, skin)
        w.loft([(x, y, foot + h, a, b, f) for h, a, b, f in (
            (hem, flare, flare * 0.75, 0.07), ((hem + 0.95) / 2, (flare + 0.2) / 2, (flare + 0.2) * 0.38, 0.05), (0.95, 0.182, 0.135, 0.015),
            (1.08, 0.135, 0.105, 0), (1.25, 0.172, 0.125, 0), (1.38, 0.17, 0.1, 0), (1.42, 0.12, 0.08, 0))], cloth)
        for s in (-1, 1):
            w.limb([(x + s * 0.07, y, foot + hem, 0.05), (x + s * 0.07, y, foot + 0.12, 0.034), (x + s * 0.07, y - 0.03, foot, 0.04)], skin if hem > 0.2 else black)


def suits(w):
    skin, white = w.store.paint("3a3634", 0.4), w.store.paint("eceae4", 0.7)
    w.plinth("8a7a66")
    for i, (coat, legs) in enumerate((("23293a", "23293a"), ("6d5a44", "2b2a2c"), ("3b4a3c", "8c7d66"))):
        x, y = 0.5 + i * 0.85, 0.5
        cloth, dark = w.store.paint(coat, 0.85), w.store.paint(legs, 0.85)
        body(w, x, y, skin)
        arms(w, x, y, cloth, skin)
        w.loft([(x, y, foot + h, a, b, f) for h, a, b, f in ((0.78, 0.205, 0.15, 0.01), (1.05, 0.18, 0.135, 0), (1.25, 0.2, 0.14, 0), (1.4, 0.215, 0.11, 0), (1.455, 0.12, 0.08, 0))], cloth)
        w.box((x - 0.035, x + 0.035), (y - 0.145, y - 0.12), (foot + 1.12, foot + 1.43), white)
        for s in (-1, 1):
            w.limb([(x + s * 0.09, y, foot + 0.86, 0.1), (x + s * 0.1, y, foot + 0.45, 0.075), (x + s * 0.1, y, foot + 0.05, 0.065)], dark)
            w.box((x + s * 0.1 - 0.05, x + s * 0.1 + 0.05), (y - 0.18, y + 0.08), (foot, foot + 0.07), w.store.paint("2a1c14", 0.3))
    folded = [w.store.paint(c, 0.9) for c in ("7b2b2b", "d9d2c2", "2f4560", "9aa08f", "c79a4b", "303236")]
    for k in range(4):
        z = foot + 0.05 + k * 0.42
        w.box((2.42, 3.16), (0.4, 0.8), (z - 0.03, z), w.store.paint("c9b48c", 0.6))
        for j in range(2):
            for n in range(w.dice.randrange(3, 6)):
                w.box((2.46 + j * 0.36, 2.77 + j * 0.36), (0.45, 0.75), (z + n * 0.05, z + n * 0.05 + 0.045), w.dice.choice(folded))


def bags(w):
    w.plinth("e4dccd")
    levels = [foot + 0.02, foot + 0.55, foot + 1.08, foot + 1.6]
    w.shelves(levels, colour="b08a5a", back="efe9dc")
    for z in levels:
        x = 0.28
        while x < 3.0:
            a, h = w.dice.uniform(0.24, 0.36), w.dice.uniform(0.18, 0.27)
            leather = w.store.paint(w.dice.choice(["7a3b22", "1d1a1c", "b3202a", "c79a6b", "31504a", "d9c7a4", "8c2f4a"]), 0.35)
            w.loft([(x, 0.62, z + t * h, a / 2 * k, 0.06 * k, 0) for t, k in ((0, 0.96), (0.1, 1), (0.8, 0.9), (1, 0.8))], leather, 12)
            grip = [(x + a * 0.26 * math.cos(math.pi * t / 8), 0.62, z + h + 0.13 * math.sin(math.pi * t / 8)) for t in range(9)]
            for p, q in itertools.pairwise(grip):
                d, r = Vector(q) - Vector(p), 0.009
                side = Vector((-d.z, 0, d.x)).normalized() * r
                edge = [Vector(p) - side, Vector(p) + side, Vector(q) + side, Vector(q) - side]
                w.mesh([tuple(v) for v in edge], [(0, 1, 2, 3)], leather)
            x += a + w.dice.uniform(0.1, 0.22)


def books(w):
    w.plinth("6b4a30")
    levels = [foot + 0.02 + 0.4 * i for i in range(5)]
    w.shelves(levels, colour="7a5434", back="5a3c26")
    paint = w.store.paint("ffffff", 0.7, picture=printed("books"))
    for z in levels:
        x = 0.1
        while x < 3.08:
            a, h = w.dice.uniform(0.018, 0.05), w.dice.uniform(0.2, 0.32)
            if w.dice.random() < 0.06:
                # one shows its cover.
                a, h = 0.2, 0.28
            w.box((x, min(3.1, x + a)), (0.54, 0.74), (z, z + h), paint, cell=w.dice.randrange(64))
            x += a + (0.002 if w.dice.random() < 0.95 else 0.08)
    for i in range(3):
        w.put("book_encyclopedia_set_01", 0.5 + i * 1.05, 0.25, foot, across=0.45)


def antiques(w):
    w.plinth("4a2f28")
    w.shelves([foot + 0.95, foot + 1.6], x=(0.1, 3.1), colour="5a3a2a")
    row = ["antique_ceramic_vase_01", "ceramic_vase_02", "brass_vase_01", "mantel_clock_01", "ceramic_vase_03", "brass_vase_03", "wooden_lantern_01", "ceramic_vase_01", "brass_vase_02", "vintage_oil_lamp", "ceramic_vase_04", "brass_goblets"]
    for k, z in enumerate((foot + 0.95, foot + 1.6)):
        for i in range(6):
            w.put(row[(k * 6 + i) % 12], 0.36 + i * 0.5, 0.67, z, tall=w.dice.uniform(0.28, 0.46))
    w.put("modern_arm_chair_01", 0.65, 0.4, foot, tall=0.82, turn=0.3)
    w.put("vintage_suitcase", 1.55, 0.35, foot, across=0.62)
    w.put("mantel_clock_01", 1.55, 0.35, foot + 0.24, tall=0.34)
    w.put("antique_ceramic_vase_01", 2.25, 0.35, foot, tall=0.62)
    w.put("fancy_picture_frame_01", 2.8, 0.4, foot, tall=0.66)
    w.put("lantern_chandelier_01", 1.6, 0.5, 2.35, tall=0.6)


def cakes(w):
    glass = w.store.paint("e9e4da", 0.25)
    w.plinth("7a4b32", y=(0.2, 1.0))
    for k, z in enumerate((foot + 0.02, foot + 0.38, foot + 0.74)):
        w.box((0.04, 3.16), (0.12 + k * 0.22, 0.55 + k * 0.22), (z - 0.03, z), glass)
        x = 0.24
        while x < 3.0:
            name = ("croissant", "strawberry_chocolate_cake", "carrot_cake", "hamburger_buns")[(int(x * 1.1) + k) % 4]
            across = {"croissant": 0.19, "strawberry_chocolate_cake": 0.26, "carrot_cake": 0.28, "hamburger_buns": 0.26}[name]
            for b in range(2 if name == "croissant" else 1):
                w.put(name, x + b * 0.03, 0.24 + k * 0.22 + b * 0.16, z + b * 0.03, across=across, turn=w.dice.uniform(-0.5, 0.5))
            x += across + 0.05
    for i in range(3):
        w.put("modern_ceiling_lamp_01", 0.6 + i, 0.6, 2.3, tall=0.6)
    w.put("tea_set_01", 1.6, 0.85, foot + 1.12, across=0.6)


def radios(w):
    w.plinth("2b2e33")
    w.shelves([foot + 0.72, foot + 1.36], colour="3a3d42", back="4a4d52")
    dice, tiny = w.dice, 48
    for i, (x, z, a) in enumerate(((0.16, foot + 0.02, 0.92), (1.14, foot + 0.02, 0.92), (2.12, foot + 0.02, 0.92), (0.2, foot + 1.38, 0.8), (2.2, foot + 1.38, 0.8))):
        # a screen with a landscape, blue above and green below.
        sky = np.linspace(0, 1, tiny)[:, None, None] * np.array([0.12, 0.26, 0.42]) + (1 - np.linspace(0, 1, tiny))[:, None, None] * np.array([0.55, 0.42 - 0.05 * i, 0.3])
        shot = np.repeat(sky, tiny, 1)
        for c in range(tiny):
            shot[: int(tiny * (0.3 + 0.12 * math.sin(c * 0.2 + i) + 0.05 * math.sin(c * 0.9))), c] = (0.05, 0.16 + 0.05 * i, 0.08)
        image = bpy.data.images.new(f"screen{i}", tiny, tiny)
        image.pixels.foreach_set(np.dstack([shot, np.ones((tiny, tiny))]).astype(np.float32).ravel())
        image.update()
        h = a * 0.6
        w.box((x, x + a), (0.42, 0.46), (z, z + h), w.store.paint("101214", 0.3))
        w.mesh([(x + 0.02, 0.415, z + 0.02), (x + a - 0.02, 0.415, z + 0.02), (x + a - 0.02, 0.415, z + h - 0.02), (x + 0.02, 0.415, z + h - 0.02)],
               [(0, 1, 2, 3)], w.store.paint("ffffff", 0.4, 0.9, picture=image), spots=[(0, 0), (1, 0), (1, 1), (0, 1)])
    for i, name in enumerate(("boombox", "cassette_player", "Television_01", "classic_laptop", "Camera_01", "alarm_clock_01", "portable_cassette_player")):
        w.put(name, 0.35 + i * 0.42, 0.66, foot + 0.72, tall=dice.uniform(0.22, 0.34))
    boxes(w, printed("wares"), [foot + 1.36], ((0.14, 0.24), (0.2, 0.36)), gaps=0.4)


def plants(w):
    w.plinth("5b5f52", y=(0.45, 1.0), top=foot + 0.3)
    w.plinth("7a6a55", y=(0.0, 0.45))
    names = ["potted_plant_01", "potted_plant_02", "potted_plant_04", "calathea_orbifolia_01", "anthurium_botany_01", "pachira_aquatica_01"]
    for i in range(6):
        w.put(names[i], 0.3 + i * 0.53, 0.7, foot + 0.3, tall=w.dice.uniform(0.75, 1.35), turn=w.dice.uniform(0, 6))
    for i in range(8):
        name = w.dice.choice(["flower_gazania", "flower_empodium", "potted_plant_04", "anthurium_botany_01"])
        x = 0.22 + i * 0.4
        w.loft([(x, 0.24, foot + z, r, r, 0) for z, r in ((0, 0.075), (0.16, 0.1), (0.165, 0.09))], w.store.paint(w.dice.choice(["a5573a", "d8d2c4", "7a8f8a"]), 0.8), 12)
        w.put(name, x, 0.24, foot + 0.14, tall=0.32, turn=w.dice.uniform(0, 6))


def cafe(w):
    w.plinth("7d6248", top=foot - 0.3, y=(0, 1.3))
    for i in range(2):
        x = 0.85 + i * 1.5
        w.put("gallinera_table", x, 0.6, foot - 0.3, tall=0.74)
        w.put("gallinera_chair", x - 0.52, 0.62, foot - 0.3, tall=0.9, turn=math.pi / 2)
        w.put("gallinera_chair", x + 0.52, 0.62, foot - 0.3, tall=0.9, turn=-math.pi / 2)
        w.put("tea_set_01", x, 0.5, foot + 0.44, across=0.36)
        w.put("modern_ceiling_lamp_01", x, 0.6, 2.05, tall=0.75)
    w.put("potted_plant_01", 1.6, 0.9, foot - 0.3, tall=1.4)


def sale(w):
    # paper on the glass. the number needs no language.
    from PIL import ImageFont

    for i, (x, z, a, h, ground, text) in enumerate(((0.2, 0.9, 1.05, 1.45, "#b5161d", "-50%"), (1.42, 1.15, 0.8, 1.1, "#e9e4d6", "-30%"), (2.36, 0.75, 0.72, 1.6, "#17181c", "-70%"))):
        s = 512
        paper = Image.new("RGB", (int(s * a / h), s), ground)
        draw = ImageDraw.Draw(paper)
        ink = "#b5161d" if ground == "#e9e4d6" else "#f6f1e4"
        font = ImageFont.load_default(size=paper.width * 0.36)
        draw.text((paper.width / 2, s * 0.42), text, ink, font, anchor="mm")
        for k in range(3):
            draw.rectangle((paper.width * 0.2, s * (0.66 + k * 0.06), paper.width * (0.8 - k * 0.12), s * (0.68 + k * 0.06)), fill=ink)
        draw.rectangle((paper.width * 0.06, s * 0.04, paper.width * 0.94, s * 0.96), outline=ink, width=5)
        path = Path(tempfile.gettempdir()) / f"sale{i}.png"
        paper.save(path)
        w.mesh([(x, 0.01, z), (x + a, 0.01, z), (x + a, 0.01, z + h), (x, 0.01, z + h)], [(0, 1, 2, 3)],
               w.store.paint("ffffff", 0.8, picture=bpy.data.images.load(str(path))), spots=[(0, 0), (1, 0), (1, 1), (0, 1)])


def care(w):
    w.plinth("e9ece9")
    levels = [foot + 0.02 + 0.36 * i for i in range(6)]
    w.shelves(levels, colour="eef0ee", back="f4f6f4")
    boxes(w, printed("care"), levels, ((0.05, 0.13), (0.1, 0.27)), gaps=0.05)


def furniture(w):
    w.plinth("b7a48a", y=(0, 1.4), top=foot - 0.25)
    z = foot - 0.25
    w.put("modern_arm_chair_01", 0.65, 0.6, z, tall=0.86, turn=0.5)
    w.put("sofa_02", 2.15, 0.8, z, across=1.75)
    w.put("coffee_table_round_01", 1.35, 0.35, z, tall=0.42)
    w.put("ceramic_vase_02", 1.35, 0.35, z + 0.42, tall=0.32)
    w.put("throw_pillows_01", 2.2, 0.6, z + 0.42, across=0.9)
    w.put("hanging_picture_frame_01", 2.2, 1.0, 1.5, tall=0.7)
    w.put("Chandelier_01", 1.2, 0.6, 2.1, tall=0.8)


def watches(w):
    w.plinth("1f2430")
    velvet, gold, steel = w.store.paint("2b3350", 0.95), w.store.paint("d8a94a", 0.25, metal=1.0), w.store.paint("cfd2d6", 0.2, metal=1.0)
    for k in range(3):
        w.box((0.05, 3.15), (0.2 + k * 0.25, 0.6 + k * 0.25), (foot, foot + 0.2 + k * 0.28), velvet)
        for i in range(14):
            x, y, z = 0.2 + i * 0.215, 0.27 + k * 0.25, foot + 0.2 + k * 0.28
            w.loft([(x, y, z, 0.05, 0.03, 0), (x, y, z + 0.1, 0.035, 0.022, 0), (x, y, z + 0.13, 0.02, 0.015, 0)], w.store.paint("e9e2d2", 0.8), 10)
            metal = gold if w.dice.random() < 0.6 else steel
            w.loft([(x, y, z + 0.04 + t, 0.052 - t * 0.2, 0.034 - t * 0.2, 0) for t in (0, 0.02, 0.028)], metal, 10)
            w.loft([(x, y - 0.03, z + 0.06, 0.018, 0.006, 0), (x, y - 0.034, z + 0.08, 0.018, 0.006, 0)], metal, 10)
    for i, name in enumerate(("mantel_clock_01", "pocket_watch", "vintage_grandfather_clock_01", "mantel_clock_01")):
        w.put(name, 0.45 + i * 0.77, 0.95, foot + 0.76, tall=0.4 if "grand" not in name else 1.3)


windows = [fruit, greens, cans, dresses, suits, bags, books, antiques, cakes, radios, plants, cafe, sale, care, furniture, watches]


def studio():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for device in prefs.devices:
        device.use = device.type == "METAL"
    scene.cycles.device, scene.cycles.samples, scene.cycles.use_denoising = "GPU", 96, True
    scene.render.resolution_x = scene.render.resolution_y = size * 2
    scene.render.pixel_aspect_x = wide / high
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.world = bpy.data.worlds.new("even light")
    sky = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
    sky.inputs[0].default_value, sky.inputs[1].default_value = (1, 1, 1, 1), 0.55
    lamp = bpy.data.lights.new("strip", "AREA")
    lamp.shape, lamp.size, lamp.size_y, lamp.energy = "RECTANGLE", 3.0, 0.5, 60
    strip = bpy.data.objects.new("strip", lamp)
    strip.location, strip.rotation_euler = (wide / 2, -0.5, 3.3), (0.45, 0, 0)
    scene.collection.objects.link(strip)
    view = bpy.data.cameras.new("street")
    view.type, view.ortho_scale = "ORTHO", wide
    camera = bpy.data.objects.new("street", view)
    camera.location, camera.rotation_euler = (wide / 2, -8, high / 2), (math.pi / 2, 0, 0)
    scene.collection.objects.link(camera)
    scene.camera = camera
    return scene


def photograph(scene):
    with tempfile.TemporaryDirectory() as folder:
        scene.render.filepath = str(Path(folder) / "out.exr")
        bpy.ops.render.render(write_still=True)
        image = bpy.data.images.load(scene.render.filepath)
        data = np.empty(size * size * 16, np.float32)
        image.pixels.foreach_get(data)
        bpy.data.images.remove(image)
    # already multiplied with the cover, so that the edges stay clean when it shrinks.
    data = data.reshape(size, 2, size, 2, 4).mean((1, 3))
    data[:, :, :3] = np.sqrt(np.clip(data[:, :, :3], 0, 1))
    return np.rint(np.clip(data, 0, 1) * 255).astype(np.uint8)


def main(keep, names):
    scene = studio()
    store = Store(keep)
    folder = keep / "windows"
    folder.mkdir(parents=True, exist_ok=True)
    for i, make in enumerate(windows):
        if names and make.__name__ not in names and (folder / f"{make.__name__}.npy").exists():
            continue
        window = Window(store, i)
        make(window)
        np.save(folder / f"{make.__name__}.npy", photograph(scene))
        bpy.data.collections.remove(window.items)
        print(make.__name__, flush=True)
    pictures = [np.load(folder / f"{make.__name__}.npy") for make in windows]
    sheet = np.vstack([np.hstack(pictures[i : i + 4]) for i in range(0, len(pictures), 4)])
    out = Path(__file__).resolve().parents[2] / "deck/materials/goods.webp"
    Image.fromarray(sheet).save(out, quality=84, alpha_quality=80, method=6, exact=True)
    print(sheet.shape, out.stat().st_size)


if __name__ == "__main__":
    main(Path(sys.argv[1]), sys.argv[2:])
