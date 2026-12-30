# Greater Toronto, Hamilton and Waterloo

Press **M** or tap the minimap to open the map at your current street. Zoom out with the wheel, a pinch or the minus button. **Shift+M** and the four-corners button fit the whole region on the same map. Select **McMaster** for Sterling Street, **Waterloo** for Ring Road or **Toronto** for the CN Tower. **Route** gives directions, **Time trial** times a drive and **Drive here** places the car at the selected destination. A dropped pin works on a road within 120 m.

The map covers a 190.464 km by 159.744 km rectangle. The road graph has 45 named destinations and about 54,400 km of streets, counting divided carriageways separately. The regional survey includes the original downtown street graph for directions. The detailed district still supplies downtown scenery, collisions, races and destinations. [The waterfront circuits](../pack/toronto-circuits.mjs) use both maps. The packer follows street junctions across the district boundary and samples the elevation of the selected road every two metres. After updating the regional survey, run `bun scene/pack/scenery.mjs toronto --courses deck/city` to refresh these routes. The existing airport chart is independent of this map.

## How the pieces fit

The game uses metres south and west of the Toronto origin (43.6407061, -79.3915229). [coordinates.py](coordinates.py) holds the limits, in north, east, south, west order. [roads.py](roads.py) clips Ontario roads to the outside of the detailed district. Intersections keep their shared points, including 149 connections at the district boundary. [bridges.py](bridges.py) grades the approaches to mapped road and rail crossings and gives connecting ways the same elevation at each junction. A route starting between vertices follows that road and its permitted direction, even when a ramp crosses overhead.

[through.py](through.py) follows the mapped Gardiner and Don Valley Parkway carriageways across the district. The route planner, road mesh, traffic and driving physics use the same four directional paths. The heights and widths are gameplay approximations. The Gardiner through lanes pass above the original Lake Shore ramps so local drives keep their entrances and exits. The parkway rises at four crossings to clear the existing flat streets. The ramps and through lanes are separate within the district.

The [map planner](../../deck/gta/planner.js) starts with the regional bounds and all destinations. The overview and driving survey load in the background on the first map open. If the survey is unavailable, you can still use the city map and retry without losing your destination. [The game](../../deck/city.js) also requests the survey within 255 m of a district edge. A worker reads [region.bin](../../deck/gta/region.bin), indexes the road segments and locates each 560 m square in the pre-sorted building data. Closer views request [parks.bin](../../deck/gta/parks.bin) separately for parks, woods, rivers and water bodies. The map retries this optional layer on the next open if a request fails. The renderer builds nearby scenery as the player moves. The full land texture stays off phones, which use the smaller chart. [The simulation](../../logic/src/ground.rs) asks for individual 512 m cells. [ground.js](../../deck/gta/ground.js) uses the same building outlines, shorelines and streets to supply those cells. Each ends with 25 signed little-endian decimetre heights sampled every 128 m. The downtown and regional surveys can share a cell along the boundary.

Both campuses and 38 local centres use mapped outlines, paths and courtyards. Each local centre covers a square about a kilometre across. On the map, schools, civic buildings and transit landmarks stand out from the residential blocks. In the street, sign panels follow the directions and names of the roads at each junction. The surrounding neighbourhoods use a sample of the building stock with simplified outlines. The packer keeps the larger building where two blocks overlap and checks the trees and sign panels against the resulting walls. Building heights with no survey value, shop fronts, sign placements, trees, bridge heights and road widths are approximations. The graph preserves one-way roads but omits live closures and some access and turn restrictions. This map is for play.

## Rebuild

The game ships the resulting files in [deck/gta](../../deck/gta). A normal build needs no external geodata. To regenerate the survey, start from the project root with the existing [district](../../deck/district.json) in place. Use the same Ontario extract for all passes. The dated download may rotate off the mirror. The cached file for this build has SHA-256 `9fa10bd301906cb46efb3111ffc3e004baec0920e878a41c6b3a655ea3944183`.

