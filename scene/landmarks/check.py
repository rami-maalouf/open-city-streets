# /// script
# requires-python = "==3.13.*"
# dependencies = ["bpy==5.3.1", "pyproj==3.8.0", "shapely==2.2.0"]
# ///
"""import the public file formats in a fresh blender scene without any game code."""

import argparse
import hashlib
import json
from math import dist
from pathlib import Path

import bpy
from pyproj import Transformer
from shapely import MultiPoint, Point, geometry, transform

HERE = Path(__file__).resolve().parent
REFERENCE = json.loads((HERE / "footprints.geojson").read_text())
HEIGHTS = {"cn-tower": 553.33, "union-station": 23.62, "first-canadian-place": 355}
# an independent wgs84 projection centred near the station, in true east/north metres.
project = Transformer.from_crs(
    "EPSG:4326", "+proj=aeqd +lat_0=43.645 +lon_0=-79.382 +datum=WGS84", always_xy=True
).transform


def load(slug):
    path = HERE / "toronto" / f"{slug}.glb"
    data = json.loads(path.with_suffix(".json").read_text())
    assert path.name == data["model"]
    assert hashlib.sha256(path.read_bytes()).hexdigest() == data["sha256"]
    anchor = data["anchor"]
    assert anchor["crs"] == "EPSG:4326" and anchor["altitude"] is None
    assert data["axes"] == {"x": "east", "y": "up", "z": "south", "units": "metres"}
    x, y = project(anchor["longitude"], anchor["latitude"])
    overture = data["sources"]["overture"]
    (feature,) = (f for f in REFERENCE["features"] if f["id"] == overture["id"])
    assert feature["properties"]["name"] == data["name"]
    assert feature["properties"]["osmRecord"] == overture["osmRecord"]
    assert REFERENCE["release"] == overture["release"]
    outline = transform(geometry.shape(feature["geometry"]), project, interleaved=False)
    error = Point(x, y).distance(outline.centroid)
    assert error < 0.5, (slug, error)

    scene = bpy.context.scene
    before = set(scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    objects = set(scene.objects) - before
    root = bpy.data.objects.new(data["name"], None)
    scene.collection.objects.link(root)
    for obj in objects:
        if obj.parent is None:
            obj.parent = root
    root.location = (x, y, 0)
    bpy.context.view_layer.update()
    vertices = [
        obj.matrix_world @ v.co
        for obj in objects
        if obj.type == "MESH"
        for v in obj.data.vertices
    ]
    top = max(v.z for v in vertices)
    assert abs(top - HEIGHTS[slug]) < 0.01 and abs(min(v.z for v in vertices)) < 0.12
    base = MultiPoint([(v.x, v.y) for v in vertices if abs(v.z) < 0.001]).convex_hull
    survey = outline.convex_hull
    overlap = base.intersection(survey).area / base.union(survey).area
    print(
        f"{slug}: {top:.2f} m top, {error:.3f} m from centroid, {overlap:.2%} base hull overlap"
    )
    assert overlap > (0.92 if slug == "cn-tower" else 0.98), slug
    # the hull alone cannot detect a reversed facade or the bearing of a round tower.
    if slug == "cn-tower":
        legs = next(o for o in objects if o.name == "leg")
        feet = [legs.matrix_world @ v.co for v in legs.data.vertices]
        tips = {(v.x, v.y) for v in feet if v.z == 0 and dist(v.xy, (x, y)) > 27}
        corners = {p for p in outline.exterior.coords if dist(p, (x, y)) > 27}
        assert len(tips) == len(corners) == 6
        # the game's concrete feet are wider than the mapped ones.
        assert (
            MultiPoint(list(tips)).hausdorff_distance(MultiPoint(list(corners))) < 2.7
        )
    elif slug == "union-station":
        panels = next(o for o in objects if o.name == "union")
        inscription = [
            panels.matrix_world @ v.co for v in panels.data.vertices if v.co.z > 14
        ]
        centre = MultiPoint([v.xy for v in inscription]).centroid
        assert centre.distance(Point(x - 13, y + 74)) < 1
    else:
        # the tallest of the three antennas is on the west side.
        tip = max(vertices, key=lambda v: v.z)
        assert dist(tip.xy, (-10.6 + x, -3.5 + y)) < 0.5


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--save", type=Path, help="save the assembled Blender scene")
    args = parser.parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for slug in HEIGHTS:
        load(slug)
    assert {"union", "firstCanadian", "officeSigns", "mast", "glazing"} <= set(
        bpy.data.images.keys()
    )
    for image in bpy.data.images:
        assert image.size[0] and image.packed_file, image.name
    if args.save:
        args.save.parent.mkdir(parents=True, exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=str(args.save.resolve()))
