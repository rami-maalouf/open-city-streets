# /// script
# requires-python = ">=3.12"
# ///
"""keep what the building survey of the beirut urban lab says about each outline.

usage: uv run scene/beirut/facts.py <folder with the saved attribute pages of the survey>
the outlines in beirut.json carry the same numbers. see README-sources.md for the source.
"""

import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
state = {"Under Construction": "rising", "on-Hold": "rising", "Evicted": "empty"}


def rows(folder):
    for page in sorted(folder.glob("attributes-*.json")):
        for feature in json.loads(page.read_text())["features"]:
            yield feature["attributes"]


def main(folder):
    known = {b["id"] for b in json.loads((HERE / "beirut.json").read_text())["buildings"]}
    districts, out = [], {}
    for row in rows(folder):
        if row["OBJECTID"] not in known:
            continue
        name = row["Sector"].replace("el Tahta", "El-Tahta")
        if name not in districts:
            districts.append(name)
        use = row["GroundFloorUse"] or ""
        ground = "shops" if "Commercial" in use else "garage" if "Parking" in use else ""
        now = next((v for k, v in state.items() if k in (row["Status2022"] or "")), "")
        fact = [districts.index(name), max(0, row["NoofFloor"] or 0), max(0, row["YearCompleted"] or 0), ground, now]
        while fact[-1] in ("", 0) and len(fact) > 1:
            fact.pop()
        out[row["OBJECTID"]] = fact
    text = json.dumps({"districts": districts, "buildings": out}, separators=(",", ":"), ensure_ascii=False)
    (HERE / "facts.json").write_text(text.replace('],"', '],\n"') + "\n")
    print(len(out), "buildings,", len(districts), "districts")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