```sh
source /Volumes/Exact/env.sh
mkdir -p target/gta
ontario=target/gta/ontario-261227.osm.pbf
test -f "$ontario" || curl -fLSs --output "$ontario" https://download.geofabrik.de/north-america/canada/ontario/ontario-261227.osm.pbf
shasum -a 256 "$ontario"
uv run scene/gta/extract.py "$ontario" target/gta
uv run scene/gta/corridors.py "$ontario" target/gta
uv run scene/gta/roads.py target/gta
uv run scene/gta/campuses.py target/gta
uv run scene/gta/centres.py target/gta "$ontario"
uv run scene/gta/buildings.py target/gta
uv run scene/gta/terrain.py target/gta
uv run scene/gta/parks.py target/gta
uv run scene/gta/through.py target/gta
uv run scene/gta/bridges.py target/gta
uv run scene/gta/roadside.py target/gta
bun scene/gta/pack.mjs
bun scene/gta/overview.mjs
bun scene/gta/vendor.mjs
bun test scene/gta/map.test.mjs
bun exact.mjs test-rust
bun exact.mjs web-build
bun scene/editions/runtime.mjs target/web-dist
```

[centres.py](centres.py) caches mapped trees, paths, areas and multipolygon relations in `localities.json`. After the first run you can omit the Ontario argument to reuse that cache. Run [buildings.py](buildings.py) next to resolve clearances and write the final `centres.json` and `buildings.json` together. [parks.py](parks.py) clips the wider land survey into 4,096 m squares and stores coordinates as differences in two-metre steps.

[terrain.py](terrain.py) downloads six GLO-30 tiles into `target/gta/dem` on first use. It smooths the terrain, subtracts lake level and blends the surface into downtown and the two campuses. The terrain file contains the row-major height grid from north to south and west to east, followed by one canopy density byte per square. Both textures are original renderings of the land cover and shaded relief.

After rebuilding the survey, run `GTA_FULL_SURVEY=1 bun test scene/gta/map.test.mjs` to compare every shared terrain edge and check road clearance for every pair of destinations in both directions. The default test run checks a smaller set of trips.

Run `bun scene/gta/overview.mjs` after changing roads, land cover or map colours. It draws `overview.webp` and `base.webp` from the survey and terrain chart. The same shoreline used for collision cells supplies the detailed lake outline. Older survey caches can create `coast.json` with `uv run scene/gta/terrain.py target/gta --coast-only` before packing.

Run `bun scene/gta/vendor.mjs` after changing the survey, shared renderer, campus or highway code. This generates `directory.js`, `shared.js`, `region-worker.js` and `atlas.css` under `deck/gta`. The freshness test compares them to a new in-memory build. Changes to the regional limits also need [the driving bounds](../../logic/src/location.rs) and [the multiplayer bounds](../../hosting/neighborhood.js).

Serve the built game locally and run `SHOTS=target/gta/qa bun scene/gta/check.mjs 8765`. The check visits every destination, drives through a stacked interchange, walks at Waterloo and through University Hall, checks both ends of every expressway crossing, crosses the old Yonge Street boundary both ways and tests touch controls and download recovery. Run `bun scene/check-map.mjs 8765` for the original downtown pin controls.

## Sources and licences

The Ontario survey is © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) via [Geofabrik Ontario](https://download.geofabrik.de/north-america/canada/ontario/index.html), 27 December 2026. The derived road, building, campus, land cover and shoreline database is available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). [pack.mjs](pack.mjs) and the [survey reader](../editions/world/region-survey.js) document the packed representation. Keep the existing [downtown notices](../../NOTICES.md) with the district.

Campus references include [McMaster visitor directions](https://future.mcmaster.ca/parking/), [University Hall](https://www.humanities.mcmaster.ca/about-the-faculty-of-humanities/our-history/), [Waterloo campus directions](https://uwaterloo.ca/hire/contact-us/our-facility) [South Campus Hall](https://uwaterloo.ca/campus-plan/sites/default/files/uploads/documents/2026-03-06-uw-campus-plan-final-aoda_compressed_revised.pdf#page=50), [Mills Memorial Library](https://library.mcmaster.ca/news/april-extended-hours-campus-libraries), [L.R. Wilson Hall](https://provost.mcmaster.ca/events/new-faculty-orientation-2024-teaching-learning/) and the [Dana Porter Library](https://uwaterloo.ca/daily-bulletin/2017-03-23). Entrance signs, towers, windows and materials are original game models.

The heights and shaded relief use [Copernicus DEM GLO-30](https://registry.opendata.aws/copernicus-dem/). The following notices apply to the modified elevation data.

> produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.

> The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30.

Keep both notices and pass the obligations in [Article 6 of the Copernicus WorldDEM-30 licence](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf) on to subsequent users. Do not imply endorsement by the providers.
