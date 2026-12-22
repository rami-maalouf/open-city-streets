"""Export the city fleet with the existing Blender materials, wheel rig and mesh compression."""

import argparse
import importlib
import os
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
MOTORS = (
    Path(os.environ.get("EXACT_RACING", ROOT.parent / "exact-racing")) / "tools/motors"
)
CARS = ("gt3", "m3", "g63")


def traffic_mesh(car):
    from geometry import Part, Parts, V
    from traffic import running_gear

    spec = car.spec
    surfaces = Parts()
    car.build(surfaces, spec, True, traffic=True)
    result = Part()

    def append(part, kind=0, tint=None, pivot=0, side=1, origin=None):
        # the first uv drives paint and lamps. the exporter inverts the wheel index in v.
        base = len(result.points)
        for point, colour in zip(part.points, part.colours, strict=True):
            if origin is not None:
                point = origin + V((side * point.x, point.y, point.z))
            result.point(point, tint or colour, (kind, 1 - pivot / 4))
        for face, smooth in zip(part.faces, part.smooth, strict=True):
            result.face([base + i for i in face[::side]], smooth)

    for name, surface in surfaces.items():
        kind = {"Paint": 1, "Headlight": -1, "Brakelight": -2}.get(name, 0)
        append(surface, kind, {"Headlight": 0xE3EDF0, "Brakelight": 0xE01523}.get(name))
    for axle, z in enumerate(spec.axles):
        wheel = running_gear(spec, axle)
        for index, side in enumerate((-1, 1)):
            origin = V((side * spec.track[axle], spec.radius, z))
            append(wheel, pivot=2 * axle + index + 1, side=side, origin=origin)
    triangles = sum(len(face) - 2 for face in result.faces)
    print(f"{spec.file} traffic: {triangles:,} triangles")
    return result


def export(car, destination, mobile, draft):
    import bpy
    from build import blender, make_part, node, place, shadow
    from finishes import wheel as build_wheel
    from geometry import Parts

    spec = car.spec
    bpy.ops.wm.read_factory_settings(use_empty=True)
    chassis = node("Chassis")
    for key in ("radius", "axles", "track", "widths", "plate"):
        chassis[key] = getattr(spec, key)
    chassis["slicks"] = False
    chassis["model"] = car.__name__
    parts = Parts()
    car.build(parts, spec, mobile)
    body = place(parts, chassis)
    for axle, z in enumerate(spec.axles):
        parts = Parts()
        build_wheel(parts, spec, axle, mobile)
        label = ("Rear", "Front")[axle]
        left = node(label + "L")
        left.location = blender((spec.track[axle], spec.radius, z))
        wheel = place(parts, left)
        right = node(label + "R")
        right.location = left.location
        right.location.x *= -1
        right.scale.x = -1
        for child in wheel:
            node(child.name, child.data, right)
    bpy.context.view_layer.update()
    if not draft:
        shadow(body, 36)
    if car.__name__ != "gt3":
        make_part("Traffic", traffic_mesh(car), None, "Mesh")
    destination.mkdir(exist_ok=True, parents=True)
    path = destination / spec.file
    result = bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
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
        raise RuntimeError(f"failed to export {path}")
    print(f"built {path} ({path.stat().st_size:,} bytes)")


def build():
    from io_scene_gltf2.io.exp import meshopt

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path)
    parser.add_argument("--only", choices=CARS)
    parser.add_argument("--draft", action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    if args.draft and not args.out:
        parser.error("use --out for a draft without ambient occlusion")
    if not (MOTORS / "geometry.py").exists():
        parser.error("set EXACT_RACING to the exact-racing checkout")
    sys.path[:0] = [str(MOTORS), str(HERE)]
    meshopt.EXP_FILTER_BITS = 18
    dest = args.out or ROOT / "deck"
    for model in (args.only,) if args.only else CARS:
        car = importlib.import_module(model)
        export(car, dest, False, args.draft)
        export(car, dest / "mobile", True, args.draft)


if __name__ == "__main__":
    if "bpy" in sys.modules:
        build()
    else:
        blender = (
            os.environ.get("BLENDER")
            or shutil.which("blender")
            or "/Volumes/Exact/tools/blender/Blender.app/Contents/MacOS/Blender"
        )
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
                "--",
                *sys.argv[1:],
            ],
            check=True,
        )
