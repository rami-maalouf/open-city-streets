"""Export the city fleet with the existing Blender materials, wheel rig and mesh compression."""

import argparse
import hashlib
import importlib
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
MOTORS = (
    Path(os.environ.get("EXACT_RACING", ROOT.parent / "exact-racing")) / "tools/motors"
)
CARS = ("gt3", "m3", "g63")
CHARACTERS = ("pepper", "marlow", "biscuit", "nightjar")


def load(name):
    if name not in CHARACTERS:
        return importlib.import_module(name)
    # the crew is designed in exact racing. wrap its models like the modules of this folder.
    from types import SimpleNamespace

    from cars import models

    spec = models[name]
    return SimpleNamespace(
        __name__=name, spec=spec, build=lambda parts, spec, mobile: spec.build(parts, mobile)
    )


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


def assemble(car, mobile, draft):
    import bpy
    from build import blender, make_part, node, place, shadow
    from finishes import wheel as build_wheel
    from geometry import Parts
    from wheels import make_wheel

    spec = car.spec
    if car.__name__ in CHARACTERS:
        build_wheel = make_wheel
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
    if car.__name__ in ("m3", "g63"):
        return make_part("Traffic", traffic_mesh(car), None, "Mesh")
    return None


def studio_files(car, destination, draft):
    import bpy
    from studio import save

    proxy = assemble(car, False, draft)
    stem = Path(car.spec.file).stem
    destination.mkdir(exist_ok=True, parents=True)
    # the shared studio names scenes by chassis. keep the city files separate
    # even if the two fleets are exported to the same directory.
    with TemporaryDirectory(dir=destination) as scratch:
        save(car.spec, proxy, Path(scratch), None)
        scene = Path(scratch) / (car.spec.name + ".blend")
        scene.replace(destination / (stem + ".blend"))
    if car.__name__ == "gt3":
        wing = bpy.data.objects["Wing"]
        wing.hide_set(True)
        wing.hide_render = True
        touring = destination / (stem + "-touring.blend")
        bpy.ops.wm.save_as_mainfile(filepath=str(touring), compress=True)


def export(car, destination, mobile, draft):
    import bpy

    assemble(car, mobile, draft)
    destination.mkdir(exist_ok=True, parents=True)
    path = destination / car.spec.file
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
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--only", choices=CARS + CHARACTERS)
    group.add_argument("--characters", action="store_true")
    parser.add_argument("--draft", action="store_true")
    parser.add_argument(
        "--studio",
        action="store_true",
        help="save editable cars in artifacts/motors or --out",
    )
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    if args.studio and (args.characters or args.only in CHARACTERS):
        parser.error("studio scenes are available for the regular cars")
    if args.draft and not args.out and not args.studio:
        parser.error("use --out for a draft without ambient occlusion")
    if not (MOTORS / "geometry.py").exists():
        parser.error("set EXACT_RACING to the exact-racing checkout")
    sys.path[:0] = [str(MOTORS), str(HERE)]
    meshopt.EXP_FILTER_BITS = 18
    if args.studio:
        for model in (args.only,) if args.only else CARS:
            studio_files(
                load(model),
                args.out or ROOT / "artifacts/motors",
                args.draft,
            )
        return
    dest = args.out or ROOT / "deck"
    models = CHARACTERS if args.characters else CARS
    for model in (args.only,) if args.only else models:
        car = load(model)
        if model in CHARACTERS:
            # both platforms use one compact mesh, downloaded only on selection.
            export(car, dest if args.out else dest / "characters", True, args.draft)
        else:
            export(car, dest, False, args.draft)
            export(car, dest / "mobile", True, args.draft)
    if not args.out and (args.characters or args.only in CHARACTERS):
        manifest = {}
        for name in CHARACTERS:
            data = (dest / "characters" / f"{name}.glb").read_bytes()
            manifest[name] = {
                "size": len(data),
                "version": hashlib.sha256(data).hexdigest()[:16],
            }
        (dest / "character-files.js").write_text(
            "// generated by scene/production/build.py --characters\n"
            f"export const characterFiles = {json.dumps(manifest, indent=2)};\n"
        )


if __name__ == "__main__":
    if "bpy" in sys.modules:
        build()
    else:
        blender = (
            os.environ.get("BLENDER")
            or shutil.which("blender")
            or "blender"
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
