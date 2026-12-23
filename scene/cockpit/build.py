"""Build the flight deck of the Dash 8 in blender and bake the light that comes through its windows.

usage: python scene/cockpit/build.py [--out FOLDER] [--draft]
It writes cockpit.glb, with the labels as data, and the light cockpit-light.webp into deck/.
"""

import argparse
import json
import math
import os
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SHEET = 2048
LIGHT = 1024
MARGIN = 4


def linear(colour):
    return [
        (c / 255 / 12.92 if c < 11 else ((c / 255 + 0.055) / 1.055) ** 2.4)
        for c in colour
    ]


def turned(p):
    """From the axes of the game to the axes of blender."""
    return (p[0], -p[2], p[1])


def make(name, points, faces):
    import bpy

    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([turned(p) for p in points], [], faces)
    thing = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(thing)
    return thing


def activate(*things):
    import bpy

    bpy.ops.object.select_all(action="DESELECT")
    for thing in things:
        thing.select_set(True)
    bpy.context.view_layer.objects.active = things[0]


def lined(shape):
    """Cut the windows into the closed room, round their edges and add the walls to the shape."""
    import bmesh
    import bpy
    from mathutils import Vector
    from room import WALL, lining, panes
    from shapes import rounded

    points, faces = lining()
    walls = make("walls", points, faces)
    outside, inside = (bpy.data.materials.new(name) for name in ("outside", "inside"))
    for side in (outside, inside):
        walls.data.materials.append(side)
    work = bmesh.new()
    work.from_mesh(walls.data)
    bmesh.ops.recalc_face_normals(work, faces=work.faces)
    work.to_mesh(walls.data)
    # the walls grow outwards. what the modifier adds is the side that faces the room.
    thick = walls.modifiers.new("thick", "SOLIDIFY")
    thick.thickness, thick.offset, thick.material_offset, thick.material_offset_rim = (
        WALL,
        1,
        1,
        0,
    )
    for side in (-1, 1):
        for pane in panes(side):
            outline = rounded(pane, 0.05, 8)
            out = (pane[1] - pane[0]).cross(pane[2] - pane[0]).normalized() * 0.2
            n = len(outline)
            cutter = make("cutter", [p - out for p in outline] + [p + out for p in outline], [
                tuple(reversed(range(n))), tuple(range(n, 2 * n)), *((i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)),
            ])  # fmt: skip
            work = bmesh.new()
            work.from_mesh(cutter.data)
            bmesh.ops.recalc_face_normals(work, faces=work.faces)
            work.to_mesh(cutter.data)
            cutter.data.materials.append(inside)
            cut = walls.modifiers.new("cut", "BOOLEAN")
            cut.object, cut.operation, cut.solver, cut.material_mode = (
                cutter,
                "DIFFERENCE",
                "EXACT",
                "TRANSFER",
            )
    activate(walls)
    for modifier in list(walls.modifiers):
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    # nobody sees the outer side of the walls.
    work = bmesh.new()
    work.from_mesh(walls.data)
    bmesh.ops.delete(
        work, geom=[f for f in work.faces if f.material_index == 0], context="FACES"
    )
    work.to_mesh(walls.data)
    soft = walls.modifiers.new("soft", "BEVEL")
    soft.width, soft.segments, soft.limit_method, soft.angle_limit = (
        0.012,
        3,
        "ANGLE",
        math.radians(28),
    )
    bpy.ops.object.modifier_apply(modifier="soft")
    back = lambda p: Vector((p[0], p[2], -p[1]))
    spots = [back(v.co) for v in walls.data.vertices]
    for face in walls.data.polygons:
        middle, up = back(face.center), face.normal.z
        finish = (
            "liner"
            if middle.y > 0.312
            else (
                "frame"
                if middle.y > -0.405
                else "carpet" if abs(up) > 0.9 and middle.y < -1.1 else "wall"
            )
        )
        shape.add(
            [spots[i] for i in face.vertices],
            [tuple(range(len(face.vertices)))],
            finish,
        )


def packed(boards):
    """Give each board its place on the sheet, in rows from the tallest to the lowest."""
    x = y = MARGIN
    row = 0
    for board in sorted(boards, key=lambda b: -b.size[1] * b.density):
        wide, high = (
            math.ceil(size * 1000 * board.density) + MARGIN for size in board.size
        )
        if x + wide > SHEET:
            x, y, row = MARGIN, y + row, 0
        board.corner = x, y
        x, row = x + wide, max(row, high)
    return math.ceil((y + row + MARGIN) / 4) * 4


