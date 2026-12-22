"""store an exported model's normals as 16-bit integers instead of 32-bit floats.

a third of each vertex was spent on a direction. the integers save a quarter of
that vertex memory on every device, and still turn a wall by less than a
millimetre along its length, which the per-wall window patterns rely on.
"""

import json
import struct

import numpy as np

EXTENSION = "KHR_mesh_quantization"
FLOAT, SHORT = 5126, 5122


def compact(path):
    data = path.read_bytes()
    (size,) = struct.unpack_from("<I", data, 12)
    gltf = json.loads(data[20 : 20 + size])
    body = memoryview(data)[28 + size :]
    normals = {
        gltf["accessors"][p["attributes"]["NORMAL"]]["bufferView"]: gltf["accessors"][
            p["attributes"]["NORMAL"]
        ]
        for mesh in gltf["meshes"]
        for p in mesh["primitives"]
    }
    out = bytearray()
    for i, view in enumerate(gltf["bufferViews"]):
        start = view.get("byteOffset", 0)
        chunk = body[start : start + view["byteLength"]]
        if i in normals:
            accessor = normals[i]
            if accessor["componentType"] != FLOAT or "byteStride" in view:
                raise ValueError("expected plain float normals from the exporter")
            unit = np.frombuffer(chunk, "<f4").reshape(-1, 3)
            packed = np.zeros((len(unit), 4), "<i2")
            packed[:, :3] = np.rint(unit * 32767)
            chunk = packed.tobytes()
            accessor.update(componentType=SHORT, normalized=True)
            view["byteStride"] = 8
        view["byteOffset"], view["byteLength"] = len(out), len(chunk)
        out += chunk
        out += bytes(-len(out) % 4)
    gltf["buffers"] = [{"byteLength": len(out)}]
    for key in ("extensionsUsed", "extensionsRequired"):
        gltf[key] = sorted({*gltf.get(key, ()), EXTENSION})
    text = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode()
    text += b" " * (-len(text) % 4)
    path.write_bytes(
        struct.pack(
            "<4sIIII", b"glTF", 2, 28 + len(text) + len(out), len(text), 0x4E4F534A
        )
        + text
        + struct.pack("<II", len(out), 0x004E4942)
        + out
    )
