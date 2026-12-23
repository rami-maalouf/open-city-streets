# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy", "osmium==4.2.0", "pyshp", "shapely==2.2.0"]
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
import osmium
import shapefile
from shapely import Point, Polygon, STRtree, total_bounds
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


# the tags that make an object of the map worth keeping.
kept = "building", "building:part", "shop", "amenity", "tourism", "place"
# what turns the ground floor behind a point of the map into a shop.
trades = {"restaurant", "cafe", "fast_food", "bar", "pub", "bank", "pharmacy", "ice_cream", "food_court"}


def extract(source, place, box):
    """the areas and the points of an open map around a city, in its metres."""
    x0, y0, x1, y1 = box
    areas, nodes = [], []
    files = osmium.FileProcessor(str(source)).with_locations("flex_mem").with_areas()
    for item in files.with_filter(osmium.filter.KeyFilter(*kept)):
        tags = dict(item.tags)
        if item.is_node():
            x, y = place(item.location.lon, item.location.lat)
            if x0 <= x <= x1 and y0 <= y <= y1:
                nodes.append([round(x, 2), round(y, 2), tags])
        elif item.is_area():
            rings = [[[round(c, 2) for c in place(n.lon, n.lat)] for n in ring] for ring in item.outer_rings()]
            if any(x0 <= x <= x1 and y0 <= y <= y1 for ring in rings for x, y in ring):
                areas.append([item.orig_id(), rings, tags])
    return areas, nodes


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
        self.spots = STRtree([s.representative_point() for s in self.shapes.values()])
        self.rows = {key: {} for key in self.keys}
        saved = folder / "osm.json"
        if not saved.exists():
            x0, y0, x1, y1 = total_bounds(self.tree.geometries)
            source = next((*folder.glob("*.osm.pbf"), *folder.glob("*.osm")))
            saved.write_text(json.dumps(extract(source, self.metres, (x0 - 60, y0 - 60, x1 + 60, y1 + 60)), separators=(",", ":"), ensure_ascii=False))
        self.areas, self.nodes = json.loads(saved.read_text())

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

    def fill(self, key, **found):
        """keep what is new. the first survey that knows something is right."""
        row = self.rows[key]
        row |= {name: value for name, value in found.items() if value and not row.get(name)}

    def inside(self, zone):
        """the buildings that stand in an area of a survey."""
        for part in getattr(zone, "geoms", [zone]):
            area = Polygon(np.column_stack(self.metres(*np.array(part.exterior.coords)[:, :2].T)))
            for i in self.spots.query(area if area.is_valid else area.buffer(0), predicate="contains"):
                yield self.keys[i]

    def districts(self, zones):
        """the name of the first zone around each building."""
        for name, zone in zones:
            for key in self.inside(zone):
                self.fill(key, district=name.strip())

    def places(self, spots):
        """the nearest named place, for a building that no zone holds."""
        names = list(spots)
        near = STRtree([Point(spots[n]) for n in names]).nearest(self.spots.geometries)
        for key, i in zip(self.keys, near):
            self.fill(key, district=names[i])

    def years(self, spots, years, reach):
        for i, key in self.at(spots, reach).items():
            self.fill(key, year=years[i])

    def shops(self, spots, reach):
        for key in self.at(spots, reach).values():
            self.fill(key, ground="shops")

    def map(self):
        """what the open map says, first about the outline itself and then about its largest part."""
        areas, nodes = self.areas, self.nodes
        self.shops([n[:2] for n in nodes if "shop" in n[2] or n[2].get("amenity") in trades], 3)
        largest = {}
        for key, rings, tags in areas:
            if key not in self.rows and "building:part" in tags and len(rings[0]) > 3:
                part = Polygon(rings[0])
                owner = self.at([part.representative_point().coords[0]] if part.is_valid else [])
                if owner and part.area > largest.get(owner[0], (0,))[0]:
                    largest[owner[0]] = part.area, tags
            if key in self.rows:
                self.note(key, tags)
        for key, (_, tags) in largest.items():
            self.note(key, tags)

    def note(self, key, tags):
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
        self.fill(key, **found)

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


def rows(path):
    """a survey as rows, each with its outline or its point."""
    for row in json.loads(path.read_text()):
        spot = next((row.pop(k) for k in ("the_geom", "polygon", "multipolygon", "point") if row.get(k)), None)
        yield row, spot and shape(spot)


def word(text, words):
    """the first of our words that stands in the text of a survey."""
    text = str(text or "").lower()
    return min((w for w in words if w in text), key=text.index, default="")


