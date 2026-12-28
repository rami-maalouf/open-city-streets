# Greater Toronto, Hamilton and Waterloo

In the Toronto web game, press **Shift+M** or open the minimap and choose **GTA map**. Select **McMaster** for Sterling Street, **Waterloo** for Ring Road or **Toronto** for the CN Tower. **Route** gives directions, **Time trial** times a drive and **Drive here** places the car at the selected destination. A dropped pin works on a road within 120 m. Outside the downtown district, **M** opens the regional map directly.

The map covers a 190.464 km by 159.744 km rectangle. The road graph has 45 named destinations and about 54,400 km of streets, counting divided carriageways separately. The regional survey includes the original downtown street graph for directions. The detailed district still supplies downtown scenery, collisions, races and destinations. The existing airport chart is independent of this map.

## How the pieces fit

The game uses metres south and west of the Toronto origin (43.6407061, -79.3915229). [coordinates.py](coordinates.py) holds the limits, in north, east, south, west order. [roads.py](roads.py) clips Ontario roads to the outside of the detailed district. Intersections keep their shared points, including 149 connections at the district boundary. [bridges.py](bridges.py) grades the approaches to mapped road and rail crossings and gives connecting ways the same elevation at each junction. A route starting between vertices follows that road and its permitted direction, even when a ramp crosses overhead.

[The page](../../deck/city.js) requests the survey on demand or within 255 m of a district edge. A worker reads [region.bin](../../deck/gta/region.bin) and indexes each road and building in 560 m squares. The renderer builds nearby scenery as the player moves. The full land texture stays off phones, which use the smaller chart. [The simulation](../../logic/src/ground.rs) asks for individual 512 m cells. [ground.js](../../deck/gta/ground.js) uses the same building outlines, shorelines and streets to supply those cells. Each ends with 25 signed little-endian decimetre heights sampled every 128 m. The downtown and regional surveys can share a cell along the boundary.

The cores of both campuses use actual footprint outlines, mapped paths, open courtyards and modelled entrances. In the surrounding towns, the game samples the building stock, estimates missing heights and simplifies footprints to oriented blocks. Sign layout, trees, facades, bridge heights and road widths are approximations. The graph preserves one-way roads but omits live closures and some access and turn restrictions. This map is for play.

## Rebuild

The game ships the resulting files in [deck/gta](../../deck/gta). A normal build needs no external geodata. To regenerate the survey, start from the project root with the existing [district](../../deck/district.json) in place. Use the same Ontario extract for both passes. The dated download may rotate off the mirror. The cached file for this build has SHA-256 `9fa10bd301906cb46efb3111ffc3e004baec0920e878a41c6b3a655ea3944183`.

```sh
source /Volumes/Exact/env.sh
mkdir -p target/gta
ontario=target/gta/ontario-261227.osm.pbf
test -f "$ontario" || curl -fLSs --output "$ontario" https://download.geofabrik.de/north-america/canada/ontario/ontario-261227.osm.pbf
shasum -a 256 "$ontario"
uv run scene/gta/extract.py "$ontario" target/gta
uv run scene/gta/corridors.py "$ontario" target/gta
uv run scene/gta/roads.py target/gta
uv run scene/gta/buildings.py target/gta
uv run scene/gta/terrain.py target/gta
uv run scene/gta/campuses.py target/gta
uv run scene/gta/bridges.py target/gta
uv run scene/gta/roadside.py target/gta
bun scene/gta/pack.mjs
bun scene/gta/vendor.mjs
bun test scene/gta/map.test.mjs
bun exact.mjs test-rust
bun exact.mjs web-build
bun scene/editions/runtime.mjs target/web-dist
```

[terrain.py](terrain.py) downloads six GLO-30 tiles into `target/gta/dem` on first use. It smooths the terrain, subtracts lake level and blends the surface into downtown and the two campuses. The terrain file contains the row-major height grid from north to south and west to east, followed by one canopy density byte per square. Both textures are original renderings of the land cover and shaded relief.

After rebuilding the survey, run `GTA_FULL_SURVEY=1 bun test scene/gta/map.test.mjs` to compare every shared terrain edge and check road clearance for every pair of destinations in both directions. The default test run checks a smaller set of trips.

Run `bun scene/gta/vendor.mjs` again after changing the shared regional renderer or the campus or highway code it imports. This generates `shared.js`, `region-worker.js` and `atlas.css` under `deck/gta`. The freshness test compares them to a new in-memory build. Changes to the regional limits also need [the driving bounds](../../logic/src/location.rs) and [the multiplayer bounds](../../hosting/neighborhood.js).

Serve the built game locally and run `SHOTS=target/gta/qa bun scene/gta/check.mjs 8765`. The check visits every destination, drives through a stacked interchange, walks at Waterloo and through University Hall, crosses the old Yonge Street boundary both ways and tests touch controls and download recovery. Run `bun scene/check-map.mjs 8765` for the original downtown pin controls.

## Sources and licences

The Ontario survey is © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) via [Geofabrik Ontario](https://download.geofabrik.de/north-america/canada/ontario/index.html), 27 December 2026. The derived road, building, campus, land cover and shoreline database is available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). [pack.mjs](pack.mjs) and the [survey reader](../editions/world/region-survey.js) document the packed representation. Keep the existing [downtown notices](../../NOTICES.md) with the district.

Campus references include [McMaster visitor directions](https://future.mcmaster.ca/parking/), [University Hall](https://www.humanities.mcmaster.ca/about-the-faculty-of-humanities/our-history/), [Waterloo campus directions](https://uwaterloo.ca/hire/contact-us/our-facility) and the [Dana Porter Library](https://uwaterloo.ca/daily-bulletin/2017-03-23). Entrance signs, towers, windows and materials are original game models.

The heights and shaded relief use [Copernicus DEM GLO-30](https://registry.opendata.aws/copernicus-dem/). The following notices apply to the modified elevation data.

> produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.

> The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30.

Keep both notices and pass the obligations in [Article 6 of the Copernicus WorldDEM-30 licence](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf) on to subsequent users. Do not imply endorsement by the providers.
