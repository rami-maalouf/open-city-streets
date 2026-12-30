"""stream a regional pbf to a local cache for the road and rail packer."""

import json

import osmium

kinds = {
    "primary",
    "secondary",
    "tertiary",
    "primary_link",
    "secondary_link",
    "tertiary_link",
    "trunk",
    "trunk_link",
    "motorway",
    "motorway_link",
    "unclassified",
    "living_street",
    "residential",
    "service",
}
fixed = {
    "name",
    "name:en",
    "colour",
    "ref",
    "operator",
    "network",
    "route",
    "highway",
    "bridge",
    "tunnel",
    "lanes",
    "layer",
    "oneway",
    "junction",
    "building",
    "height",
    "building:levels",
    "width",
    "access",
    "motor_vehicle",
    "motorcar",
    "area",
    "service",
    "railway",
    "aeroway",
    "min_height",
    "location",
}


def filter_source(source, cache, projection):
    LAT, LON, EAST, SOUTH = (
        projection.LAT,
        projection.LON,
        projection.EAST,
        projection.SOUTH,
    )
    local = projection.local
    north, east, south, west = projection.BOUNDS
    lat_min, lat_max = LAT - (south + 1400) / SOUTH, LAT - (north - 1400) / SOUTH
    # a way belongs to the region if it begins there. a highway that leaves it may begin far behind the edge.
    behind = getattr(projection, "BEHIND", 1400)
    lon_min, lon_max = LON - (west + behind) / EAST, LON - (east - 1400) / EAST

    cache.mkdir(exist_ok=True, parents=True)
    snapshot = {}
    for entity in osmium.FileProcessor(source, osmium.osm.RELATION).with_filter(
        osmium.filter.KeyFilter("route")
    ):
        if entity.tags.get("route") in ("subway", "light_rail", "monorail", "tram"):
            snapshot[entity.id] = [
                dict(entity.tags),
                [
                    m.ref
                    for m in entity.members
                    if m.type == "w" and m.role in ("", "forward", "backward")
                ],
            ]
    (cache / "metro.json").write_text(json.dumps(snapshot, ensure_ascii=False))
    print("regional rail relations", len(snapshot), flush=True)
    stations = []
    for item in osmium.FileProcessor(source, osmium.osm.NODE).with_filter(
        osmium.filter.KeyFilter("railway", "public_transport")
    ):
        t = item.tags
        if not (lat_min <= item.lat <= lat_max and lon_min <= item.lon <= lon_max):
            continue
        if t.get("railway") in ("station", "tram_stop", "halt", "stop") and (
            t.get("name:en") or t.get("name")
        ):
            stations.append(
                [t.get("name:en") or t.get("name"), *local(item.lat, item.lon)]
            )
    (cache / "stations.json").write_text(json.dumps(stations, ensure_ascii=False))
    features = (
        osmium.FileProcessor(source, osmium.osm.NODE | osmium.osm.WAY)
        .with_locations("flex_mem")
        .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
        .with_filter(
            osmium.filter.KeyFilter("highway", "building", "railway", "aeroway")
        )
    )
    with (cache / "features.jsonl").open("w") as out:
        count = 0
        for item in features:
            if len(item.nodes) < 2:
                continue
            a = item.nodes[0].location
            if not a.valid() or not (
                lat_min <= a.lat <= lat_max and lon_min <= a.lon <= lon_max
            ):
                continue
            t = item.tags
            if (
                t.get("highway") not in kinds
                and t.get("railway")
                not in ("subway", "light_rail", "monorail", "tram", "rail")
                and "building" not in t
                and t.get("aeroway") not in ("runway", "terminal", "aerodrome")
            ):
                continue
            attrs = {k: v for k, v in t if k in fixed}
            coords = [local(n.lat, n.lon) for n in item.nodes]
            print(
                json.dumps(
                    [item.id, attrs, coords], separators=(",", ":"), ensure_ascii=False
                ),
                file=out,
            )
            count += 1
    print("mapped ways", count)
