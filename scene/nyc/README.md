# Midtown Manhattan

The district covers a 2.72 km north-south by 2.60 km east-west rectangle around Times Square. World coordinates are metres south and west of 40.7579, -73.9855. The source file and Blender use east for the second horizontal axis. The exporter reverses that sign for the simulation, routes, map and collision geometry.

## Map source

[OpenStreetMap contributors](https://www.openstreetmap.org/copyright) supply the map data under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The derived database in [midtown.json](midtown.json) is available under the same license. This snapshot uses the December 5, 2026 [BBBike New York extract](https://download.bbbike.org/osm/bbbike/NewYork/) with SHA-256 `6c64a1724a6e452b1b9b30bce9f43f22a96a439a03b9cb3e07d2e131e4ac3196`. No tile service or API key is required.

To update the extract, run `uv run scene/nyc/collect.py /path/to/NewYork.osm.pbf` from the project root. The normal build uses the checked-in snapshot. When refreshing it, check the landmark identifiers, start positions and event paths against the rebuilt streets before publishing.

The extract includes a 320 m buffer for the skyline. The playable area intersects 5,874 source building outlines. The exporter trims buildings away from drivable space and writes 5,823 building shapes to the collision map. Building and part tags supply most heights. Remaining heights use storeys or estimates. The 116.6 km of street centerlines count divided carriageways separately. Street widths use lane counts, and the ground is flat. Pavement details, interiors behind glass, custom landmarks and billboards are artistic reconstructions.

## Street tour

Start on Seventh Avenue by the red steps. Head south past the cafe tables to West 43rd Street, then turn toward the blue wrap on [Nasdaq MarketSite](https://www.nasdaq.com/marketsite/welcome-to-times-square). Look up at [One Times Square](https://onetimessquare.com/new-years-eve-ball) for the ball above the observation deck. The illuminated numerals use the year when the game starts. The posters are original, static artwork.

At the Radio City map pin, follow Sixth Avenue to the [Music Hall marquee](https://www.rockefellercenter.com/documents/film-and-photo-opportunities.pdf#page=31) on West 50th Street. Walk east to the flags around [the rink](https://www.rockefellercenter.com/plan-your-day/skating/). The plaza stays in its winter configuration, with the ice raised to street level for the flat driving surface. At the Penn Station pin, look north along Eighth Avenue for Madison Square Garden.

The extract includes 3,873 mapped retail and food points at ground level or with no specified floor. The street builder fits 2,233 of these to available road-facing bays. Shop names, displays and interiors are fictional. Landmark buildings with custom entrances are excluded from this pass.

## Build and play

Run these from the project root after mounting the SSD. The first build needs Bun, uv and the same Exact toolchain as Toronto. The default output is `/Volumes/Exact/cache/build/midtown-drive`. On other machines, set `EXACT` to the engine checkout and `MIDTOWN_OUTPUT` to an absolute directory ending in `/midtown-drive`.

```sh
./play-new-york                         # build if missing and open port 8775
./play-new-york --rebuild --build-only  # refresh all geometry and simulation data
./play-new-york --refresh --build-only  # reuse geometry after code changes
./play-new-york --no-open               # serve without opening a browser
```

The launcher stages shared source files and a New York location profile in a separate app directory. It builds the scene and sidewalks from the snapshot, then generates Rust collision data and the Exact web bundle. The model from Blender stays in `target/city.glb`. [The packer](../pack/scenery.mjs) splits it and the maps into the cells in `deck/city/`, and takes the races and the names of the large streets from [courses.js](courses.js). The car models, renderer, physics and UI are shared. The start grid, landmarks, routes, local time, optional live weather coordinates, cab fleet and local records use the New York profile. Traffic and crowd density follow daily profiles derived from 2024 NYC DOT counts.

Midtown is the detailed starting district. Press **O** for the regional atlas and road routes through the five boroughs and into New Jersey. **B** opens nearby transit services. Rail routes use mapped alignments and simulated schedules. Choosing a stop advances the timetable and places you on foot near the station. The airport menu offers runway departures and approaches at JFK, LaGuardia and Newark. Roads and buildings beyond Midtown use simpler geometry. See the [regional map notes](region/README.md) for coverage and sources.

The district map (**M**) has six races, six jobs and ten landmark destinations. Choose Seventh Sprint to race south toward Penn Station. Last Train is a timed job ending at Grand Central. The driving events menu also has three solo trials. The city finale unlocks at eight stars.

## Verify

```sh
bun test scene/nyc/{courses,landmarks}.test.mjs
MIDTOWN_OUTPUT=/Volumes/Exact/cache/build/midtown-drive bun test scene/nyc/{courses,landmarks}.test.mjs
bun scene/nyc/check.mjs
```

The first command tests the source street graph and landmark data. The second checks the built collision map and scene meshes. The last command exercises the running game on port 8775 in Chromium. Set `SHOTS` to a screenshot directory to record desktop and mobile views.
