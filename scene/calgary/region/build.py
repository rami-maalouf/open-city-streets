# /// script
# requires-python = ">=3.12"
# dependencies = ["shapely==2.2.0", "pyogrio==0.13.0", "pyproj==3.8.0", "numpy==2.5.5"]
# ///
"""build the calgary atlas and its street, rail and airport connections."""

import csv
import gzip
import json
import sys
from itertools import pairwise
from math import atan2, cos, dist, pi, sin
from pathlib import Path

import avenue
import numpy as np
from bridges import lift
from buildings import buildings, outline, survey
from coordinates import BOUNDS, CELLS, CITY, VALLEY, local
from crossings import crossings, walls
from shapely import MultiLineString, Point, STRtree, line_merge
from springs import springs

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from campus import SITE, STOPS, campus
from editions.network import connected, flat, road_segments

ROCKIES = "Rockies · Trans-Canada Highway"
FOOTHILLS = "Foothills · Highway 1A"
CREST = "Scott Lake Hill"
AIRPORT = "Calgary International"
PLACES = {
    ROCKIES: (51.088727, -114.33586),
    FOOTHILLS: (51.168524, -114.30675),
    "Scotsman’s Hill": (51.0365, -114.04762),
    "Crescent Heights": (51.06057, -114.07005),
    "Nose Hill Park": (51.10241, -114.09858),
    "Calgary Tower": (51.04457, -114.06312),
    "Peace Bridge": (51.05494, -114.07927),
    "Prince’s Island Park": (51.05242, -114.07021),
    "Olympic Plaza": (51.04599, -114.05985),
    "East Village": (51.04655, -114.04992),
    "Scotiabank Saddledome": (51.03729, -114.05228),
    "Stampede Park": (51.03473, -114.0532),
    "Inglewood": (51.03997, -114.02965),
    "Calgary Zoo": (51.04733, -114.02598),
    "Kensington": (51.05276, -114.08542),
    "McMahon Stadium": (51.07022, -114.12149),
    "University of Calgary": (51.07837, -114.12831),
    "Bowness Park": (51.09827, -114.22046),
    "Canada Olympic Park": (51.0804, -114.21504),
    "Tuscany": (51.13452, -114.23568),
    "Calaway Park": (51.08594, -114.35546),
    "Springbank Airport": (51.1058, -114.3709),
    "Mount Royal University": (51.01132, -114.13117),
    "Chinook Centre": (50.99752, -114.07436),
    "Heritage Park": (50.9823, -114.09758),
    "Fish Creek Provincial Park": (50.9344, -114.08455),
    "Saddletowne": (51.12524, -113.94834),
    "CrossIron Mills": (51.20258, -113.99445),
    "Chestermere": (51.05273, -113.82525),
    "Cochrane": (51.18905, -114.46705),
    "Bragg Creek": (50.95196, -114.56447),
    # the highest place of the highway. the bow valley and its mountains open behind it.
    CREST: (51.1464, -114.7319),
    "Morley": (51.16165, -114.85215),
    "Kananaskis": (51.1049, -115.0212),
    "Exshaw": (51.06165, -115.16135),
    "Lac des Arcs": (51.0513, -115.1569),
    "Canmore": (51.08935, -115.3591),
    # the main street begins here, and cascade mountain stands at its end.
    "Banff": (51.174621, -115.57105),
    "Banff Springs Hotel": (51.164506, -115.563691),
    # the lookout over the river to the hotel.
    "Surprise Corner": (51.167714, -115.559054),
    # the road beside the third lake, where mount rundle stands above the water.
    "Vermilion Lakes": (51.176752, -115.631484),
    # the bend with the view over the town.
    "Mount Norquay": (51.197417, -115.588337),
    "Two Jack Lake": (51.244431, -115.496629),
    AIRPORT: (51.13069, -114.00803),
}
# what a driver sees who starts at one of these places in the park.
HOTEL, RUNDLE = (51.16455, -115.5626), (51.15237, -115.50151)
VIEWS = {
    "Banff": (51.229, -115.56294),
    "Banff Springs Hotel": HOTEL,
    "Surprise Corner": HOTEL,
    "Vermilion Lakes": RUNDLE,
    "Mount Norquay": RUNDLE,
    "Two Jack Lake": RUNDLE,
}
# most of them stand right behind a corner. on banff avenue the crossing for walkers comes first.
AHEAD = {"Banff": 18, "Surprise Corner": 14}
TARGETS = {key: local(*p) for key, p in PLACES.items()}
# west of the city these towns have all their streets. between them only the roads that lead somewhere are kept.
TOWNS = [TARGETS[name] for name in ("Cochrane", "Bragg Creek", "Morley", "Exshaw", "Canmore", "Banff")]
LOCAL = ("residential", "unclassified", "living_street", "service")


