# /// script
# requires-python = "==3.13.*"
# dependencies = ["shapely==2.2.0"]
# ///
"""match ttc surface routes to local track geometry. pass a gtfs zip as the first argument."""

import collections
import csv
import heapq
import io
import itertools
import json
import math
import sys
from zipfile import ZipFile

import district as city
from shapely import LineString, Point, Polygon, STRtree, box, get_parts

root = city.ROOT
# use the most frequent rail shape in each direction, omitting replacement buses.
f = ZipFile(sys.argv[1])


def read(k):
    return csv.DictReader(io.TextIOWrapper(f.open(k + ".txt"), encoding="utf-8-sig"))


def coords(lat, lon):
    return [
        round((43.6407061 - float(lat)) * 111100, 2),
        round((-79.3915229 - float(lon)) * 80500, 2),
    ]


routes = {
    r["route_id"]: r["route_short_name"]
    for r in read("routes")
    if r["route_type"] == "0"
    and r["route_short_name"] in {"501", "504", "505", "506", "509", "510", "511", "512"}
}
by = collections.defaultdict(collections.Counter)
trips = {}
for t in read("trips"):
    if (
        t["route_id"] in routes
        and "bus" not in t["trip_headsign"].lower()
        and "towards " in t["trip_headsign"]
    ):
        key = (routes[t["route_id"]], t["direction_id"])
        pattern = (t["shape_id"], t["trip_headsign"].split("towards ")[-1])
        by[key][pattern] += 1
        trips[t["trip_id"]] = pattern
ids = {v.most_common(1)[0][0][0] for v in by.values()}
shapes = collections.defaultdict(list)
for row in read("shapes"):
    if row["shape_id"] in ids:
        shapes[row["shape_id"]].append(coords(row["shape_pt_lat"], row["shape_pt_lon"]))
stops = {
    s["stop_id"]: [s["stop_name"], coords(s["stop_lat"], s["stop_lon"])]
    for s in read("stops")
}
times = collections.defaultdict(list)
for row in csv.reader(io.TextIOWrapper(f.open("stop_times.txt"), encoding="utf-8-sig")):
    if row[0] in trips and trips[row[0]][0] in ids:
        times[row[0]].append(row[3])
result = []
for k, v in sorted(by.items()):
    pattern = v.most_common(1)[0][0]
    samples = collections.Counter(
        tuple(times[trip]) for trip in trips if trips[trip] == pattern
    )
    result.append(
        [
            *k,
            pattern[1],
            shapes[pattern[0]],
            [stops[s] for s in samples.most_common(1)[0][0]],
        ]
    )


district = json.loads((root / "deck/district.json").read_text())
bounds = box(*district["bounds"]).buffer(64, join_style="mitre")
rails = [[(x, -z) for x, z in line] for ty, line in city.data["rails"] if ty == "tram"]
# penalize a track when a parallel line lies immediately to its right. tram
# ways are not consistently digitized in the direction of travel.
edges = [
    LineString([a, b])
    for path in rails
    for vertices in [list(LineString(path).segmentize(7).coords)]
    for a, b in itertools.pairwise(vertices)
    if a != b
]
index = STRtree(edges)
graph = collections.defaultdict(list)
for edge in edges:
    for a, b in [edge.coords, edge.coords[::-1]]:
        dx, dz = (b[0] - a[0]) / edge.length, (b[1] - a[1]) / edge.length
        x, z = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        right = Point(x - dz * 3.25, z + dx * 3.25)
        wrong = False
        for match in index.query(right, predicate="dwithin", distance=1.15):
            track = edges[match]
            u, v = track.coords
            if abs((v[0] - u[0]) * dx + (v[1] - u[1]) * dz) > track.length * 0.97:
                wrong = True
        graph[a].append((b, edge.length, Point(x, z), wrong))


def trace(gtfs):
    pts = [gtfs.interpolate(i) for i in range(0, round(gtfs.length), 4)]
    matched = [
        (a, edges[i])
        for a, i in zip(pts, index.nearest(pts))
        if a.distance(edges[i]) < 6
    ]
    a, b = matched[0][0], matched[-1][0]

    def ends(p):
        return {
            q
            for i in index.query(p, predicate="dwithin", distance=42)
            for q in edges[i].coords
        }

    targets = ends(b)
    queue = [(math.dist(a.coords[0], q), q, None) for q in ends(a)]
    heapq.heapify(queue)
    seen = {}
    while queue:
        cost, here, previous = heapq.heappop(queue)
        if here in seen:
            continue
        seen[here] = previous
        if here in targets:
            path = []
            while here:
                path.append(here)
                here = seen[here]
            return LineString(path[::-1])
        for there, d, mid, wrong in graph[here]:
            error = gtfs.distance(mid)
            if there not in seen and error < 40:
                heapq.heappush(
                    queue, (cost + d * (1 + error * 0.07 + wrong * 4), there, here)
                )
    raise ValueError((a, b, len(seen)))


buildings = STRtree([Polygon(b) for b in district["buildings"]])
obs = STRtree([Point(x, z) for x, z, r in district["obstacles"]])
services = []
for route, direction, dest, shape, stops in result:
    gtfs = max(
        get_parts(LineString(shape).intersection(bounds)), key=lambda l: l.length
    )
    # exclude the covered bathurst terminal and unmapped underground approaches.
    if route == "511":
        gtfs = gtfs.intersection(box(-2765, -3100, 600, 2000))
    path = trace(gtfs).simplify(0.025)
    ss = []
    for name, pos in stops:
        if path.distance(Point(pos)) > 16:
            continue
        d = path.project(Point(pos)) - 12.5
        if not (20 < d < path.length - 20):
            continue
        # locate the curb outside the leading door. platform offsets vary by road.
        p = path.interpolate(d + 12.5)
        q = path.interpolate(d + 13.5)
        side = next(
            (
                radius
                for radius in [2.35 + 0.25 * j for j in range(35)]
                if not city.asphalt.contains(
                    Point(p.x - (q.y - p.y) * radius, -p.y - (q.x - p.x) * radius)
                )
            ),
            5.5,
        )
        ss.append([round(d, 2), name, round(side, 2)])
    points = [(round(x, 2), round(z, 2)) for x, z in path.coords]
    if any(b[0] - a[0] < 12 for a, b in itertools.pairwise(ss)):
        raise ValueError(f"stop order on {route}")
    if len(buildings.query(path, predicate="dwithin", distance=1.3)):
        raise ValueError(f"building conflict on {route}")
    if len(obs.query(path, predicate="dwithin", distance=1.4)):
        raise ValueError(f"obstruction on {route}")
    for older in services:
        if (
            older["route"] == route
            and LineString(points).intersection(LineString(older["points"])).length > 5
        ):
            raise ValueError(f"conflicting directions on {route}")
    print(route, dest, round(path.length), len(ss))
    services.append(
        {"route": route, "destination": dest, "points": points, "stops": ss}
    )
if len(services) != 16:
    raise ValueError("expected both directions of the eight routes")
for service in services:
    # the tram bed on a private right of way is higher than rails set into asphalt.
    path = LineString(service["points"]).segmentize(7)
    service["points"] = [
        [
            round(x, 2),
            round(z, 2),
            0.029 if city.asphalt.contains(Point(x, -z)) else 0.167,
        ]
        for x, z in path.coords
    ]
output = {
    "credits": "Contains information licensed under the Open Government Licence - Toronto. © OpenStreetMap contributors, ODbL 1.0.",
    "services": services,
}
(root / "deck/streetcars.json").write_text(
    json.dumps(output, separators=(",", ":")) + "\n"
)
