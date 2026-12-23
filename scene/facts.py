# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy", "pyshp", "shapely==2.2.0"]
# ///
"""keep in one short row what public surveys say about each building of a city.

usage: uv run scene/facts.py <toronto|nyc|sf|calgary|dubai> <folder with the saved surveys>
a row holds the district, the floors, the year, the use of the ground floor, the state, the
use, the material and the colour. what nobody knows stays empty, and scene/styles.py then
asks the district and the seed. beirut has a survey of its own, see scene/beirut/facts.py.
the sources and their licences are in NOTICES.md.
"""

import colorsys
import io
import json
import re
import sys
import zipfile
from pathlib import Path

import numpy as np
import shapefile
from shapely import Point, Polygon, STRtree
from shapely.geometry import shape

SCENE = Path(__file__).resolve().parent
# where the map data of a city is, and how it turns degrees into metres south and east.
cities = {
    "toronto": ("toronto.json", 43.6407061, -79.3915229, 111100, 80500),
    "nyc": ("nyc/midtown.json", 40.7579, -73.9855, 111100, 84440),
    "dubai": ("dubai/dubai.json", 25.1972, 55.2744, 110780, 100800),
    "sf": ("sf/sf.json", 37.794, -122.397, 111000, 88080),
    "calgary": ("calgary/calgary.json", 51.047, -114.064, 111200, 70000),
}
uses = {
    "house": "house semidetached_house detached terrace residential bungalow farm",
    "flats": "apartments dormitory",
    "office": "office government",
    "shops": "retail commercial kiosk supermarket mall",
    "hotel": "hotel",
    "works": "industrial warehouse service hangar shed garage garages parking barn storage_tank",
    "civic": "school university college hospital public civic train_station library museum fire_station kindergarten",
    "church": "church cathedral chapel synagogue mosque temple",
}
use_of = {tag: use for use, tags in uses.items() for tag in tags.split()}
made_of = {
    tag: made
    for made, tags in {
        "brick": "brick",
        "glass": "glass mirror",
        "stone": "stone limestone sandstone marble granite",
        "concrete": "concrete cement_block concrete_block",
        "metal": "metal steel",
        "render": "plaster stucco plastered",
        "wood": "wood siding timber timber_framing",
    }.items()
    for tag in tags.split()
}
# people write the name of a colour on the map. these are the walls that they mean.
paints = {
    "red": "875a4c", "beige": "c4b190", "white": "d8d5cc", "grey": "8e8d89", "gray": "8e8d89", "black": "323335", "brown": "6b5243", "lightgrey": "b2b1ac",
    "orange": "97705a", "yellow": "bfa25f", "blue": "6f8ca3", "darkgrey": "5b5b5a", "darkgray": "5b5b5a", "lightgray": "b2b1ac", "tan": "bba27c", "green": "5d7560",
}


def tint(tag):
    """a colour of the map as a wall can have it: never pure white, black or neon."""
    tag = paints.get(tag.strip().lower().replace("_", ""), tag.strip().lstrip("#"))
    if not re.fullmatch(r"[0-9a-fA-F]{6}", tag):
        return ""
    h, light, s = colorsys.rgb_to_hls(*(int(tag[i : i + 2], 16) / 255 for i in (0, 2, 4)))
    r, g, b = colorsys.hls_to_rgb(h, min(0.82, max(0.16, light)), min(0.42, s))
    return "".join(f"{round(c * 255):02x}" for c in (r, g, b))


def number(text):
    found = re.match(r"\d+", str(text or ""))
    return int(found[0]) if found else 0


