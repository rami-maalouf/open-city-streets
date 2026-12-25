# Calgary and the foothills

The regional map covers 49.152 km from north to south and 141.312 km from the prairie in the east to the far side of Banff in the west. Its origin is 51.047° N, 114.064° W. Local X increases southward at 111,200 metres per degree and Z increases westward at 70,000 metres per degree. The shared street graph includes central Calgary, Springbank, Chestermere, the roads around CrossIron Mills and the Trans-Canada Highway through the Bow valley. West of the city, only the towns have all their streets. The game simplifies grades, interchanges and driving restrictions.

In the atlas, select **Rockies · Trans-Canada Highway** for a westbound start on the crest near Springbank. **Foothills · Highway 1A** starts northwest of Calgary on the road toward Cochrane. **Scott Lake Hill** starts on the highest point of the highway, with the front ranges ahead. All three face west in **Fly over**. **Scotsman’s Hill**, **Crescent Heights**, **Calgary Zoo** and **Nose Hill Park** look toward downtown from the air. See the [terrain and mountain sources](terrain-sources.md) for the limits of flight and scenery.

## The highway to Canmore and Banff

The city ends 25 km west of downtown. The 92 km behind that line are cut into ten strips across the highway. A strip holds its roads, houses, heights and roadside. The game loads it when a player comes within 14 km, looks at it on the map or wants to go there.

OpenStreetMap says which road crosses above another one, but not how high. The builder sets a bridge 6.2 m above the road or the railway that it crosses. The roads that lead to it climb over 230 m on the highway and over 130 m elsewhere. A bridge over water is level with its banks. The map draws the two bridges for animals, near Lac des Arcs and west of Banff, as short tunnels. The highway keeps its level there, and the bridge is a bank of earth on two arches of concrete. The height of the arches and the slope of the earth are estimates.

Guard rails, cable barriers, concrete barriers, power lines, speed limits, exit numbers and the places on the signs come from OpenStreetMap. The fence of the right of way is mapped only in places, so it runs along the whole road at one distance. Nobody has mapped the green signs. They stand where Alberta usually sets them before an exit. In the national park an exit has the names of the map and no number, and the fence is a high one on both sides. The shoulders, the columns of the bridges and the lamps are illustrative.

## Banff

Choose **Banff** to start on Banff Avenue below Cascade Mountain. **Banff Springs Hotel**, **Surprise Corner**, **Vermilion Lakes**, **Mount Norquay** and **Two Jack Lake** have starts of their own. The town has all its streets and all its buildings from OpenStreetMap. Most buildings have no number of floors there, so their heights are estimates. Their fronts are the ones that every town of the game has.

