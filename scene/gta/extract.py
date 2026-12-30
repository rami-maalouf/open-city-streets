# /// script
# requires-python = ">=3.12"
# dependencies = ["osmium==4.2.0"]
# ///
"""cache the relevant parts of geofabrik's ontario extract for offline builds."""

import json
import sys
from contextlib import ExitStack
from pathlib import Path

import osmium
from coordinates import BOUNDS, CAMPUSES, EAST, LAT, LON, SOUTH, local

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from editions.survey import fixed, kinds

# retain even the untagged ways of the big lakes, including the opposite
# shore well beyond the map. a partial outline would not form a polygon.
LAKES = {"Lake Ontario", "Lake Simcoe", "Lake Scugog", "Guelph Lake", "Grand River", "Frenchman's Bay"}
AREA = {"building", "building:part", "natural", "leisure", "landuse", "amenity", "water"}
KEEP = fixed | AREA | {"sport", "surface", "parking", "building:material", "roof:shape", "waterway"}
N, E, S, W = BOUNDS
SOUTHERN, NORTHERN = LAT - (S + 5000) / SOUTH, LAT - (N - 5000) / SOUTH
WESTERN, EASTERN = LON - (W + 5000) / EAST, LON - (E - 5000) / EAST


def campus(node):
    for name, (s, w, n, e) in CAMPUSES.items():
        if s < node.lat < n and w < node.lon < e:
            return name


def extract(source, cache):
    cache.mkdir(parents=True, exist_ok=True)
    relations = {}
    members = set()
    lakes = {}
    pbf = osmium.FileProcessor(source, osmium.osm.RELATION)
    print("survey", pbf.header.get("osmosis_replication_timestamp"), flush=True)
    for r in pbf.with_filter(osmium.filter.TagFilter(("type", "multipolygon"), ("type", "boundary"))):
        if not any(k in r.tags for k in AREA):
            continue
        ways = [(m.ref, m.role) for m in r.members if m.type == "w"]
        if r.tags.get("natural") == "water" and r.tags.get("name") in LAKES:
            for w, role in ways:
                lakes.setdefault(w, []).append((r.id, role))
        elif ways:
            relations[r.id] = [dict(r.tags), ways]
            members.update(w for w, _ in ways)
    assert lakes
    surveys = {name: {"trees": [], "ways": {}, "relations": []} for name in CAMPUSES}
    for node in osmium.FileProcessor(source, osmium.osm.NODE).with_filter(
        osmium.filter.TagFilter(("natural", "tree"))
    ):
        site = campus(node)
        if site:
            surveys[site]["trees"].append(local(node.lat, node.lon))
    ways = osmium.FileProcessor(source, osmium.osm.NODE | osmium.osm.WAY).with_locations("flex_mem")
    with ExitStack() as stack:
        files = {
            k: stack.enter_context((cache / (k + ".jsonl")).open("w"))
            for k in ("roads", "houses", "land", "shore")
        }
        counts = dict.fromkeys(files, 0)
        for way in ways.with_filter(osmium.filter.EntityFilter(osmium.osm.WAY)):
            if len(way.nodes) < 2:
                continue
            first = way.nodes[0].location
            if not first.valid():
                continue
            if way.id in lakes:
                kind = "shore"
            elif not (SOUTHERN < first.lat < NORTHERN and WESTERN < first.lon < EASTERN):
                continue
            else:
                kind = None
            t = way.tags
            site = campus(first)
            if not kind:
                if t.get("highway") in kinds:
                    kind = "roads"
                elif "building" in t and way.is_closed():
                    kind = "houses"
                elif ("natural" in t or "landuse" in t or "leisure" in t or "waterway" in t) and len(
                    way.nodes
                ) >= 3:
                    kind = "land"
                elif not site:
                    continue
            points = [local(n.lat, n.lon) for n in way.nodes if n.location.valid()]
            if len(points) != len(way.nodes):
                continue
            if site and (way.id in members or "highway" in t or any(k in t for k in AREA)):
                surveys[site]["ways"][way.id] = [dict(t), points]
            if not kind:
                continue
            tags = lakes[way.id] if kind == "shore" else {k: v for k, v in t if k in KEEP}
            print(
                json.dumps([way.id, tags, points], ensure_ascii=False, separators=(",", ":")),
                file=files[kind],
            )
            counts[kind] += 1
            if sum(counts.values()) % 250000 == 0:
                print(counts, flush=True)
    for name, survey in surveys.items():
        survey["relations"] = [
            [t, ways] for t, ways in relations.values() if all(w in survey["ways"] for w, _ in ways)
        ]
        print(name, {k: len(v) for k, v in survey.items()})
        (cache / (name + ".json")).write_text(json.dumps(survey, separators=(",", ":")))
    print(counts)


if __name__ == "__main__":
    extract(sys.argv[1], Path(sys.argv[2]))
