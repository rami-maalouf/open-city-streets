# read people and movements from the rocketbox library into plain numbers.
#
# blender only opens the files here. it writes one <name>.json for each body and each
# clip, with the arrays beside it in <name>.bin, and bake.mjs does the rest. a person
# looks along +z, their left hand is at +x and y points up, in metres.
#
# blender -b -P scene/people/read.py -- <library> <work folder> <name or m_clip>...
import json
import os
import sys
from array import array

import bpy
import numpy as np
from mathutils import Matrix
from mathutils.bvhtree import BVHTree

library, work, *names = sys.argv[sys.argv.index("--") + 1 :]

# the skeleton that moves the crowd. a finger or a lip follows the bone it hangs from.
bones = ["Pelvis", "Spine", "Spine1", "Spine2", "Neck", "Head"]
for side in "LR":
    bones += [f"{side} {b}" for b in ("Clavicle", "UpperArm", "Forearm", "Hand", "Finger2", "Finger0")]
for side in "LR":
    bones += [f"{side} {b}" for b in ("Thigh", "Calf", "Foot", "Toe0")]
turn = Matrix(((1, 0, 0), (0, 0, 1), (0, -1, 0)))


def short(name):
    return name.split(" ", 1)[1] if " " in name else name


def follows(bone):
    # the four fingers move as one.
    while bone:
        name = short(bone.name)
        if name in bones:
            return bones.index(name)
        if name[2:8] == "Finger" and name[8] != "0":
            return bones.index(name[:2] + "Finger2")
        bone = bone.parent
    return 0


def open_file(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.wm.fbx_import(filepath=path)
    return next(o for o in bpy.data.objects if o.type == "ARMATURE")


def place(rig, bone, matrix):
    world = rig.matrix_world @ matrix
    r = turn @ world.to_3x3().normalized()
    return r.to_quaternion(), turn @ world.translation


def write(name, info, arrays):
    data, table = b"", {}
    for key, values in arrays.items():
        table[key] = {"type": values.dtype.name, "from": len(data), "count": int(values.size)}
        data += values.tobytes()
        data += bytes(-len(data) % 8)
    with open(os.path.join(work, name + ".bin"), "wb") as out:
        out.write(data)
    with open(os.path.join(work, name + ".json"), "w") as out:
        json.dump({**info, "arrays": table}, out)


def daylight(points, faces, normals):
    # the share of the sky around each point that the body itself leaves open, within
    # reach of a fold or a chin. further away the arms and legs move.
    tree = BVHTree.FromPolygons(points.tolist(), faces.tolist())
    k = (np.arange(48) + 0.5) / 48
    turned = np.pi * (1 + 5**0.5) * np.arange(48)
    rays = np.c_[np.sqrt(k) * np.cos(turned), np.sqrt(k) * np.sin(turned), np.sqrt(1 - k)]
    side = np.cross(normals, np.where(abs(normals[:, 1:2]) < 0.9, (0, 1, 0), (1, 0, 0)))
    side /= np.linalg.norm(side, axis=1)[:, None]
    frames = np.stack((side, np.cross(normals, side), normals), 1)
    open_share = np.empty(len(points), np.float32)
    for i, (p, n, ways) in enumerate(zip(points, normals, rays @ frames)):
        start = p + n * 0.004
        open_share[i] = sum(tree.ray_cast(start, w, 0.3)[0] is None for w in ways) / len(ways)
    return open_share


def body(name, path):
    rig = open_file(path)
    rig.animation_data_clear()
    rest = {short(b.name): place(rig, b, b.matrix_local) for b in rig.data.bones}
    node = next(o for o in bpy.data.objects if o.type == "MESH")
    mesh = node.data
    mesh.calc_loop_triangles()
    world = np.array(turn.to_4x4() @ node.matrix_world)
    points = np.empty(len(mesh.vertices) * 3, np.float32)
    mesh.vertices.foreach_get("co", points)
    points = np.c_[points.reshape(-1, 3), np.ones(len(points) // 3)] @ world.T
    corners = np.empty(len(mesh.loop_triangles) * 3, np.int32)
    mesh.loop_triangles.foreach_get("loops", corners)
    parts = np.empty(len(mesh.loop_triangles), np.int32)
    mesh.loop_triangles.foreach_get("material_index", parts)
    vertex = np.empty(len(mesh.loops), np.int32)
    mesh.loops.foreach_get("vertex_index", vertex)
    normals = np.empty(len(mesh.loops) * 3, np.float32)
    mesh.corner_normals.foreach_get("vector", normals)
    normals = normals.reshape(-1, 3) @ world[:3, :3].T
    # one direction for each point. a body has no hard edges.
    smooth = np.zeros((len(points), 3))
    np.add.at(smooth, vertex, normals / np.maximum(np.linalg.norm(normals, axis=1), 1e-9)[:, None])
    smooth /= np.maximum(np.linalg.norm(smooth, axis=1), 1e-9)[:, None]
    uv = np.empty(len(mesh.loops) * 2, np.float32)
    mesh.uv_layers[0].uv.foreach_get("vector", uv)
    group = [follows(rig.data.bones.get(g.name)) for g in node.vertex_groups]
    weights = np.zeros((len(mesh.vertices), len(bones)), np.float32)
    for v in mesh.vertices:
        for g in v.groups:
            weights[v.index, group[g.group]] += g.weight
    weights /= np.maximum(weights.sum(1), 1e-9)[:, None]
    write(
        name,
        {
            "bones": bones,
            "parts": [m.name.split("_")[-1] for m in mesh.materials],
            "files": [m.name.split(".")[0] for m in mesh.materials],
            "rest": [[*rest[b][0], *rest[b][1]] for b in bones],
        },
        {
            "position": points[:, :3].astype(np.float32),
            "normal": smooth.astype(np.float32),
            "open": daylight(points[:, :3], vertex[corners].reshape(-1, 3), smooth),
            "weights": weights,
            "vertex": vertex[corners],
            "uv": uv.reshape(-1, 2)[corners],
            "part": parts,
        },
    )


def clip(name, path):
    rig = open_file(path)
    scene = bpy.context.scene
    action = rig.animation_data.action
    first, last = (round(f) for f in action.frame_range)
    pose = {short(b.name): b for b in rig.pose.bones}
    frames = array("f")
    for frame in range(first, last + 1):
        scene.frame_set(frame)
        for b in bones:
            q, p = place(rig, b, pose[b].matrix)
            frames.extend((*q, *p))
    rate = scene.render.fps / scene.render.fps_base
    write(name, {"bones": bones, "rate": rate, "count": last - first + 1}, {"pose": np.array(frames, np.float32)})


os.makedirs(work, exist_ok=True)
found = {}
for folder, _, files in os.walk(os.path.join(library, "Assets")):
    for file in files:
        if file.endswith(".fbx") and not file.endswith("_facial.fbx"):
            found[file.removesuffix(".fbx").removesuffix(".max")] = os.path.join(folder, file)
for name in names:
    (clip if name[:2] in ("f_", "m_") else body)(name, found[name])
    print("read", name)