def texel(board, u, v):
    scale = 1000 * board.density
    u, v = (
        max(-size / 2, min(size / 2, place))
        for place, size in zip((u, v), board.size, strict=True)
    )
    return (
        board.corner[0] + (u + board.size[0] / 2) * scale,
        board.corner[1] + (board.size[1] / 2 - v) * scale,
    )


def labels(boards):
    """All paint in the order in which it dries: a colour, places on the sheet, and words with their height."""
    paint = []
    for board in boards:
        for colour, places, *words in board.paint:
            spots = [round(c, 1) for place in places for c in texel(board, *place)]
            if words:
                words = [round(words[0] * board.density, 1), words[1]]
            paint.append([colour, spots, *words])
    return paint


def assembled(shape, height):
    """One mesh with three maps: the labels, the light, and which finish and part a face has."""
    import bpy
    from shapes import FINISHES, PARTS, Board

    room = make("flight deck", shape.points, shape.faces)
    mesh = room.data
    ink, light, kind = (
        mesh.uv_layers.new(name=name) for name in ("ink", "light", "kind")
    )
    for name, (*colour, rough, metal) in FINISHES.items():
        paint = bpy.data.materials.new(name)
        paint.use_nodes = True
        look = next(n for n in paint.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        look.inputs["Base Color"].default_value = [*linear(colour), 1]
        (
            look.inputs["Roughness"].default_value,
            look.inputs["Metallic"].default_value,
        ) = (rough, 0)
        look.inputs["Specular IOR Level"].default_value = 0
        mesh.materials.append(paint)
    for face, (finish, part) in zip(mesh.polygons, shape.traits, strict=True):
        face.material_index, face.use_smooth = finish, True
        for loop in face.loop_indices:
            spot = shape.inks[mesh.loops[loop].vertex_index]
            if isinstance(spot[0], Board):
                x, y = texel(*spot)
                spot = x / SHEET, 1 - y / height
            ink.data[loop].uv = spot
            # the exporter turns the second number of every map around.
            kind.data[loop].uv = (finish + 0.5) / 32, 1 - (part + 0.5) / len(PARTS)
    activate(room)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(38))
    mesh.uv_layers.active = light
    light.active_render = True
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0016)
    bpy.ops.object.mode_set(mode="OBJECT")
    return room


