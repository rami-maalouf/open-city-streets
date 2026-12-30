# /// script
# requires-python = "==3.13.*"
# dependencies = []
# ///
"""keep what the cities have measured on their pavements, for the builds of all six maps.

usage: uv run scene/furniture.py <folder with a folder of .csv lists for each city>

each list has the columns lat, lon, kind, detail, size and source, and a .lines.geojson has the lines
of its fences and walls. the result is a street.json beside the facts of each city, in metres:
{ "kinds": [name, ...], "things": [[south, east, kind], ...],
  "lines": [[kind, height or null, [south, east], ...], ...], "gates": [[south, east], ...],
  "trolleys": [[[south, east], ...], ...], "lots": [[[south, east], ...], ...], "aisles": [[[south, east], ...], ...],
  "land": [[kind, [south, east], ...], ...] }
scene/street_set.py moves the things onto the pavement, scene/barriers.py raises the lines, over the
streets of the trolley buses scene/overhead.py hangs their wires, scene/parking.py fills the lots, and
scene/land.py lays the open ground.
sources and licences are in NOTICES.md.
"""

import csv
import json
import sys
from pathlib import Path

from area import BOUNDS

HERE = Path(__file__).parent
# our name for each list. a list that a city does not have is no fault.
LISTS = {
    "bench": "bench", "bin": "bin", "hydrant": "hydrant", "bikerack": "rack", "postbox": "postbox", "newsbox": "newsbox",
    "planter": "planter", "meter": "meter", "shelter": "shelter", "bikeshare": "bikes", "flagpole": "flag",
}  # fmt: skip
# the lines that stand in the way, and what each is made of when nobody says it.
LINES = {"fence": None, "wall": "stone", "retaining_wall": "concrete", "city_wall": "stone", "hedge": "hedge", "guard_rail": "guard"}
MADE = {
    "chain_link": "chain", "wire": "chain", "railing": "bars", "metal": "bars", "metal_bars": "bars", "iron": "bars", "steel": "bars", "wood": "planks",
    "wooden": "planks", "split_rail": "planks", "brick": "brick", "concrete": "concrete", "noise_barrier": "concrete", "flood_wall": "concrete",
}  # fmt: skip
NORTH = 111100


def limits(folder):
    if folder == "toronto":
        return (43.6407061, -79.3915229), BOUNDS
    name = "midtown" if folder == "nyc" else folder
    survey = json.loads((HERE / folder / (name + ".json")).read_text())
    return survey["origin"], survey["bounds"]


def lines(folder, place, inside):
    """fences, walls and hedges: what each is made of, its height and its points."""
    for name, usual in LINES.items():
        path = folder / (name + ".lines.geojson")
        if not path.exists():
            continue
        for shape in json.loads(path.read_text())["features"]:
            points = shape["geometry"]["coordinates"]
            facts = dict(fact.split("=", 1) for fact in shape["properties"].get("detail", "").split("; ") if "=" in fact)
            made = next((MADE[v] for k in ("fence_type", "wall", "material") if (v := facts.get(k)) in MADE), usual)
            try:
                high = round(min(6, float(facts["height"].split()[0])), 2)
            except (KeyError, ValueError):
                high = None
            for line in [points] if isinstance(points[0][0], (int, float)) else points:
                spots = [place(lat, lon) for lon, lat, *_ in line]
                if any(inside(*p) for p in spots):
                    yield [made, high, *spots]


# lines that need no more than their points: the streets with the wires of trolley buses, the edge of each open
# parking lot, and the ways between its cars. toronto.json has the lots of toronto. the open land has a kind.
PLAIN = {"trolleys": "wire_trolley", "lots": "parking_lot", "aisles": "parking_aisle", "land": "open_land"}


def plain(path, place, inside):
    """the points of each line in a file, after its kind if it has one."""
    for shape in json.loads(path.read_text())["features"] if path.exists() else ():
        spots = [place(lat, lon) for lon, lat, *_ in shape["geometry"]["coordinates"]]
        if any(inside(*p) for p in spots):
            yield [*filter(None, [shape["properties"].get("kind")]), *spots]


def main(lists):
    for folder, east in (("toronto", 80450), ("nyc", 84440), ("sf", 88080), ("calgary", 70100), ("beirut", 92220), ("dubai", 100800)):
        (lat, lon), (x0, y0, x1, y1) = limits(folder)
        kinds, things, gates = list(dict.fromkeys(LISTS.values())), set(), set()

        def place(at, on, north=lat, west=lon, wide=east):
            return [round((north - at) * NORTH, 1), round((on - west) * wide, 1)]

        def inside(x, y, edge=(x0, y0, x1, y1)):
            return edge[0] < x < edge[2] and edge[1] < y < edge[3]

        for name, kind in LISTS.items():
            path = lists / folder / (name + ".csv")
            if not path.exists():
                continue
            for row in csv.DictReader(path.open(encoding="utf-8")):
                x, y = place(float(row["lat"]), float(row["lon"]))
                if inside(x, y):
                    things.add((kinds.index(kind), x, y))
        for name in ("gate", "lift_gate", "swing_gate", "sliding_gate", "wicket_gate", "entrance"):
            if (path := lists / folder / (name + ".csv")).exists():
                spots = (place(float(row["lat"]), float(row["lon"])) for row in csv.DictReader(path.open(encoding="utf-8")))
                gates.update(tuple(p) for p in spots if inside(*p))
        rows = [[x, y, kind] for kind, x, y in sorted(things)]
        target = HERE / ("" if folder == "toronto" else folder) / "street.json"
        barriers = list(lines(lists / folder, place, inside))
        more = {key: found for key, name in PLAIN.items() if (found := list(plain(lists / folder / (name + ".lines.geojson"), place, inside)))}
        text = json.dumps(
            {"kinds": kinds, "things": rows, "lines": barriers, "gates": sorted(gates), **more}, separators=(",", ":")
        )
        target.write_text(text.replace("],[", "],\n[") + "\n")
        count = {k: sum(r[2] == i for r in rows) for i, k in enumerate(kinds)}
        print(folder, count, len(barriers), "lines", len(gates), "gates", target.stat().st_size // 1000, "kB")


main(Path(sys.argv[1]))