def yyc(cache, places):
    with (cache / "runways.csv").open() as file:
        rows = {
            row["le_ident"]: row
            for row in csv.DictReader(file)
            if row["airport_ident"] == "CYYC" and row["closed"] == "0"
        }
    strips = []
    # begin on runway 29 looking toward the front ranges.
    for key in ("11", "17R", "17L"):
        row = rows[key]
        first, last = ("he", "le") if key == "11" else ("le", "he")
        name = [row[side + "_ident"] for side in (first, last)]
        coords = [
            local(
                float(row[side + "_latitude_deg"]), float(row[side + "_longitude_deg"])
            )
            for side in (first, last)
        ]
        strips.append([*name, *flat(coords), round(float(row["width_ft"]) * 0.3048, 1)])
    return {
        "id": "YYC",
        "name": AIRPORT,
        "access": next(p[1:] for p in places if p[0] == AIRPORT),
        "runways": strips,
    }


def ctrain(cache, rails):
    lines = {
        "2653243": ("CTrain Red Line", "#d52139"),
        "1924533": ("CTrain Blue Line", "#1975ba"),
    }
    relations = json.loads((cache / "metro.json").read_text())
    routes, tracks, elevated = [], [], []
    for relation, (name, color) in lines.items():
        tags, ids = relations[relation]
        segments = [rails[way][1] for way in ids]
        track = line_merge(MultiLineString(segments))
        if track.geom_type != "LineString" or track.length < 24000:
            raise ValueError(f"check disconnected route {tags['name']}")
        tracks.append(track)
        routes.append([name, color, flat(track.simplify(0.9).coords)])
        for way in ids:
            tags, path = rails[way]
            if tags.get("bridge", "no") != "no":
                elevated.append(flat(path))
    stops = []
    for name, x, z in json.loads((cache / "stations.json").read_text()):
        if not any(line.dwithin(Point(x, z), 72) for line in tracks):
            continue
        if not any(name == label and dist((x, z), p) < 180 for label, *p in stops):
            stops.append([name, x, z])
    print("ctrain stations", len(stops), flush=True)
    return {"transit": routes, "stations": stops, "elevated": elevated}


def westbound(roads, places, pin, road):
    # put the car on the westbound carriageway rather than relying on the
    # nearest lane of the divided highway or the direction of the previous trip.
    point = next(p for p in places if p[0] == pin)
    _, x, z = point
    for name, width, layer, one, path in roads:
        if name != road or layer or not one:
            continue
        for i, (a, b) in enumerate(pairwise(zip(path[::2], path[1::2]))):
            if pin == ROCKIES and b == (x, z) and b[1] - a[1] > 450:
                # insert an approach node before the exit ramp separates.
                f = 380 / dist(a, b)
                a = tuple(round(q + f * (p - q), 1) for p, q in zip(a, b))
                path[2 * i + 2 : 2 * i + 2] = a
                point[1:] = a
                x, z = a
            if a == (x, z) and b[1] - z > 50:
                length = dist(a, b)
                dx, dz = (b[0] - x) / length, (b[1] - z) / length
                offset = 1.8
                return [
                    x + dx * 6 - dz * offset,
                    z + dz * 6 + dx * offset,
                    atan2(dx, -dz),
                ]
    raise ValueError("mountain viewpoint has lost its westbound road")


def facing(roads, places, pin, view, ahead=4):
    """a place in the right lane of the road, some metres ahead of a pin, in the direction that looks at the view."""
    _, *here = next(p for p in places if p[0] == pin)
    here, best = tuple(here), None
    aim = atan2(view[0] - here[0], here[1] - view[1])
    for _, width, layer, one, path in roads:
        points = list(zip(path[::2], path[1::2]))
        for a, b in [*pairwise(points), *([] if one else pairwise(points[::-1]))]:
            if a != here or layer:
                continue
            heading = atan2(b[0] - a[0], a[1] - b[1])
            if best is None or cos(heading - aim) > cos(best[2] - aim):
                # one lane, one lane for each direction, or the outer one of two.
                right = 0 if one and width < 8 else width / 4 if one or width < 13 else 3 * width / 8
                best = [round(a[0] + ahead * sin(heading) + right * cos(heading), 1), round(a[1] - ahead * cos(heading) + right * sin(heading), 1), heading]
    return best


def beside(houses, blocks):
    """the houses without those in the way of a model, and the blocks of the model after them. a seventh number says
    that such a block is not drawn as a house. a block above a road is nothing that a car could hit."""
    solid = [block[:6] for block in blocks if len(block) < 12]
    way = STRtree([outline(block) for block in solid])
    return [house for house in houses if not len(way.query(outline(house), predicate="intersects"))] + [[*block, 1] for block in solid]


