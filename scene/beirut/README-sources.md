# Beirut driving map sources

The compiled `beirut.json` and `facts.json` databases are available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Keep both credits with the map.

> The Beirut Built Environment Database, by the Beirut Urban Lab (American University of Beirut) and Lebanon's National Council for Scientific Research (CNRS).

The lab publishes its [license and credit instructions](https://www.beiruturbanlab.com/en/Details/2038/mapping-beirut%E2%80%99s-built-environment-2018-2024-surveys-released) separately from the [2023 building layer](https://services3.arcgis.com/tuNLpt6Wfhd22qmO/ArcGIS/rest/services/Building_2023_21022025/FeatureServer/0). The extractor requests only geometry, `OBJECTID` and `Building_Hight_m`. [`facts.py`](facts.py) reads `Sector`, `GroundFloorUse`, `Status2022`, `NoofFloor` and `YearCompleted` from the same layer, saved on 23 December 2026, so that a building gets the shops, the floors and the style of its time. It uses the supplied heights for 17,679 buildings. For 391 records with missing heights, it sets `source` to `estimate` and uses 6 m for footprints under 100 m² or 15 m otherwise. Multipart buildings and repaired outlines produce 18,101 exterior rings from 18,070 records. Inner courtyards are filled.

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Streets, coastline, green spaces, trees, walking paths, plazas and points of interest come from the [BBBike Beirut extract](https://download.bbbike.org/osm/bbbike/Beirut/). The snapshot dated 5 December 2026 has SHA-256 `e150212caff034b127a00fa8fb11a60fd5c5bbe4ae8abf2991680e0bbe5354d9`.

## Rebuild

Download `Beirut.osm.pbf` into a writable cache directory, then run this command at the repository root.

```sh
uv run scene/beirut/collect.py /path/to/cache/Beirut.osm.pbf
```

The first run caches the ten ArcGIS pages alongside the PBF. Use a fresh cache when updating both sources together. The source services can change over time.

## Coverage and conventions

The playable rectangle contains the full [Beirut Governorate boundary](https://www.openstreetmap.org/relation/316552) and a margin of adjoining streets. The building inventory covers municipal Beirut. Beyond its edge, scenery can be sparse. Sea polygons extend 550 m beyond the map and split around the offshore rocks to retain their outlines.

Coordinates in `beirut.json` are metres south and east of 33.8938° N, 35.5018° E, using 111,100 m per degree of latitude and 92,350 m per degree of longitude. Runtime course coordinates reverse the second axis to point west.

The connected street network has 5,909 ways and 748.1 km of centreline inside the bounds. Divided roads count each carriageway. The district builder clips whole ways at the map edges. English names take priority, then French and local labels. Road widths are estimates based on lane count and road class. The data keeps 117 bridge and 58 tunnel ways with their OSM layers. Connect at shared vertices only. The height of a flyover cannot be inferred from its layer alone.
