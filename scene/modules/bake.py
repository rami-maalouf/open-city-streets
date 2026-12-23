"""photograph a module from the front, and keep what the city needs of it.

one picture holds the share of trim, accent and glass and how much sky a spot sees.
the other holds the direction of the surface, the height of the sun above which
something overhead shades it, and the share of metal.
"""

import tempfile
from pathlib import Path

import bpy
import numpy as np

from .kit import finishes

passes = ("finish", "light", "normal")


def shade(kind, finish):
    """a material that glows with a measurement instead of a colour."""
    material = bpy.data.materials.new(f"{kind} {finish}")
    tree = material.node_tree
    tree.nodes.clear()
    glow = tree.nodes.new("ShaderNodeEmission")
    out = tree.nodes.new("ShaderNodeOutputMaterial")
    tree.links.new(glow.outputs[0], out.inputs["Surface"])
    if kind == "finish":
        glow.inputs["Color"].default_value = [float(finish == f) for f in ("trim", "accent", "glass")] + [1]
    elif kind == "normal":
        spot = tree.nodes.new("ShaderNodeNewGeometry")
        tree.links.new(spot.outputs["Normal"], glow.inputs["Color"])
    else:
        spot = tree.nodes.new("ShaderNodeNewGeometry")
        parts = tree.nodes.new("ShaderNodeSeparateXYZ")
        sky = tree.nodes.new("ShaderNodeAmbientOcclusion")
        sky.samples, sky.inputs["Distance"].default_value = 12, 2.2
        join = tree.nodes.new("ShaderNodeCombineXYZ")
        tree.links.new(spot.outputs["Position"], parts.inputs[0])
        tree.links.new(sky.outputs["AO"], join.inputs[0])
        tree.links.new(parts.outputs["Y"], join.inputs[1])
        join.inputs[2].default_value = float(finish == "metal")
        tree.links.new(join.outputs[0], glow.inputs["Color"])
    return material


def studio(size):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for device in prefs.devices:
        device.use = device.type == "METAL"
    scene.cycles.device = "GPU"
    scene.cycles.samples = 48
    scene.cycles.use_denoising = False
    scene.cycles.pixel_filter_type = "BOX"
    scene.cycles.filter_width = 1.0
    scene.render.resolution_x = scene.render.resolution_y = size
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "32"
    scene.render.film_transparent = True
    view = bpy.data.cameras.new("front")
    view.type = "ORTHO"
    camera = bpy.data.objects.new("front", view)
    camera.rotation_euler = (np.pi / 2, 0, 0)
    scene.collection.objects.link(camera)
    scene.camera = camera
    return scene


def stage(scene, module):
    """the module among eight copies of itself, so that its edges meet their neighbours."""
    for item in [o for o in scene.collection.objects if o.type == "MESH"]:
        bpy.data.objects.remove(item)
    copies = []
    for layer in ("wall", "part", "thin"):
        faces = [f for f in module.faces if f[1] == layer]
        if not faces:
            continue
        mesh = bpy.data.meshes.new(module.name)
        points = [(x, -y, z) for _, _, ps in faces for x, y, z in ps]
        starts = np.cumsum([0] + [len(ps) for _, _, ps in faces])
        mesh.from_pydata(points, [], [tuple(range(a, b)) for a, b in zip(starts, starts[1:])])
        for finish in finishes:
            mesh.materials.append(bpy.data.materials.get(finish) or bpy.data.materials.new(finish))
        mesh.polygons.foreach_set("material_index", [finishes.index(f) for f, _, _ in faces])
        for i in (-1, 0, 1):
            for j in (-1, 0, 1):
                item = bpy.data.objects.new(module.name, mesh)
                item.location = (i * module.width, 0, j * module.height)
                scene.collection.objects.link(item)
                copies.append((layer, item))
    camera = scene.camera
    camera.location = (module.width / 2, -40, module.height / 2)
    camera.data.ortho_scale = max(module.width, module.height)
    # the picture is square. stretch the pixels to the shape of the bay.
    wide = module.width / module.height
    scene.render.pixel_aspect_x, scene.render.pixel_aspect_y = max(1, wide), max(1, 1 / wide)
    return copies


def picture(scene, kind, materials):
    for item in scene.collection.objects:
        if item.type == "MESH":
            for slot, finish in zip(item.material_slots, finishes):
                slot.link, slot.material = "OBJECT", materials[kind, finish]
    with tempfile.TemporaryDirectory() as folder:
        scene.render.filepath = str(Path(folder) / "out.exr")
        bpy.ops.render.render(write_still=True)
        image = bpy.data.images.load(scene.render.filepath)
        image.colorspace_settings.name = "Non-Color"
        size = image.size[0]
        data = np.empty(size * size * 4, np.float32)
        image.pixels.foreach_get(data)
        bpy.data.images.remove(image)
    return data.reshape(size, size, 4)[:, :, :3]


def overhead(near, relief, height):
    """how high the sun may stand, seen from the side, before something above shades a spot.

    near is what the camera sees and relief is everything that casts, both in metres out
    of the wall. the bay above is the same one again.
    """
    rows = len(near)
    step = height / rows
    steepest = np.full_like(near, np.inf)
    for k in range(1, rows):
        out = np.roll(relief, -k, axis=0) - near
        rise = np.where(out > 0.004, (k - 0.5) * step / np.maximum(out, 1e-6), np.inf)
        np.minimum(steepest, rise, out=steepest)
    return np.arctan(steepest) / (np.pi / 2)


def bake(scene, module, materials):
    """every picture of a module: with its parts, and bare when it has any."""
    copies = stage(scene, module)

    def show(*layers):
        for layer, item in copies:
            item.visible_camera = layer in layers

    show("wall", "part")
    relief, out = -picture(scene, "light", materials)[:, :, 1], {}
    for bare in (False, True) if any(layer != "wall" for layer, _ in copies) else (False,):
        show("wall", *(() if bare else ("part", "thin")))
        finish, light, normal = (picture(scene, kind, materials) for kind in passes)
        shaded = overhead(-light[:, :, 1], relief, module.height)
        # the camera looks along y, so x and z of the normal lie in the wall.
        face = np.dstack([finish[:, :, :3], light[:, :, 0]])
        form = np.dstack([normal[:, :, 0] * 0.5 + 0.5, normal[:, :, 2] * 0.5 + 0.5, shaded, light[:, :, 2]])
        out[module.name + ("-bare" if bare else "")] = [
            np.rint(np.clip(m, 0, 1) * 255).astype(np.uint8) for m in (face, form)
        ]
    return out


def materials():
    return {(kind, finish): shade(kind, finish) for kind in passes for finish in finishes}