class Survey:
    def __init__(self, city, folder):
        path, *self.frame = cities[city]
        self.folder, self.home = folder, SCENE if city == "toronto" else SCENE / city
        self.data = json.loads((SCENE / path).read_text())
        self.shapes = {}
        for b in self.data["buildings"]:
            outline = Polygon(b["points"])
            self.shapes[b["id"]] = outline if outline.is_valid else outline.buffer(0)
        self.keys = list(self.shapes)
        self.tree = STRtree(list(self.shapes.values()))
        self.spots = np.array([s.representative_point().coords[0] for s in self.shapes.values()])
        self.rows = {key: {} for key in self.keys}

    def metres(self, lon, lat):
        lat0, lon0, north, east = self.frame
        return (lat0 - lat) * north, (lon - lon0) * east

    def at(self, spots, reach=0.0):
        """the building at each spot, or the nearest one within reach."""
        points = [Point(s) for s in spots]
        found = {}
        for i, j in zip(*self.tree.query(points, predicate="within")):
            found[int(i)] = self.keys[j]
        if reach:
            left = [i for i in range(len(points)) if i not in found]
            near = self.tree.query_nearest([points[i] for i in left], max_distance=reach, all_matches=False)
            found |= {left[i]: self.keys[j] for i, j in zip(*near)}
        return found

    def districts(self, zones):
        """the name of the first zone around each building."""
        for name, zone in zones:
            corners = [np.column_stack(self.metres(*np.array(r)[:, :2].T)) for part in getattr(zone, "geoms", [zone]) for r in [part.exterior.coords]]
            for ring in corners:
                area = Polygon(ring)
                for i in STRtree([Point(p) for p in self.spots]).query(area if area.is_valid else area.buffer(0), predicate="contains"):
                    self.rows[self.keys[i]].setdefault("district", name.strip())

    def years(self, spots, years, reach):
        for i, key in self.at(spots, reach).items():
            if years[i] and not self.rows[key].get("year"):
                self.rows[key]["year"] = years[i]

    def map(self):
        """what the open map says, first about the outline itself and then about its largest part."""
        areas, _ = json.loads((self.folder / "osm.json").read_text())
        largest = {}
        for key, rings, tags in areas:
            row = self.rows.get(key)
            if row is None and "building:part" in tags and len(rings[0]) > 3:
                part = Polygon(rings[0])
                owner = self.at([part.representative_point().coords[0]] if part.is_valid else [])
                if owner and part.area > largest.get(owner[0], (0,))[0]:
                    largest[owner[0]] = part.area, tags
            if row is not None:
                self.note(row, tags)
        for key, (_, tags) in largest.items():
            self.note(self.rows[key], tags)

    def note(self, row, tags):
        kind = tags.get("building", "")
        if tags.get("amenity") == "place_of_worship":
            kind = "church"
        elif tags.get("tourism") in ("hotel", "museum"):
            kind = tags["tourism"]
        elif tags.get("amenity") in use_of:
            kind = tags["amenity"]
        found = {
            "floors": number(tags.get("building:levels")),
            "year": number(tags.get("start_date") or tags.get("built_date")),
            "state": "rising" if kind == "construction" else "",
            "use": use_of.get(kind, ""),
            "made": made_of.get(tags.get("building:material", ""), ""),
            "colour": tint(tags.get("building:colour", "")),
        }
        for name, value in found.items():
            if value and not row.get(name):
                row[name] = value

    def save(self):
        names = [r["district"] for r in self.rows.values() if "district" in r]
        districts = list(dict.fromkeys(names))
        out = {}
        for key, r in self.rows.items():
            year = r.get("year", 0)
            fact = [
                districts.index(r["district"]) if "district" in r else "", min(200, r.get("floors", 0)), year if 1700 < year < 2040 else 0,
                r.get("ground", ""), r.get("state", ""), r.get("use", ""), r.get("made", ""), r.get("colour", ""),
            ]
            while fact and fact[-1] in ("", 0) and len(fact) > 1:
                fact.pop()
            if fact != [""]:
                out[key] = fact
        text = json.dumps({"districts": districts, "buildings": out}, separators=(",", ":"), ensure_ascii=False)
        (self.home / "facts.json").write_text(text.replace('],"', '],\n"') + "\n")
        print(len(out), "of", len(self.rows), "buildings,", len(districts), "districts")


def zones(path, *names):
    for feature in json.loads(path.read_text())["features"]:
        name = next((feature["properties"][n] for n in names if feature["properties"].get(n)), None)
        if name and feature["geometry"]:
            yield name, shape(feature["geometry"])


def toronto(survey):
    folder = survey.folder
    # a shopping street says more than the neighbourhood that it runs through.
    survey.districts(zones(folder / "bia.geojson", "AREA_NAME"))
    survey.districts(zones(folder / "neighbourhoods.geojson", "AREA_NAME"))
    with zipfile.ZipFile(folder / "heritage-register.zip") as z:
        name = next(n[:-4] for n in z.namelist() if n.endswith(".shp"))
        register = shapefile.Reader(**{k: io.BytesIO(z.read(f"{name}.{k}")) for k in ("shp", "dbf", "shx")})
        spots, years = [], []
        for item in register.iterShapeRecords(fields=["CONSTRUCTI", "YEAR_DEMOL"]):
            if item.shape.points and not str(item.record[1] or "").strip():
                spots.append(survey.metres(*item.shape.points[0]))
                # the register holds old buildings, also where it leaves the year open.
                years.append(number(re.sub(r"\D*(\d{4}).*", r"\1", str(item.record[0] or ""))) or 1900)
    survey.years(spots, years, 9)
    survey.map()


if __name__ == "__main__":
    survey = Survey(sys.argv[1], Path(sys.argv[2]))
    {"toronto": toronto}[sys.argv[1]](survey)
    survey.save()
