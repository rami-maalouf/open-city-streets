# Lebanon driving data

[OpenStreetMap contributors](https://www.openstreetmap.org/copyright) provided the map data, distributed as a [Geofabrik Lebanon extract](https://download.geofabrik.de/asia/lebanon.html). The derived database in `world.json.gz` is available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Keep the attribution visible in the game and offer this database and collector alongside it.

## Rebuild

Run this at the repository root with the [Lebanon PBF](https://download.geofabrik.de/asia/lebanon-latest.osm.pbf) saved locally. The collector uses the existing [mainland outline](../../lebanon/lebanon-border.json) from the flight terrain pipeline. Terrain, land cover and satellite imagery are separate assets documented in the [flight sources](../../lebanon/README-sources.md).

```sh
uv run scene/beirut/region/collect.py /path/to/lebanon-latest.osm.pbf
```

The packaged source is the 2026-12-12T21:21:21Z extract with SHA-256 `f016fbc3a201a772f314041fdbe18adf7454376cd1425afd043c4abe9dd7ed4f`. The mainland input has SHA-256 `c09a8fc02e6d9cf120e7c5f53526c4b403bad33f2eecd2b2d334ba22ec3d548f`. Geofabrik updates the latest file. Refresh the way IDs and review validation output if the source changes.

## Scope

Coordinates are local metres south and west of 33.8938 N, 35.5018 E, matching the flight atlas. Roads include municipal Beirut for continuous routes into and out of the detailed district. Shared vertices are retained at 0.1 m precision, while shapes between them are simplified with a 2.4 m tolerance. The collector retains the largest strongly connected component, respects mapped one-way traffic and checks shortest routes in both directions between Beirut and every exported road vertex. It checks major destinations and the airport against their original positions. Labels are snapped to reachable vertices. Distances in the game omit turn restrictions and live closures.

The 164,000 scenery boxes represent a sample of mapped building outlines outside the central district, prioritizing towns and main roads and omitting boxes that would overlap the road surface. Heights come from tagged heights and floor counts where available. Other heights and missing road widths are estimates. Bus paths follow route relation member ways and split at gaps. Named stops are included within 160 m of the mapped routes. They do not imply live service or verified schedules.

The only included civilian airport is [Beirut-Rafic Hariri International](https://www.openstreetmap.org/relation/13271009). Runway endpoints are taken from the three mapped centerlines and ordered by runway designation. Ground access is the connected public street vertex closest to the terminal centroid. These are game coordinates, unsuitable for aviation or navigation.

## Zahlé

Zahlé has its own survey inside the regional pack. It covers 9.4 km by 9.4 km and replaces the sampled scenery there with the mapped buildings, the Berdawni between its walls, its bridges, the trees and the tower of Our Lady of Zahlé.

- [zahle.json.gz](zahle.json.gz) is derived from the same Geofabrik extract page as the regional map, © OpenStreetMap contributors, under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). It uses the 2026-12-29T21:22:51Z extract with SHA-256 `dec935c49a599399163cb848790d87a0a2d3e8adb2c637f2db7acbae528373c3`. Buildings become 24,925 boxes. Parts that would stand on a street are cut away.
- [zahle.bin](zahle.bin) stores 833 × 833 signed little-endian heights in decimetres, 11.25 m apart. They are resampled from the N33 E035 tile of [Copernicus DEM GLO-30](https://registry.opendata.aws/copernicus-dem/), smoothed to remove the buildings, levelled across the streets and lowered along the river so that it always falls. At the edge they meet the 180 m terrain of the flight map.

  > produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.

  > The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30.

  When sharing these elevation data or modifications, keep both notices and pass on the obligations in [Article 6 of the Copernicus WorldDEM-30 licence](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf) to subsequent users. Do not imply endorsement by the providers.
- [zahle-tower.bin](../deck/zahle-tower.bin) is the tower that Rami Maalouf modelled for the 3D map of [maalouf.family](https://maalouf.family), packed for the game.

Most buildings have no mapped height. Their storeys are estimated from the size of the plot, the kind of building and the distance to the centre. The colours, roofs and windows are invented. The river is drawn 7.5 m wide because its width is not mapped, and it stays covered where the map shows it underground. The trees along the river and around the tower are planted by rule, in addition to the mapped ones.

Rebuild it after the regional map:

```sh
curl -fLsS -o /path/to/dem.tif https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N33_00_E035_00_DEM/Copernicus_DSM_COG_10_N33_00_E035_00_DEM.tif
uv run scene/beirut/region/zahle.py /path/to/lebanon-latest.osm.pbf /path/to/dem.tif
bun test scene/beirut/zahle.test.mjs
```

The tower only changes with its model: `bun scene/beirut/region/tower.mjs /path/to/shrine.bin`.

## Sidon

Sidon has a survey of the same kind. It covers 9.4 km by 7.4 km, from the temple of Eshmun to Our Lady of Mantara, with the Sea Castle, the old city, the port and the coast between them.

- [sidon.json.gz](sidon.json.gz) comes from the same extract as Zahlé, © OpenStreetMap contributors, under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Buildings outside the old city become 8,913 boxes. The old city keeps the outlines of its 230 mapped houses, its 127 lanes and the halls around them.
- [sidon.bin](sidon.bin) stores 833 × 657 signed little-endian heights in decimetres, 11.25 m apart. They are made like those of Zahlé, from the same tile of Copernicus DEM GLO-30. Near the shore they are held low, because the tile measures roofs there. Both notices above and the obligations of Article 6 apply to them too.
- [sidon-coast.bin.gz](sidon-coast.bin.gz) is a picture of the mapped coastline: the distance to the shore in cells of 3 m, up to 63 m to each side, and how open the sea is.

The map gives outlines, names and few heights. The storeys of the houses, the height of the castle, the domes and the minarets are estimates. Published heights of the tower of Mantara differ: the model has a shaft of 28 m with the statue on top. The house fronts, colours, domes, boats, rocks and most trees are invented by rule. The models are built in [sidon-stone.js](../deck/sidon-stone.js) from the mapped outlines and from looking at public photographs. No photograph is part of the game.

Kassir Sweets is a real shop on Cheikh Mouharram Aarify Street. Its place comes from its public map listing. The front in [storefront.js](../deck/storefront.js) is drawn for the game in ordinary letters, from looking at a public photograph of 2025. It contains no logo and no picture of the shop, and it does not imply an endorsement.

The quarter around the shop is measured by hand, because the map has only part of its houses and few of its heights. [sidon-quarter.json](sidon-quarter.json) has 57 houses, the kinds of ground, the walls, the trees, the lines and the parked cars, in metres from its origin. The measures come from looking at the public satellite view of Esri World Imagery and were compared with the outlines of OpenStreetMap. No picture is part of the game or of this repository. [quarter.py](quarter.py) joins the file to the streets of the map, and [sidon-quarter.js](../deck/sidon-quarter.js) builds it.

- **Measured:** outlines, roofs, solar panels, rooms on the roofs, terraces, car parks, walls, the garden, single trees, and the width of the streets.
- **Estimated:** floors, from how far each roof leans in the picture. They can be wrong by one floor.
- **Seen from above:** the picture was taken from the south-east, so many walls have their balconies and windows from it. The words in `walls` say what it shows.
- **Seen from the street:** 36 houses have a front in [sidon-fronts.json](sidon-fronts.json): the paint, the balconies with their rails and cloths, the doors of the shops and 83 boards. They come from looking at the public street pictures of Google Maps, taken in September 2021, and at its list of shops of December 2026. The depth of the four small houses 41a, 33p, 33w and Eb is an estimate.
- **Invented by rule:** the walls that no picture shows, the tanks and dishes, the stems below the closed leaves of the garden, and the colours of the boards of ZERO 3 CO., Gravita Dress, Abo ElOla Group and Original Stores, which opened after the pictures. A photograph can replace each of them: change that wall in the file.

[shopnames.js](../deck/shopnames.js) writes the names in ordinary letters. The boards have no logos, no pictures and no telephone numbers, and none of them implies an endorsement. No street picture was stored in the game or in this repository. A shop may have moved or changed its name since the pictures. The first word of the dairy board on house 33 and the two boards on house A are the likely reading of worn letters. A board that nobody could read has its colours and no name.

Streets keep the course of the map, which lies up to 3 m beside the real asphalt, so some parked cars stand up to 2.6 m from their true place.

Rebuild it after the regional map:

```sh
uv run scene/beirut/region/sidon.py /path/to/lebanon-latest.osm.pbf /path/to/dem.tif
bun test scene/beirut/sidon.test.mjs
```
