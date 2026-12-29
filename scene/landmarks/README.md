# Toronto landmark pilot

Open one of the [three GLBs](toronto/) in a glTF 2.0 viewer. Each file contains the complete exterior mesh, daytime materials and PNG textures for one landmark. An ordinary viewer opens it at the origin. To put the building on a map, read the matching JSON file or the default glTF scene's `extras`. The JSON also names the model and includes its SHA-256 digest.

**Local evaluation only.** No standalone model license has been selected. The [project notices](https://github.com/rami-maalouf/open-city-streets/blob/main/NOTICES.md) distinguish the code and documentation license from the artwork and map data. The map data and reference footprints are © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [Overture Maps Foundation](https://docs.overturemaps.org/attribution/) under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

## Place the models

Project each WGS84 longitude and latitude into the same local frame in metres. Put the model origin on the host's terrain there. The height above sea level is unknown. In glTF, positive X points east, Y points up and Z points south. For a Y-up scene with this orientation, translate by `[east, groundHeight, -north]`. Use a scale of one and leave the rotation alone. The meshes already include the recorded adjustment from the game's orientation.

| Model | Highest point above local ground | Placement and limits |
| --- | ---: | --- |
| [CN Tower](toronto/cn-tower.glb) · [metadata](toronto/cn-tower.json) | 553.33 m | Origin at the tower axis. The export turns the tripod 5.39° counterclockwise as seen from above to align its feet with the mapped corners. The modeled feet are wider than the mapped ones. Canopy supports extend 11 cm into the ground. |
| [Union Station](toronto/union-station.glb) · [metadata](toronto/union-station.json) | 23.62 m | Origin at the footprint centroid. The Front Street inscription faces north and slightly east. The height comes from the game's Great Hall exterior. The model omits the interior and rail platforms. |
| [First Canadian Place](toronto/first-canadian-place.glb) · [metadata](toronto/first-canadian-place.json) | 355 m | Origin at the footprint centroid. The main roof is 292 m high. The penthouse reaches 298 m and the tallest modeled antenna adds 57 m. |

The game supplies the geometry and canvas artwork. The export approximates the tower shader and stone finishes with static materials. Its surfaces can be open underneath. It includes no interior lighting simulation, collision geometry or terrain.

## Verify independently

From the directory containing this file, run the following with [uv](https://docs.astral.sh/uv/). The first run installs Blender's Python module and projection libraries. The checker reads only the GLBs, their metadata and the reference footprints.

```sh
uv run check.py --save Toronto.blend
```

Omit `--save Toronto.blend` to check without writing a scene. The reader projects anchors and footprints independently of the game's coordinates, imports each GLB in Blender, and checks the digest, textures, heights, ground coverage and orientation. It checks the tower feet, station inscription and western antenna because a symmetric footprint can conceal a wrong turn.

[Reference footprints](footprints.geojson) retain the original polygons, IDs, primary names and OSM source record IDs of three buildings from the [Overture buildings release](https://docs.overturemaps.org/guides/buildings/) of 2026-12-16.0. Each match uses the OSM way number. The IDs refer to buildings, not places or building parts. Both datasets draw on OSM, so agreement tests the conversion and placement. Only a separate survey could establish real-world accuracy.

## Rebuild in Open City Streets

Run from the repository root with the project's Exact checkout and Playwright Chromium installed. No new map download or city build is needed.

```sh
bun exact.mjs --help
bun install --cwd scene --frozen-lockfile
bun scene/landmarks/export.mjs
bun test scene/landmarks/portable.test.mjs scene/landmarks.test.mjs
uv run scene/landmarks/check.py
```

The exporter calls the three existing model builders separately. Blender writes intermediate geometry under `target/landmarks/`. Chromium draws the game's textures in an offline page. The final files go to `scene/landmarks/toronto/`. A different font installation or Chromium version can change the rasterized lettering and digests.
