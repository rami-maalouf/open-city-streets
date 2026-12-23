# /// script
# requires-python = "==3.13.*"
# dependencies = []
# ///
"""keep what the cities have measured on their pavements, for the builds of all six maps.

usage: uv run scene/furniture.py <folder with a folder of .csv lists for each city>

each list has the columns lat, lon, kind, detail, size and source. the result is a street.json
beside the facts of each city: { "kinds": [name, ...], "things": [[south, east, kind], ...] } in
metres. scene/street_set.py moves them onto the pavement. sources and licences are in NOTICES.md.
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
    "planter": "planter", "meter": "meter", "shelter": "shelter", "bikeshare": "bikes",
}  # fmt: skip
NORTH = 111100


def limits(folder):
    if folder == "toronto":
        return (43.6407061, -79.3915229), BOUNDS
    name = "midtown" if folder == "nyc" else folder
    survey = json.loads((HERE / folder / (name + ".json")).read_text())
    return survey["origin"], survey["bounds"]


def main(lists):
    for folder, east in (("toronto", 80450), ("nyc", 84440), ("sf", 88080), ("calgary", 70100), ("beirut", 92220), ("dubai", 100800)):
        (lat, lon), (x0, y0, x1, y1) = limits(folder)
        kinds, things = list(dict.fromkeys(LISTS.values())), set()
        for name, kind in LISTS.items():
            path = lists / folder / (name + ".csv")
            if not path.exists():
                continue
            for row in csv.DictReader(path.open(encoding="utf-8")):
                x, y = (lat - float(row["lat"])) * NORTH, (float(row["lon"]) - lon) * east
                if x0 < x < x1 and y0 < y < y1:
                    things.add((kinds.index(kind), round(x, 1), round(y, 1)))
        rows = [[x, y, kind] for kind, x, y in sorted(things)]
        target = HERE / ("" if folder == "toronto" else folder) / "street.json"
        text = json.dumps({"kinds": kinds, "things": rows}, separators=(",", ":"))
        target.write_text(text.replace("],[", "],\n[") + "\n")
        print(folder, len(rows), {k: sum(r[2] == i for r in rows) for i, k in enumerate(kinds)}, target.stat().st_size // 1000, "kB")


main(Path(sys.argv[1]))
