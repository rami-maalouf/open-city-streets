"""Restore the eye detail lost by the source Mater material export."""

import os
import shutil
import subprocess
import sys
from math import pi
from pathlib import Path

if "bpy" in sys.modules:
    import bpy

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "deck/characters/tow-mater.glb"


def material(name, colour):
    result = bpy.data.materials.new(name)
    result.use_nodes = True
    shader = next(node for node in result.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value = (*colour, 1)
    shader.inputs["Roughness"].default_value = 0.32
    return result


def disc(name, radius, position, finish, parent):
    # game +z is blender -y after the y-up gltf import.
    bpy.ops.mesh.primitive_circle_add(
        vertices=24,
        radius=radius,
        fill_type="NGON",
        location=(position[0], -position[2], position[1]),
        rotation=(pi / 2, 0, 0),
    )
    obj = bpy.context.object
    obj.name = name
    obj.parent = parent
    obj.data.materials.append(finish)
    for face in obj.data.polygons:
        face.use_smooth = True


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.import_scene.gltf(filepath=str(OUT))
    driver = bpy.data.objects.get("Driver")
    if driver is None:
        raise RuntimeError("Mater has no Driver mount")
    for obj in list(bpy.data.objects):
        if obj.name.startswith(("Mater iris", "Mater pupil", "Mater catchlight")):
            bpy.data.objects.remove(obj, do_unlink=True)
    iris = material("Mater iris", (0.10, 0.045, 0.018))
    pupil = material("Mater pupil", (0.003, 0.004, 0.005))
    catchlight = material("Mater catchlight", (0.95, 0.98, 1.0))
    for side, x in (("R", -0.21), ("L", 0.06)):
        disc("Mater iris " + side, 0.055, (x, 1.745, 1.022), iris, driver)
        disc("Mater pupil " + side, 0.029, (x, 1.745, 1.024), pupil, driver)
        disc("Mater catchlight " + side, 0.011, (x + 0.012, 1.758, 1.026), catchlight, driver)
    from io_scene_gltf2.io.exp import meshopt

    meshopt.EXP_FILTER_BITS = 18
    staged = OUT.with_suffix(".detail.glb")
    result = bpy.ops.export_scene.gltf(
        filepath=str(staged),
        export_format="GLB",
        export_image_format="AUTO",
        export_meshopt_compression_enable=True,
        export_meshopt_extension="EXT_meshopt_compression",
        export_vertex_color="ACTIVE",
        export_extras=True,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_yup=True,
        export_tangents=False,
    )
    if "FINISHED" not in result:
        raise RuntimeError("could not export Mater's repaired eyes")
    staged.replace(OUT)
    print(f"restored Mater's eye detail in {OUT} ({OUT.stat().st_size:,} bytes)")


if __name__ == "__main__":
    if "bpy" in sys.modules:
        build()
    else:
        blender = os.environ.get("BLENDER") or shutil.which("blender") or "/Volumes/Exact/tools/blender/Blender.app/Contents/MacOS/Blender"
        subprocess.run(
            [
                blender,
                "--background",
                "--factory-startup",
                "--offline-mode",
                "--disable-autoexec",
                "--python-exit-code",
                "1",
                "--python",
                str(Path(__file__).resolve()),
            ],
            check=True,
        )
