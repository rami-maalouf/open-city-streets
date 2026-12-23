# /// script
# requires-python = ">=3.12"
# dependencies = ["osmium==4.2.0"]
# ///
"""extract downtown from the Toronto BBBike OpenStreetMap regional snapshot.

usage: uv run scene/collect.py Toronto.osm.pbf [--keep scene/toronto.json]
legacy osm map.json exports can be appended to override individual ways.
--keep lets the map grow. everything in the earlier extract stays as it is, and the
snapshot adds only what lies outside its area. so the streets, the races and the
buildings that players know do not move when the city gets larger.
the compact extract in toronto.json is the only input needed for offline builds.
"""

import json
import sys
from pathlib import Path

from area import BOUNDS

files = sys.argv[1:]
earlier = None
if "--keep" in files:
    at = files.index("--keep")
    earlier = json.loads(Path(files[at + 1]).read_bytes())
    del files[at : at + 2]
ways, nodes = {}, {}
bounds = []


def has_lights(tags):
    """a crossing with traffic lights. some have the tag at the lines where the cars stop."""
    return "traffic_signals" in (tags.get("highway"), tags.get("crossing"))


# these ways form the mainland from west to east in lake ontario relation 1206310.
coast = (216862026, 22952597, 1249107412, 1249107413, 1249107411)
shorelines = {}


def load_pbf(path):
    import osmium

    x1, y1, x2, y2 = BOUNDS
    west, east = (d / 80500 - 79.3915229 for d in (y1 - 360, y2 + 360))
    south, north = (43.6407061 - d / 111100 for d in (x2 + 360, x1 - 360))
    bounds.append([west, south, east, north])
    kinds = osmium.osm.NODE | osmium.osm.WAY
    # keep only relevant ways and tagged nodes. no province-wide maps in memory.
    processor = osmium.FileProcessor(str(path), kinds).with_locations("flex_mem")
    processor = processor.with_filter(
        osmium.filter.KeyFilter(
            "highway",
            "building",
            "building:part",
            "man_made",
            "railway",
            "amenity",
            "shop",
            "landuse",
            "public_transport",
            "leisure",
            "name",
            "natural",
            "entrance",
            "service",
            "source",
        )
    )
    for entry in processor:
        if entry.is_node():
            if not (south <= entry.lat <= north and west <= entry.lon <= east):
                continue
            if not any(
                k in entry.tags for k in ("natural", "entrance", "shop", "amenity")
            ) and not has_lights(entry.tags):
                continue
            nodes[entry.id] = {
                "lat": entry.lat,
                "lon": entry.lon,
                "tags": dict(entry.tags),
            }
        elif entry.nodes:
            loc = entry.nodes[0].location
            # long tram ways can start outside the district and run through it.
            if (
                entry.id not in coast
                and entry.tags.get("railway") != "tram"
                and not (south <= loc.lat <= north and west <= loc.lon <= east)
            ):
                continue
            refs = []
            for n in entry.nodes:
                refs.append(n.ref)
                if n.ref not in nodes:
                    nodes[n.ref] = {"lat": n.lat, "lon": n.lon}
            ways[entry.id] = {"nodes": refs, "tags": dict(entry.tags)}
    # the small untagged connector joining two of the lake boundary ways is
    # covered by the direct link between their adjacent terminal vertices.


for filename in files:
    if filename.endswith(".pbf"):
        load_pbf(filename)
        continue
    tile = json.loads(Path(filename).read_bytes())
    if "bounds" in tile:
        bounds.append(
            [tile["bounds"][k] for k in ("minlon", "minlat", "maxlon", "maxlat")]
        )
    else:
        bounds.append([-79.396, 43.6368, -79.3688, 43.6594])
    for e in tile["elements"]:
        if e["type"] == "node":
            nodes[e["id"]] = e
        elif e["type"] == "way":
            ways[e["id"]] = e


def position(n):
    return [
        round((43.6407061 - n["lat"]) * 111100, 2),
        round((n["lon"] + 79.3915229) * 80500, 2),
    ]


def in_district(p, margin=0):
    x, y = p
    x1, y1, x2, y2 = BOUNDS
    return x1 - margin <= x <= x2 + margin and y1 - margin <= y <= y2 + margin


def number(tag, fallback=0):
    try:
        return float(tag.split()[0])
    except (ValueError, IndexError, AttributeError):
        return fallback