The survey has two roads for the avenue. They lie closer together than they are wide, so one road of 15.8 m takes their place from the bridge to Wolf Street. The trees and the benches stand where the map has them. The strip in the middle, its tubs of flowers, its lamps with banners and the pillars at the corners follow [a photograph of the avenue](https://commons.wikimedia.org/wiki/File:Banff_Avenue_-_Cascade_Mountain.jpg). Their places are estimates, and the pictures on the banners were drawn for the game.

The Banff Springs Hotel has a model of its own. Its outline is the one of the map. The heights of its wings, its towers and its roofs were read from photographs, like [this one from Surprise Corner](https://commons.wikimedia.org/wiki/File:Banff_Springs_Hotel_-_Fall_2013-2.jpg). The trees in front of Surprise Corner are taken away, so that the hotel shows. The game does not include the photographs.

## University of Calgary

Choose **University of Calgary** to frame the northwest main campus in the atlas. **Drive here** starts at the University Court loop looking toward Taylor Quad. Get out with **E** and walk forward past the pools toward MacEwan Hall. You can also select the Olympic Oval, Cascade Hall, University Station, MacEwan Hall or Schulich School of Engineering. **Fly over** approaches from the east.

The same Alberta extract supplies campus footprints, building parts, outdoor paths, plazas, playing fields, parking and planting areas. The [university’s main campus map](https://www.ucalgary.ca/sites/default/files/teams/157/UCalgary-Main_Campus_Map-20230724.pdf) was used to check names and coverage. On campus, the builder prefers mapped heights, then matching City roof samples or storey estimates. It approximates collisions with one-metre strips aligned to each building section and keeps the ground under overhead links clear. Paths stay outside the driving graph.

The scene models exteriors. The signs, façades, station span, trees added to mapped groves and lawns, and the Oval’s roof profile are illustrative. Steps and the short quad footbridge are level with the paths. The elevated station and building links are scenery. The footprints reflect the map snapshot, including the former [Varsity Courts](https://www.ucalgary.ca/ancillary/residence/current-residents/varsity-courts) site, and may lag construction.

## Map sources

- Roads, stops, rail alignments and what stands beside the highway to Banff, and the trees and benches of Banff, come from [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright), via [Geofabrik Alberta](https://download.geofabrik.de/north-america/canada/alberta.html), 13 December 2026. The derived regional databases in `world.json.gz` and `roadside.json.gz` are available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
- Contains information licensed under the [Open Government Licence – City of Calgary](https://data.calgary.ca/stories/s/Open-Calgary-Terms-of-Use/u45n-7awa). The City of Calgary’s [3D Buildings – Citywide](https://data.calgary.ca/Base-Maps/3D-Buildings-Citywide/cchr-krqg) geodatabase from January 2023 supplies the regional footprints and heights. Outside downtown and the main campus, each retained building uses an oriented rectangle around the roof and walls, inset by five percent, with the measured roof-to-ground height. The builder excludes the detailed downtown district, invalid samples and boxes that overlap a road or shoulder. It keeps tall structures and samples the rest more sparsely in the suburbs. The game draws and collides with the same simplified volumes.
- The City survey ends at the city limits. The houses of Cochrane, Bragg Creek, Morley, Exshaw, Canmore and Banff are the building outlines of the same Alberta extract, reduced to boxes. Their heights are estimates.
- The [CTrain network](https://www.calgarytransit.com/content/dam/transit/rider-information/CTrain%20Map-Dec2025.pdf) follows the [Red Line](https://www.openstreetmap.org/relation/2653243) and [Blue Line](https://www.openstreetmap.org/relation/1924533). The game combines nearby platforms, uses one track alignment per service and simulates departure times.
- The [OurAirports public domain runway table](https://ourairports.com/data/) supplies the three active runway pairs at [Calgary International](https://ourairports.com/airports/CYYC/runways.html). The initial departure uses runway 29. Springbank Airport is a road destination. This scenery is for gameplay only.
- The WestJet Boeing 737-800 uses locally drawn markings based on [C-FUJR at YYC in November 2018](https://commons.wikimedia.org/wiki/File:WestJetBoeing737-800C-FUJR_YYCNovember2018.jpg). The game does not include the photograph.

## Rebuild the regional database

Run from the repository root with an external cache. The Alberta extract has MD5 `45b308bf76815ea0fa4d59b8bcc5a88c`. The City geodatabase archive has MD5 `2761a54fca13e8bc6f415affcea27940`. Recheck the highway starts, stations and runway numbers if using newer snapshots.

```sh
cache="${TMPDIR:-/tmp}/calgary"
mkdir -p "$cache/lidar"
curl -fLsS -o "$cache/alberta.osm.pbf" https://download.geofabrik.de/north-america/canada/alberta/alberta-261213.osm.pbf
curl -fLsS -o "$cache/Buildings_3D.gdb.zip" 'https://data.calgary.ca/api/views/cchr-krqg/files/33eaa584-0e5f-4c70-a093-b222d3077a2f?download=true&filename=Buildings_3D.gdb.zip'
unzip -qn "$cache/Buildings_3D.gdb.zip" -d "$cache/lidar"
curl -fLsS -o "$cache/runways.csv" https://davidmegginson.github.io/ourairports-data/runways.csv
uv run scene/calgary/region/extract.py "$cache/alberta.osm.pbf" "$cache"
uv run scene/calgary/region/build.py "$cache"
uv run scene/calgary/region/check.py
uv run scene/calgary/region/raster.py "$cache"
uv run scene/calgary/region/roadside.py "$cache/alberta.osm.pbf"
```