def lit(room, path, draft):
    """Three bakes in one picture: the sky, the ground outside, and the lamps of the room."""
    import bpy
    import numpy

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    choice = bpy.context.preferences.addons["cycles"].preferences
    choice.compute_device_type = "METAL" if sys.platform == "darwin" else "NONE"
    choice.get_devices()
    for device in choice.devices:
        device.use = True
    scene.cycles.device = "GPU"
    scene.cycles.samples, scene.cycles.max_bounces, scene.cycles.diffuse_bounces = (
        64 if draft else 768,
        8,
        8,
    )
    scene.render.bake.margin = 6
    world = scene.world or bpy.data.worlds.new("world")
    scene.world, world.use_nodes = world, True
    nodes, links = world.node_tree.nodes, world.node_tree.links
    back = next(n for n in nodes if n.type == "BACKGROUND")
    back.inputs[0].default_value = (1, 1, 1, 1)
    way, split, above = (
        nodes.new("ShaderNode" + name) for name in ("TexCoord", "SeparateXYZ", "Math")
    )
    links.new(way.outputs["Generated"], split.inputs[0])
    links.new(split.outputs[2], above.inputs[0])
    links.new(above.outputs[0], back.inputs[1])
    size = LIGHT // 2 if draft else LIGHT
    picture = bpy.data.images.new("light", size, size, float_buffer=True, is_data=True)
    for paint in room.data.materials:
        spot = paint.node_tree.nodes.new("ShaderNodeTexImage")
        spot.image = picture
        paint.node_tree.nodes.active = spot
    result = numpy.ones((size * size, 4), numpy.float32)
    pixels = numpy.empty(size * size * 4, numpy.float32)
    for channel, (sign, glow) in enumerate(((1, 0), (-1, 0), (0, 1))):
        above.operation = (
            "MULTIPLY_ADD" if not sign else "GREATER_THAN" if sign > 0 else "LESS_THAN"
        )
        above.inputs[1].default_value = above.inputs[2].default_value = 0
        for paint in room.data.materials:
            look = next(n for n in paint.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
            strength = {"lamp": 26.0, "text": 0.5}.get(
                paint.name, 1.0 if paint.name.startswith("screen") else 0
            )
            look.inputs["Emission Color"].default_value = (1, 1, 1, 1)
            look.inputs["Emission Strength"].default_value = strength * glow
        activate(room)
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"})
        picture.pixels.foreach_get(pixels)
        result[:, channel] = pixels.reshape(-1, 4)[:, :3].mean(axis=1)
        print(
            "light",
            channel,
            "mean",
            result[:, channel].mean(),
            "most",
            result[:, channel].max(),
        )
    # the square root keeps the dark corners smooth in eight bits.
    result[:, :3] = numpy.sqrt(numpy.clip(result[:, :3], 0, 1))
    final = bpy.data.images.new("baked", size, size, is_data=True)
    final.pixels.foreach_set(result.ravel())
    final.file_format, final.filepath_raw = "WEBP", str(path)
    final.save(quality=92)


def glass():
    """The four panes, for the rain and the reflections. Their map counts metres along the glass."""
    from room import GLASS, panes
    from shapes import rounded

    points, faces, places = [], [], []
    for side in (-1, 1):
        for n, pane in enumerate(panes(side, GLASS)):
            outline = rounded(pane, 0.05, 8)
            along = (pane[1] - pane[0]).normalized()
            up = (pane[3] - pane[0]) - along * (pane[3] - pane[0]).dot(along)
            up.normalize()
            base = len(points)
            faces.append(
                tuple(range(base, base + len(outline)))
                if side > 0
                else tuple(reversed(range(base, base + len(outline))))
            )
            points += outline
            places += [
                (
                    (p - pane[0]).dot(along) + 2 * n + (4 if side > 0 else 0),
                    (p - pane[0]).dot(up),
                )
                for p in outline
            ]
    thing = make("glass", points, faces)
    layer = thing.data.uv_layers.new(name="ink")
    for loop in thing.data.loops:
        layer.data[loop.index].uv = (
            places[loop.vertex_index][0],
            1 - places[loop.vertex_index][1],
        )
    return thing


def exported(room, height, path):
    import bpy
    from room import panes, pivots
    from shapes import FINISHES, Board

    # the shader paints everything, so the file holds one plain material.
    room.data.materials.clear()
    room["paint"] = json.dumps(
        [
            [*(round(c, 4) for c in linear(colour)), rough, metal]
            for *colour, rough, metal in FINISHES.values()
        ]
    )
    room["pivots"] = json.dumps(
        [[[round(c, 4) for c in v] for v in pair] for pair in pivots()]
    )
    corners = [pane for side in (-1, 1) for pane in panes(side)]
    room["windows"] = json.dumps(
        [[[round(c, 4) for c in p] for p in pane] for pane in corners]
    )
    room["sheet"] = [SHEET, height]
    room["labels"] = json.dumps(labels(Board.sheet), separators=(",", ":"))
    activate(room, glass())
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        use_selection=True,
        export_meshopt_compression_enable=True,
        export_meshopt_extension="EXT_meshopt_compression",
        export_materials="NONE",
        export_extras=True,
        export_animations=False,
        export_yup=True,
    )


def build(out, draft):
    import bpy
    from room import furnish
    from shapes import Board

    bpy.ops.wm.read_factory_settings(use_empty=True)
    shape = furnish()
    lined(shape)
    for thing in list(bpy.data.objects):
        bpy.data.objects.remove(thing)
    height = packed(Board.sheet)
    room = assembled(shape, height)
    out.mkdir(exist_ok=True, parents=True)
    lit(room, out / "cockpit-light.webp", draft)
    print(
        "triangles",
        sum(len(f.vertices) - 2 for f in room.data.polygons),
        "sheet",
        SHEET,
        height,
    )
    return room, height


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT / "deck")
    parser.add_argument("--draft", action="store_true", help="a small, noisy bake")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    exported(*build(args.out, args.draft), args.out / "cockpit.glb")


if __name__ == "__main__":
    if "bpy" in sys.modules:
        sys.path.insert(0, str(HERE))
        main()
    else:
        blender = (
            os.environ.get("BLENDER")
            or shutil.which("blender")
            or "/Volumes/Exact/tools/blender/Blender.app/Contents/MacOS/Blender"
        )
        flags = [
            "--background",
            "--factory-startup",
            "--offline-mode",
            "--disable-autoexec",
            "--python-exit-code",
            "1",
        ]
        subprocess.run(
            [blender, *flags, "--python", __file__, "--", *sys.argv[1:]], check=True
        )