def leads(kind, path):
    beyond = all(z > CITY[3] for _, z in path)
    return not beyond or kind not in LOCAL or any(dist(end, town) < 4500 for end in (path[0], path[-1]) for town in TOWNS)


def build(cache):
    roads, rails = [], {}
    with (cache / "features.jsonl").open() as file:
        for row in file:
            ident, tags, path = json.loads(row)
            if "highway" in tags and leads(tags["highway"], path):
                if "name" in tags:
                    tags.setdefault("name:en", tags["name"])
                roads.extend(road_segments(tags, path, BOUNDS, TARGETS))
            if "railway" in tags:
                rails[ident] = tags, path
    roads = avenue.in_one(roads)
    # keep regional service-road selection independent of the campus stops.
    roads, places = connected(roads, TARGETS["Calgary Tower"], TARGETS | STOPS)
    print("connected roads", len(roads), flush=True)
    positions = {name: (x, z) for name, x, z in places}

    def downtown(name):
        x, z = positions[name]
        return atan2(-x, z)

    towns = np.load(cache / "houses.npy")
    towns = towns[[any(dist(p, town) < 4500 for town in TOWNS) for p in towns[:, :2]]]
    lots = np.concatenate([*survey(cache / "lidar" / "Buildings_3D.gdb"), towns])
    university = campus(cache, roads, lots)
    # remove generic boxes only after regional sampling, keeping nearby blocks stable.
    regional = [b for b in buildings(lots, roads) if not SITE.contains(Point(b[:2]))]
    # what stands in the way of a car there, see roadside.py for the models themselves.
    hotel, animals = springs(), crossings(roads)
    regional = beside(regional, [*hotel["blocks"], *(wall for bridge in animals for wall in walls(bridge)), *avenue.blocks(roads)])
    # from the university court loop, look along the footbridge into taylor quad.
    x, z = positions["University of Calgary"]
    heading = atan2(-3376.4 - x, z - 4686.4)
    data = {
        "bounds": BOUNDS,
        # the second grid of heights, see raster.py.
        "valley": {"bounds": VALLEY, "cells": CELLS},
        "roads": roads,
        "places": places,
        "driveStarts": {
            "University of Calgary": [x, z, heading],
            "MacEwan Hall": [-3522.1, 4773.55, -0.14],
            "Olympic Oval": [-3347.8, 4917.4, -2.06],
            "Schulich School of Engineering": [-3747.2, 4591.3, pi],
            "Cascade Hall": [-3188.5, 5134.2, -1.77],
            "University Station": [-3586.5, 4231.9, -1.37],
            ROCKIES: westbound(roads, places, ROCKIES, "Trans-Canada Highway"),
            CREST: westbound(roads, places, CREST, "Trans-Canada Highway"),
            FOOTHILLS: westbound(roads, places, FOOTHILLS, "Highway 1A"),
            **{pin: facing(roads, places, pin, local(*view), AHEAD.get(pin, 4)) for pin, view in VIEWS.items()},
        },
        "flyoverHeadings": {
            **{name: pi for name in STOPS},
            ROCKIES: pi,
            FOOTHILLS: pi,
            CREST: pi,
            # the bow valley leads on to the west. everywhere else a mountain stands in the way of an aircraft.
            **{pin: 2.93 for pin in VIEWS},
            "Two Jack Lake": 1.03,
            "Scotsman’s Hill": downtown("Scotsman’s Hill"),
            "Crescent Heights": downtown("Crescent Heights"),
            "Calgary Zoo": downtown("Calgary Zoo"),
            "Nose Hill Park": downtown("Nose Hill Park"),
        },
        "airports": [yyc(cache, places)],
        **ctrain(cache, rails),
        "buildings": regional,
        # single things with a model of their own. roadside.py puts each into the square in which it stands.
        "models": [["springs", hotel], *(["crossing", bridge] for bridge in animals)],
        "campus": dict(university, stops=list(STOPS)),
        "flyoverLead": {**{name: 2900 for name in STOPS}, "Banff": 3000, "Banff Springs Hotel": 2200, "Surprise Corner": 2200},
        "placeViews": {"University of Calgary": [-3900, 3990, -2980, 5820]},
    }
    # a railway of its own lies below some bridges.
    freight = [path for tags, path in rails.values() if tags["railway"] == "rail" and tags.get("bridge", "no") == "no"]
    lift(roads, freight, CITY[3])
    raw = json.dumps(
        data, separators=(",", ":"), ensure_ascii=False, allow_nan=False
    ).encode()
    Path(__file__).with_name("world.json.gz").write_bytes(
        gzip.compress(raw, compresslevel=7, mtime=0)
    )


if __name__ == "__main__":
    build(Path(sys.argv[1]))