roads, buildings, rails, paths, parks, piers, elevated = [], [], [], [], [], [], []
shore = []
lots, gardens, platforms, trails, aisles = [], [], [], [], []
mall = {"towers": [], "entrances": []}
# surveyed wings and roofs of civic landmarks. retain these as separate meshes
# above the footprint so collision boundaries still match the walkable streets.
landmark_parts = {
    "city_hall": {
        27767543,
        27767544,
        27767545,
        293907515,
        963504341,
        963504342,
        963504345,
    },
    "museum": {*range(992716625, 992716657), 992753871},
    "legislature": range(960958805, 960958890),
    "convocation": range(1013942047, 1013942078),
    "gooderham": {304467234},
    "market": {304467236},
    "royal_york": {31728160, 290194023, 290194022, 231977103, 231977104},
    "commerce_north": range(306196014, 306196019),
    "st_james": {
        945326993,
        945326994,
        945326995,
        *range(945788895, 945788910),
        946205464,
        946205465,
        *range(1009793023, 1009793037),
    },
}
part_ids = {key: name for name, ids in landmark_parts.items() for key in ids}
# the tower modeller combines overlapping shafts at each change of height.
# keep these separate from the civic roofs, which have their own extrusion rules.
skyline_ids = {
    289330446,  # first canadian place penthouse
    141694075,  # scotia plaza
    *range(951711673, 951711695),  # stepped recesses on both sides
    *range(366234292, 366234295),  # original bank of nova scotia
    367642827,  # td north tower
    *range(340689673, 340689684),  # td canada trust tower
    *range(340695621, 340695629),  # bay-wellington tower
    205385072,  # allen lambert galleria
    949547300,  # galleria roof
}
skyline = []
details = []
connectors = {5103833: "Bremner Boulevard", 41363028: "Bremner Boulevard"}
for key, w in sorted(ways.items()):
    t = w.get("tags", {})
    h = t.get("highway")
    name = t.get("name", connectors.get(key))
    pts = [position(nodes[n]) for n in w["nodes"]]
    if key in coast:
        shorelines[key] = pts
        continue
    if not any(in_district(p, 360) for p in pts):
        continue
    if (
        (key in part_ids or key in skyline_ids)
        and t.get("building:part")
        and pts[0] == pts[-1]
    ):
        height = number(t.get("height"))
        if height:
            part = {
                "id": key,
                "points": pts[:-1],
                "height": height,
                "base": number(t.get("min_height")),
            }
            if key in skyline_ids:
                skyline.append(part)
            else:
                details.append(
                    {
                        "landmark": part_ids[key],
                        **part,
                        "material": t.get("building:material"),
                        "roof": t.get("roof:shape", "flat"),
                        "rise": number(t.get("roof:height")),
                        "direction": number(t.get("roof:direction")),
                    }
                )
    if key == 4321312:
        mall["outline"] = pts
        for node in w["nodes"][:-1]:
            tags = nodes[node].get("tags", {})
            if tags.get("entrance") and tags.get("name") == "CF Toronto Eaton Centre":
                mall["entrances"].append(position(nodes[node]))
    if key in (34545732, 54777875, 117894877):
        mall["towers"].append({"points": pts, "height": number(t["height"])})
    if (
        h in {"primary", "secondary", "tertiary", "residential", "unclassified"}
        and name
        and t.get("access") not in ("private", "no")
    ):
        if t.get("bicycle") == "designated" and t.get("width") == "2":
            continue
        one = t.get("oneway") == "yes" or key in connectors
        lanes = int(number(t.get("lanes"), 1 if one else 2))
        roads.append(
            {"id": key, "name": name, "lanes": lanes, "one": one, "points": pts}
        )
    elif (
        "building" in t
        and pts[0] == pts[-1]
        and t["building"] not in ("roof", "no", "construction", "bridge")
    ):
        if t.get("location") == "underground" or number(t.get("min_height")) > 2:
            continue
        height = number(t.get("height"))
        if height < 1:
            height = number(t.get("building:levels")) * 3.25
        buildings.append({"id": key, "height": round(height, 1), "points": pts[:-1]})
    elif t.get("leisure") == "park" and pts[0] == pts[-1]:
        parks.append(pts)
    elif (
        t.get("amenity") == "parking"
        and t.get("parking") in (None, "surface")
        and t.get("location") != "underground"
        and pts[0] == pts[-1]
    ):
        lots.append(pts)
    elif t.get("service") == "parking_aisle":
        aisles.append(pts)
    elif (t.get("landuse") == "grass" or t.get("leisure") == "garden") and pts[
        0
    ] == pts[-1]:
        gardens.append(pts)
    elif (
        t.get("public_transport") == "platform"
        and t.get("tram") == "yes"
        and pts[0] == pts[-1]
    ):
        platforms.append(pts)
    elif (
        name == "Waterfront Recreational Trail"
        or h == "cycleway"
        and t.get("surface") == "asphalt"
    ):
        trails.append(pts)
    elif h == "motorway" and name and "Gardiner" in name:
        elevated.append(pts)
    elif (
        t.get("railway") in ("rail", "tram", "miniature", "preserved")
        and t.get("tunnel") != "yes"
    ):
        rails.append([t["railway"], pts])
    elif t.get("man_made") == "pier":
        piers.append(pts)
    elif (
        h in ("footway", "path", "pedestrian", "cycleway")
        and not t.get("indoor")
        and not t.get("footway") in ("sidewalk", "crossing")
        and not t.get("tunnel")
        and number(t.get("layer")) == 0
    ) and any(in_district(p, 20) for p in pts):
        paths.append(pts)

