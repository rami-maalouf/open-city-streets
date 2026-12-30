# /// script
# requires-python = "==3.13.*"
# dependencies = ["shapely==2.2.0"]
# ///
"""bake pavement walks and zebra crossings from the same geometry as the road mesh."""

import json
import math

import district as city
from shapely import LineString, Point, STRtree, line_merge, prepare, union_all


def stripes():
    # mirror the paint intervals in build.markings, including short turn pockets.
    for name, width, _, line in city.roads:
        gaps = []
        for xy in line.coords:
            if xy not in city.junctions:
                continue
            others = city.junctions[xy].copy()
            others.pop(name, None)
            centre = line.project(Point(xy))
            radius = max(others.values()) / 2 + 3.4
            gaps.append((centre - radius, centre + radius))
        for i, (a, b) in enumerate(gaps):
            if a >= 3.2 and a - (gaps[i - 1][1] if i else -10) > 9:
                yield city.pose(line, a), width
            if (
                b <= line.length - 3.2
                and (gaps[i + 1][0] if i + 1 < len(gaps) else line.length + 10) - b > 9
            ):
                yield city.pose(line, b), width


def bake():
    district = json.loads((city.ROOT / "deck/district.json").read_text())
    fixed = district["obstacles"] + [[p["x"], p["z"], 0.2] for p in district["props"]]
    objects = STRtree([Point(x, -z).buffer(r + 0.88, quad_segs=4) for x, z, r in fixed])
    forbidden = union_all([city.lake, city.structures]).buffer(0.96, quad_segs=3)
    if not city.midtown:
        from gardiner import approaches, paths

        # allow headroom under the deck and space for people to pass abreast.
        ramps = approaches(paths(city.data), 3.2)
        forbidden = forbidden.union(ramps.buffer(1.6))
    bounds = city.area.buffer(-1.2)
    prepare(forbidden)
    prepare(bounds)

    # keeping a margin for two lanes lets a pair walk abreast or pass oncoming walkers.
    centre = city.asphalt.buffer(2.2, quad_segs=4).boundary
    walks = []
    for ring in city.parts(
        centre.intersection(bounds).difference(forbidden), LineString
    ):
        cuts = objects.geometries.take(objects.query(ring, predicate="intersects"))
        for lane in city.parts(ring.difference(union_all(cuts)), LineString):
            if lane.length < 14:
                continue
            simple = lane.simplify(0.11)
            if city.walk.covers(simple) and simple.is_simple:
                walks.append([city.local(p) for p in simple.coords])
    if not city.midtown:
        # pedestrianized trinity and the old distillery alleys have no road centreline.
        from distillery import promenades

        for path in promenades():
            for lane in city.parts(path.difference(forbidden), LineString):
                cuts = objects.geometries.take(
                    objects.query(lane, predicate="intersects")
                )
                for piece in city.parts(lane.difference(union_all(cuts)), LineString):
                    if piece.length >= 14:
                        walks.append([city.local(p) for p in piece.coords])
    crossings = []
    for ((x, y), angle), width in stripes():
        dx, dy = math.cos(angle), math.sin(angle)

        def spot(d, x=x, y=y, dx=dx, dy=dy):
            return (x + d * dx, y + d * dy)

        # streetlights are usually on one edge of the paint. try the opposite edge.
        for lateral in (0, 1.22, -1.22):

            def at(d, offset=lateral, spot=spot, dx=dx, dy=dy):
                px, py = spot(d)
                return (px - dy * offset, py + dx * offset)

            half = width / 2
            span = LineString([at(-half - 1.7), at(half + 1.7)])
            if not bounds.covers(span) or forbidden.intersects(span):
                continue
            if len(objects.query(span, predicate="intersects")):
                continue
            ends = [Point(at(s * (half + 1.7))) for s in (-1, 1)]
            if any(not city.walk.contains(p) for p in ends):
                continue
            stripe = line_merge(span.intersection(city.asphalt))
            if not isinstance(stripe, LineString):
                continue
            u, v = sorted(
                span.project(Point(p)) for p in [stripe.coords[0], stripe.coords[-1]]
            )
            if min(u, span.length - v) < 0.94:
                continue
            crossings.append(
                [city.local(p) for p in span.coords] + [round(u, 2), round(v, 2)]
            )
            break
    result = {"bounds": district["bounds"], "walks": walks, "crossings": crossings}
    (city.ROOT / "deck/footways.json").write_text(
        json.dumps(result, separators=(",", ":"))
    )
    print(len(walks), "pavement routes,", len(crossings), "marked crossings")


if __name__ == "__main__":
    bake()
