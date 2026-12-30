# /// script
# requires-python = ">=3.12"
# dependencies = ["shapely==2.2.0"]
# ///
"""join the playable downtown survey to the public road network of southern ontario."""

import json
import sys
from itertools import pairwise
from math import dist
from pathlib import Path

from coordinates import BOUNDS, local
from shapely import LineString, box, get_parts

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scene"))
from editions.network import connected, number, road_segments

# choose the nearest point that has roads in both directions to bremner.
TOWNS = {
    "Hamilton": (43.2561, -79.8721),
    "Waterloo": (43.4642, -80.5221),
    "Mississauga": (43.5888, -79.6438),
    "Brampton": (43.6861, -79.7594),
    "Oakville": (43.4454, -79.6696),
    "Burlington": (43.3251, -79.7990),
    "Milton": (43.5130, -79.8844),
    "Etobicoke": (43.6438, -79.5309),
    "North York": (43.7681, -79.4130),
    "Scarborough": (43.7753, -79.2577),
    "Vaughan": (43.7941, -79.5278),
    "Markham": (43.8555, -79.3376),
    "Richmond Hill": (43.8753, -79.4393),
    "Pickering": (43.8381, -79.0867),
    "Ajax": (43.8501, -79.0202),
    "Whitby": (43.8805, -78.9420),
    "Oshawa": (43.8974, -78.8642),
    "Newmarket": (44.0539, -79.4585),
    "Guelph": (43.5440, -80.2498),
    "Kitchener": (43.4514, -80.4927),
    "Cambridge": (43.3592, -80.3144),
    "Pearson Airport": (43.6821, -79.6143),
    "Port Credit": (43.5511, -79.5856),
    "High Park": (43.6537, -79.4661),
    "York University": (43.7735, -79.5006),
    "Canada’s Wonderland": (43.8423, -79.5356),
    "Ontario Tech University": (43.9458, -78.8959),
    "Aurora": (44.0005, -79.4672),
    "Stouffville": (43.9706, -79.2466),
    "Bolton": (43.8803, -79.7385),
    "Georgetown": (43.6509, -79.9258),
    "Port Perry": (44.1042, -78.9426),
    "Bowmanville": (43.9122, -78.6876),
    "Uxbridge": (44.1094, -79.1229),
    "Sutton": (44.3044, -79.3577),
    "Beaverton": (44.4302, -79.1541),
    "King City": (43.9294, -79.5277),
    "Sharon": (44.1011, -79.4413),
}
START = (21.745, -268.604)
STOPS = {
    "McMaster University": (42031.5, 42213.9),
    "University of Waterloo": (19099.1, 92382.8),
    "Toronto · CN Tower": START,
    **{name: local(*point) for name, point in TOWNS.items()},
    "Ron Joyce Stadium": (41544.5, 42340.6),
    "McMaster · Main Street West": (42470.9, 42449.5),
    "Waterloo · Student Life Centre": (18888.2, 92818.4),
    "Waterloo · Davis Centre": (18680.7, 92528.5),
}


def network(cache):
    district = json.loads((ROOT / "deck/district.json").read_text())
    core = district["bounds"]
    boundary = box(*core)
    n, e, s, w = core
    seam = {}
    roads = []

    def on_edge(x, z):
        return x in (n, s) or z in (e, w)

    # these are the streets players already see. in particular, the expressway
    # above lake shore has its own ramps and must not join the junctions below.
    for road in district["roads"]:
        points = [(round(x, 1), round(z, 1)) for x, z in road["points"]]
        path = [p for i, p in enumerate(points) if not i or p != points[i - 1]]
        if len(path) < 2:
            continue
        name = road["name"]
        roads.append([name, round(road["width"], 1), 0, int(road["one"]), path])
        for p in (path[0], path[-1]):
            if on_edge(*p):
                seam[p] = name

    def snap(p, name):
        if not on_edge(*p):
            return p
        # only reconcile survey rounding, not parallel lanes on a divided road.
        same = [q for q in seam if seam[q] == name and dist(q, p) < 2]
        return min(same, key=lambda q: dist(q, p), default=p)

    campuses = STOPS["McMaster University"], STOPS["University of Waterloo"]
    for line in (cache / "roads.jsonl").open():
        _, tags, coords = json.loads(line)
        # allow public access drives around campus, not every private driveway
        # and parking aisle. retain the actual road names rather than route ids.
        if tags["highway"] == "service" and not any(dist(coords[0], p) < 1200 for p in campuses):
            continue
        if tags.get("name"):
            tags.setdefault("name:en", tags["name"])
        if tags.get("highway", "").endswith("_link") and "lanes" not in tags:
            tags["lanes"] = "1"
        for name, width, layer, one, points in road_segments(tags, coords, BOUNDS, STOPS):
            if layer > 0:
                # a stack interchange can have several roads above the ground.
                layer = min(3, max(1, int(number(tags, "layer", 1))))
            parts = [points]
            if any(n - 1000 <= x <= s + 1000 and e - 1000 <= z <= w + 1000 for x, z in points):
                parts = [
                    [(round(x, 1), round(z, 1)) for x, z in part.coords]
                    for part in get_parts(LineString(points).difference(boundary))
                    if part.geom_type == "LineString" and part.length > 0.2
                ]
            for part in parts:
                for end in (0, -1):
                    part[end] = snap(part[end], name)
                if len(set(part)) > 1:
                    roads.append([name, width, layer, one, part])
    print("before connectivity", len(roads), flush=True)
    roads, places = connected(roads, START, STOPS)
    for title, x, z in places:
        assert dist((x, z), STOPS[title]) < 300, title
    joins = set()
    for name, _, _, _, line in roads:
        p = list(zip(line[::2], line[1::2]))
        for a, b in pairwise(p):
            if a in seam and not (n <= b[0] <= s and e <= b[1] <= w):
                joins.add(a)
            if b in seam and not (n <= a[0] <= s and e <= a[1] <= w):
                joins.add(b)
    print(len(joins), "district exits", len(roads), "roads", sum(len(r[4]) // 2 for r in roads), "vertices")
    print("road length in km", round(sum(LineString(zip(p[::2], p[1::2])).length for *_, p in roads) / 1000))
    assert len(joins) >= 90
    return {"roads": roads, "core": core, "bounds": BOUNDS, "places": places, "airports": []}


if __name__ == "__main__":
    cache = Path(sys.argv[1])
    data = network(cache)
    (cache / "network.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