trees = [
    position(n)
    for _, n in sorted(nodes.items())
    if n.get("tags", {}).get("natural") == "tree" and in_district(position(n), 15)
]
lights = [
    position(n)
    for _, n in sorted(nodes.items())
    if has_lights(n.get("tags", {})) and in_district(position(n), 15)
]
# keep only the position and broad use. upper floors and the underground
# pedestrian network must not become street-facing businesses.
retail = []
for _, node in sorted(nodes.items()):
    tags = node.get("tags", {})
    food = tags.get("amenity") in (
        "cafe",
        "restaurant",
        "fast_food",
        "bar",
        "pub",
        "ice_cream",
    )
    if not food and tags.get("shop") in (None, "no", "vacant", "mall", "closed"):
        continue
    if tags.get("level", "0") != "0" or tags.get("location") == "underground":
        continue
    p = position(node)
    if in_district(p):
        retail.append([*p, "food" if food else "shop"])

# the queen subway works temporarily closed these mapped blocks. preserve the
# pre-construction alignment in the game, including the mall pedestrian bridge.
# source is the toronto osm extract from bbbike, december 5 2026.
mall["bridge"] = [[-1303.79, 922.29], [-1272.33, 924.38]]
for key, pts in [
    (
        339557020,
        [
            [-1242.45, 788.01],
            [-1248.53, 808.13],
            [-1265.03, 863.12],
            [-1267.27, 870.59],
        ],
    ),
    (446784161, [[-1267.27, 870.59], [-1284.52, 929.87]]),
    (33651798, [[-1284.52, 929.87], [-1299.26, 978.74], [-1301.68, 987.07]]),
    (
        4652077,
        [
            [-1301.68, 987.07],
            [-1304.17, 995.33],
            [-1327.47, 1074.58],
            [-1327.66, 1075.21],
            [-1329.57, 1081.86],
            [-1330, 1083.38],
        ],
    ),
]:
    if not any(r["id"] == key for r in roads):
        roads.append(
            {
                "id": key,
                "name": "Queen Street East" if key == 4652077 else "Queen Street West",
                "lanes": 4,
                "one": False,
                "points": pts,
            }
        )
for way in coast:
    points = shorelines.get(way, [])
    if points:
        shore.extend(points[1:] if shore and points[0] == shore[-1] else points)


def grown(old, new):
    """the earlier extract, and beside it what the new one found outside its area."""
    windows = [
        (
            (43.6407061 - north) * 111100,
            (west + 79.3915229) * 80500,
            (43.6407061 - south) * 111100,
            (east + 79.3915229) * 80500,
        )
        for west, south, east, north in old["bounds"]
    ]

    def known(points, margin, tram=False):
        # the same two questions that decided about a feature the first time: where its
        # first node lies, and whether it comes near the district.
        return any(
            (tram or (x1 <= points[0][0] <= x2 and y1 <= points[0][1] <= y2))
            and any(
                x1 + 360 - margin <= x <= x2 - 360 + margin
                and y1 + 360 - margin <= y <= y2 - 360 + margin
                for x, y in points
            )
            for x1, y1, x2, y2 in windows
        )

    margins = {"paths": 20, "trees": 15, "lights": 15, "retail": 0}
    joined = {}
    for key, rows in new.items():
        # the crossings of the first map have no list. scene/build.py knows their streets.
        before = old.get(key, [])
        if key == "bounds":
            joined[key] = before + rows
        elif not isinstance(rows, list) or key == "shore":
            joined[key] = before
        else:
            margin = margins.get(key, 360)
            ids = {r["id"] for r in before if isinstance(r, dict)}
            added = []
            for row in rows:
                if isinstance(row, dict):
                    points = row["points"]
                    if row["id"] in ids:
                        continue
                elif key in ("trees", "lights", "retail"):
                    points = [row[:2]]
                else:
                    points = row[1] if key == "rails" else row
                if not known(points, margin, key == "rails" and row[0] == "tram"):
                    added.append(row)
            joined[key] = before + added
            print(key, len(before), "kept,", len(added), "added")
    return joined


result = {
    "source": "© OpenStreetMap contributors, ODbL 1.0. https://www.openstreetmap.org/copyright",
    "origin": "metres south and east of 43.6407061,-79.3915229",
    "bounds": bounds,
    "mall": mall,
    "details": details,
    "roads": roads,
    "buildings": buildings,
    "trees": trees,
    "lights": lights,
    "shore": shore,
    "rails": rails,
    "paths": paths,
    "parks": parks,
    "piers": piers,
    "elevated": elevated,
    "lots": lots,
    "aisles": aisles,
    "gardens": gardens,
    "platforms": platforms,
    "trails": trails,
}
if retail:
    result["retail"] = retail
if skyline:
    result["skyline"] = skyline
if not details and not any(f.endswith(".pbf") for f in files):
    result.pop("details")
if earlier:
    result = grown(earlier, result)
if not all(result.values()):
    raise ValueError({key: len(val) for key, val in result.items()})
Path(__file__).with_name("toronto.json").write_text(
    json.dumps(result, separators=(",", ":"))
)