def nyc(survey):
    folder = survey.folder
    # the class of a lot starts with a letter: https://www.nyc.gov/assets/finance/jump/hlpbldgcode.html
    classes = {k: use for use, letters in {
        "house": "AB", "flats": "CDRS", "hotel": "H", "shops": "K", "office": "OL", "works": "EFG", "civic": "IJPWYNQTU", "church": "M",
    }.items() for k in letters}
    stones = {"brownstone": "brownstone", "brick": "brick", "limestone": "stone", "marble": "stone", "granite": "stone", "stone": "stone",
        "terra cotta": "stone", "stucco": "render", "glass": "glass", "curtain wall": "glass", "metal": "metal", "concrete": "concrete"}
    lots = {round(float(r["bbl"])): r for r, _ in rows(folder / "pluto.json")}
    walls = {r.get("bin"): stones.get(word(r.get("exterior_wall_type_s_"), stones), "") for r, _ in rows(folder / "facades.json")}
    for r, area in rows(folder / "landmarks.json"):
        for key in survey.inside(area):
            survey.fill(key, made=stones.get(word(r.get("mat_prim"), stones), ""), year=number(r.get("date_low")), use="house" if r.get("build_type") == "Row House" else "")
            if "Upper" in r.get("hist_dist", "") or "Central Park West" in r.get("hist_dist", ""):
                survey.fill(key, district=r["hist_dist"].replace(" Historic District", ""))
    prints = sorted(((r, area) for r, area in rows(folder / "footprints.json") if area), key=lambda p: -p[1].area)
    owners = survey.at([survey.metres(*area.representative_point().coords[0]) for _, area in prints], 2)
    for i, key in sorted(owners.items()):
        r = prints[i][0]
        lot = lots.get(round(float(r.get("mappluto_bbl") or r.get("base_bbl") or 0)), {})
        alone = lot.get("numbldgs") == "1"
        survey.fill(key, year=number(r.get("construction_year")), made=walls.get(r.get("bin"), ""), use=classes.get(lot.get("bldgclass", " ")[0], ""),
            floors=number(lot.get("numfloors")) if alone else 0)
    survey.shops([survey.metres(float(r["longitude"]), float(r["latitude"])) for r, _ in rows(folder / "storefronts.json") if r.get("latitude")], 8)
    survey.map()
    survey.places({n[2]["name"]: n[:2] for n in survey.nodes if n[2].get("place") in ("neighbourhood", "quarter", "suburb")})


def sf(survey):
    folder = survey.folder
    survey.districts((r["name"], area) for r, area in rows(folder / "neighbourhoods.json"))
    words = {"glass": "glass", "brick": "brick", "stone": "stone", "terra": "stone", "marble": "stone", "granite": "stone", "concrete": "concrete", "alum": "metal"}
    for r, area in rows(folder / "tall.json"):
        for key in survey.inside(area) if area else ():
            survey.fill(key, year=number(r.get("date")), floors=number(r.get("stories_above_grade")), made=words.get(word(r.get("facade_material"), words), ""))
    kinds = {"flat": "flats", "apartment": "flats", "condominium": "flats", "live/work": "flats", "dwelling": "house", "town house": "house", "office": "office",
        "bank": "office", "store": "shops", "commercial": "shops", "hotel": "hotel", "church": "church", "industrial": "works", "garage": "works", "school": "civic", "clubs": "civic"}
    roll = [(r, spot) for r, spot in rows(folder / "roll.json") if spot]
    for i, key in survey.at([survey.metres(*spot.coords[0]) for _, spot in roll], 6).items():
        r = roll[i][0]
        kind = r.get("property_class_code_definition", "")
        survey.fill(key, year=number(r.get("year_property_built")), use=kinds.get(word(kind, kinds), ""), ground="shops" if "Store" in kind else "",
            floors=0 if "Condo" in kind else number(r.get("number_of_stories")))
    for r, area in rows(folder / "landuse.json"):
        if area and float(r.get("retail") or 0) > 0:
            for key in survey.inside(area):
                survey.fill(key, ground="shops")
    survey.map()


def calgary(survey):
    folder = survey.folder
    survey.districts((r["name"].title(), area) for r, area in rows(folder / "communities.json"))
    old = [(r, spot) for r, spot in rows(folder / "historic.json") if spot and r.get("is_domlished") == "No"]
    survey.years([survey.metres(*spot.coords[0]) for _, spot in old], [number(r.get("construction_yr")) for r, _ in old], 9)
    kinds = {"Residential Garage": "works", "Parking Garages": "works", "Religious": "church", "School Colleges": "civic"}
    roofs = [(r["bldg_code_desc"], area) for r, area in rows(folder / "roofs.json") if area]
    for i, key in survey.at([survey.metres(*area.representative_point().coords[0]) for _, area in roofs], 1).items():
        survey.fill(key, use=kinds.get(roofs[i][0], ""), state="rising" if roofs[i][0] == "Building Under Construction" else "")
    survey.map()
    for r, area in rows(folder / "assessments.json"):
        code = r.get("sub_property_use", "")
        for key in survey.inside(area) if area else ():
            survey.fill(key, year=number(r.get("year_of_construction")), use="house" if code[:2] == "R1" else "flats" if code[:1] == "R" else "")
    trades = "FOOD SERVICE", "RETAIL DEALER", "PERSONAL SERVICE", "DRINKING"
    sold = [survey.metres(*spot.coords[0]) for r, spot in rows(folder / "licences.json") if spot and any(t in r["licencetypes"] for t in trades)]
    survey.shops(sold, 6)


def dubai(survey):
    # the map knows few districts here, so these are the middles of the ones that look different.
    survey.map()
    spots = {
        "Downtown Dubai": (55.2760, 25.1960), "Old Town": (55.2785, 25.1925), "Boulevard": (55.2720, 25.1915), "Business Bay": (55.2650, 25.1850),
        "City Walk": (55.2630, 25.2075), "Al Wasl": (55.2550, 25.1990), "Jumeirah": (55.2560, 25.2110), "Al Satwa": (55.2740, 25.2170),
        "DIFC": (55.2810, 25.2110), "Trade Centre": (55.2850, 25.2200), "Zabeel": (55.2900, 25.2020),
    }
    survey.places({name: survey.metres(*spot) for name, spot in spots.items()})


if __name__ == "__main__":
    survey = Survey(sys.argv[1], Path(sys.argv[2]))
    {"toronto": toronto, "nyc": nyc, "sf": sf, "calgary": calgary, "dubai": dubai}[sys.argv[1]](survey)
    survey.save()
