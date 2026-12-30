"""run just the three toronto builders before their materials mix with the city."""

import json
from math import atan2, degrees, hypot, remainder, tau

import bpy
import cn_tower as cn
import skyline
import union_station
from mathutils import Matrix
from shapely import Polygon

# deck/cn-tower.js normally interprets these per-face numbers in a shader.
ROLES = {
    cn.CONCRETE: "leg",
    cn.TRIM: "trim",
    cn.ELEVATOR: "elevator",
    cn.RADOME: "radome",
    cn.STEEL: "steel",
    cn.WINDOW: "glazing",
    cn.RIM: "rim",
    cn.GANTRY: "gantry",
    cn.FLOOD: "flood",
    cn.SHAFT: "shaft",
    cn.MAST: "mast",
    cn.BEACON: "beacon",
}


def tower(g):
    cn.build(g)
    for corners, codes in g.batches.pop("cnTower"):
        role = ROLES[codes[0][0]]
        # a ring ending on its axis has only three distinct corners.
        a, b, c, d = corners
        if b == c:
            corners = (a, b, d)
        # unwrap across the seam so the glazing keeps a single pane per bay.
        angles = [atan2(cn.CENTRE[1] - v.y, v.x - cn.CENTRE[0]) / tau for v in corners]
        u = [angle + round(angles[0] - angle) for angle in angles]
        panes = 36 if a.z > 400 else 64
        uv = [(x * panes, 1 - (v.z - 457) / 13) for x, v in zip(u, corners)]
        g.batches[role].append((corners, uv))


def tripod_rotation(outline):
    # the six outside corners come in pairs, a third-turn apart. fold all
    # three feet onto the south one, then align the axis with their mean.
    bearings = []
    for south, east in outline:
        ds, de = south - cn.CENTRE[0], east - cn.CENTRE[1]
        if hypot(ds, de) > 27:
            bearings.append(remainder(atan2(de, ds), tau / 3))
    if len(bearings) != 6:
        raise ValueError("expected the six outer corners of the cn tower tripod")
    # the tower builder negates east in offset_point.
    return sum(bearings) / len(bearings) - (-cn.AXIS)


def write_landmarks(g, city):
    if city.midtown:
        raise ValueError("landmark exports require the toronto survey")
    output = city.ROOT / "target/landmarks"
    output.mkdir(parents=True, exist_ok=True)
    footprints = {b["id"]: b["points"] for b in city.data["buildings"]}
    (first,) = (s for s, _, key in city.buildings if key == skyline.FIRST)
    (cap,) = (p for p in city.data["skyline"] if p["id"] == 289330446)
    for slug, way, draw in [
        ("cn-tower", 32742038, lambda: tower(g)),
        ("union-station", union_station.STATION, lambda: union_station.build(g, city)),
        (
            "first-canadian-place",
            skyline.FIRST,
            lambda: skyline.first_canadian(g, first, cap),
        ),
    ]:
        g.batches.clear()
        draw()
        g.assemble()
        centre = Polygon(footprints[way]).centroid
        south, east = cn.CENTRE if slug == "cn-tower" else (centre.x, centre.y)
        # from south/east/up to east/north/up. blender's gltf writer then
        # maps north to -z. bake this into vertices so every node is local.
        local = Matrix(
            ((0, 1, 0, -east), (-1, 0, 0, south), (0, 0, 1, 0), (0, 0, 0, 1))
        )
        angle = tripod_rotation(footprints[way]) if slug == "cn-tower" else 0
        local = Matrix.Rotation(angle, 4, "Z") @ local
        for obj in bpy.context.scene.objects:
            obj.data.transform(local)
        bpy.ops.export_scene.gltf(
            filepath=str(output / f"{slug}.glb"), export_format="GLB", export_yup=True
        )
        # inverse of the toronto extract in scene/collect.py.
        anchor = {
            "latitude": round(43.6407061 - south / 111100, 9),
            "longitude": round(-79.3915229 + east / 80500, 9),
        }
        (output / f"{slug}.json").write_text(
            json.dumps(
                {
                    "way": way,
                    "anchor": anchor,
                    "rotation": round(degrees(angle), 4),
                }
            )
        )
