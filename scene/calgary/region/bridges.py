"""how high a road stands above its ground around a bridge."""

import heapq
from collections import defaultdict
from itertools import pairwise
from math import ceil, dist

from shapely import LineString, STRtree

# from the road below to the one above, in metres.
CLEAR = 6.2
# on so many metres a highway comes down behind its bridge, and any other road.
LONG, SHORT = 230, 130
# a road that climbs has a point at least this often.
STEP = 14


def points(road):
    return list(zip(road[4][::2], road[4][1::2]))


def ease(t):
    return t * t * (3 - 2 * t) if t > 0 else 0


def lift(roads, rails, edge):
    """give every road west of a line that has to do with a bridge the heights of its points, in centimetres.

    a bridge that crosses a road or a railway stands above it, and the roads that lead to it climb. one
    that crosses water is level with its banks.
    """
    west = [road for road in roads if min(road[4][1::2]) >= edge]
    for road in west:
        # the highway passes below a bridge for animals. it keeps its level there.
        if road[2] < 0 and road[0] == "Trans-Canada Highway":
            road[2] = 0
    ground = [LineString(points(road)) for road in west if not road[2]] + [LineString(line) for line in rails]
    below = STRtree(ground)
    high, sources = {}, []
    for road in west:
        if road[2] <= 0:
            continue
        line = LineString(points(road))
        over = any(ground[k].crosses(line) for k in below.query(line))
        high[id(road)] = CLEAR * road[2] if over else 0
        if over:
            long = LONG if road[0] == "Trans-Canada Highway" else SHORT
            sources += [(point, CLEAR * road[2], long) for point in (points(road)[0], points(road)[-1])]
    # how far each point of the other roads is from the end of such a bridge.
    links = defaultdict(list)
    for road in west:
        if not road[2]:
            for a, b in pairwise(points(road)):
                links[a].append((b, dist(a, b)))
                links[b].append((a, dist(a, b)))
    reached = []
    for start, height, long in sources:
        far, queue = {start: 0.0}, [(0.0, start)]
        while queue:
            d, here = heapq.heappop(queue)
            if d > far[here]:
                continue
            for there, length in links[here]:
                if d + length < far.get(there, long):
                    far[there] = d + length
                    heapq.heappush(queue, (d + length, there))
        reached.append((far, height, long))
    for road in west:
        if id(road) in high:
            road.append([round(100 * high[id(road)])] * len(points(road)))
            continue
        if road[2]:
            continue
        path = points(road)
        near = [(far, height, long) for far, height, long in reached if any(p in far for p in path)]
        if not near:
            continue
        line, rise = [path[0]], []

        def up(a, b, t, near=near):
            length = dist(a, b)
            return max(
                height * ease(1 - min(far.get(a, long) + t * length, far.get(b, long) + (1 - t) * length) / long)
                for far, height, long in near
            )

        rise.append(up(path[0], path[1], 0))
        for a, b in pairwise(path):
            close = any(a in far or b in far for far, _, _ in near)
            parts = max(1, ceil(dist(a, b) / STEP)) if close else 1
            for n in range(1, parts + 1):
                t = n / parts
                line.append(b if n == parts else tuple(round(p + t * (q - p), 1) for p, q in zip(a, b)))
                rise.append(up(a, b, t))
        road[4] = [value for point in line for value in point]
        road.append([round(100 * h) for h in rise])
    return roads
