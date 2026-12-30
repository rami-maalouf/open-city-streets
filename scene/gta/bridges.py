# /// script
# requires-python = ">=3.12"
# dependencies = ["shapely==2.2.0"]
# ///
"""raise mapped overpasses and grade the approaches through connected intersections."""

import heapq
import json
import sys
from collections import defaultdict
from itertools import pairwise
from math import ceil, dist
from pathlib import Path

from shapely import LineString, STRtree
from through import DECK as GARDINER_HEIGHT
from through import GARDINER, blend

# centimetres between levels, and the mean climb per metre of approach.
DECK, GRADE = 680, 4
STEP = 14


def points(road):
    return list(zip(road[4][::2], road[4][1::2]))


def curve(cm):
    # level at both the top of a bridge and the foot of the slope.
    r = cm % DECK
    t = r / DECK
    return round(cm - r + DECK * t * t * (3 - 2 * t))


def build(cache):
    network = json.loads((cache / "network.json").read_text())
    roads = network["roads"]
    n, e, s, w = network["core"]

    def gap(p):
        x, z = p
        return max(0, n - x, e - z, x - s, z - w)

    # a bridge over water stays at the height of its banks. do not ramp
    # back to ground at every split in an elevated road.
    lines = [LineString(points(road)) for road in roads]
    level = [road[2] for road in roads]
    for row in (cache / "corridors.jsonl").open():
        kind, tags, p = json.loads(row)
        if kind == "rail" and not tags.get("bridge") and not tags.get("tunnel"):
            lines.append(LineString(p))
            level.append(0)
    tree = STRtree(lines)
    crest = {}
    floors = {}
    for i, road in enumerate(roads):
        if road[2] <= 0:
            continue
        crossings = [level[j] for j in tree.query(lines[i], predicate="crosses") if 0 <= level[j] < level[i]]
        high = DECK * (1 + max(crossings, default=-1))
        floors[i] = high
        if high:
            for p in points(road):
                crest[p] = max(crest.get(p, 0), high)

    # one search from all decks. a shared point always gets the same rise,
    # even where two approaches share a ramp.
    links = defaultdict(list)
    for i, road in enumerate(roads):
        if road[2] < 0:
            continue
        for a, b in pairwise(points(road)):
            cost = dist(a, b) * GRADE
            links[a].append((b, cost))
            links[b].append((a, cost))
    heap = [(-high, p) for p, high in crest.items()]
    heapq.heapify(heap)
    while heap:
        negative, p = heapq.heappop(heap)
        if -negative < crest[p]:
            continue
        for q, cost in links.get(p, ()):
            high = -negative - cost
            if high > crest.get(q, 0):
                crest[q] = high
                heapq.heappush(heap, (-high, q))

    # the gardiner continues across the old city limit on an elevated deck.
    # measure along the lanes, including any joining ramps, not across parallel
    # streets. the western approach runs nearly tangent to the boundary.
    approach = {}
    for road in roads:
        if road[0] == GARDINER:
            for p in (tuple(road[4][:2]), tuple(road[4][-2:])):
                if not gap(p):
                    approach[p] = 0
    heap = [(0, p) for p in approach]
    heapq.heapify(heap)
    while heap:
        along, p = heapq.heappop(heap)
        if along > approach[p]:
            continue
        for q, cost in links.get(p, ()):
            metres = along + cost / GRADE
            if metres < approach.get(q, 330):
                approach[q] = metres
                heapq.heappush(heap, (metres, q))

    def altitude(p, cm, along):
        deck = round(GARDINER_HEIGHT * 100 * blend(1 - along / 330))
        return max(deck, curve(min(cm, gap(p) * GRADE)))

    adjusted = []
    for i, road in enumerate(roads):
        if road[2] < 0:
            continue
        path = points(road)
        if i not in floors and not any(p in crest or p in approach for p in path):
            continue
        line, rises = [], []
        for a, b in pairwise(path):
            length = dist(a, b)
            start, end = crest.get(a, 0), crest.get(b, 0)
            base = floors.get(i, 0)
            slope = start > base or end > base or a in approach or b in approach
            parts = max(1, ceil(length / STEP)) if slope else 1
            for j in range(parts):
                t = j / parts
                p = a if j == 0 else tuple(round(u + t * (v - u), 1) for u, v in zip(a, b))
                high = max(base, start - t * length * GRADE, end - (1 - t) * length * GRADE)
                line.extend(p)
                along = min(approach.get(a, 330) + t * length, approach.get(b, 330) + (1 - t) * length)
                rises.append(altitude(p, high, along))
        p = path[-1]
        line.extend(p)
        rises.append(altitude(p, crest.get(p, 0), approach.get(p, 330)))
        adjusted.append([i, line, rises])
    print("overpasses, graded roads", sum(bool(h) for h in floors.values()), len(adjusted))
    (cache / "bridges.json").write_text(json.dumps(adjusted, separators=(",", ":")))


if __name__ == "__main__":
    build(Path(sys.argv[1]))
