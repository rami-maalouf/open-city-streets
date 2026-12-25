# Open City Streets licensing and credits

The [MIT license](LICENSE) covers the original source code and documentation by Rami Maalouf. The project includes software, data and media with separate terms. Keep the relevant notices when redistributing them.

## Software

| Component | License and credits |
| --- | --- |
| [Exact](https://github.com/expo/exact), including the generated CLI and starter code | [MIT](deck/exact-license.txt), © 2026 650 Industries, Inc. (Expo) |
| [Three.js](https://github.com/mrdoob/three.js), bundled in `deck/three.js` and the [website globe](hosting/ocs/world/globe.js) | [MIT](deck/three-license.txt), © 2010-2026 Three.js authors |
| [meshoptimizer](https://github.com/zeux/meshoptimizer), bundled with Three.js and in `deck/meshopt.js` to decode vehicles and city cells | [MIT](deck/meshopt-license.txt), © 2016-2026 Arseny Kapoulkine |
| [Earcut 3.0.2](https://github.com/mapbox/earcut/tree/v3.0.2), included in Three.js | [ISC](deck/three-license.txt), © 2024 Mapbox |

Dependencies installed separately retain their own licenses. The [scene](scene/package.json) and [hosting](hosting/package.json) manifests list the direct JavaScript dependencies. The [hub build](hosting/ocs/stage.mjs) copies the installed Three.js license to `/media/three-license.txt` alongside the globe bundle.

## Maps and public data

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The derived databases are available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/), including geographic data embedded in generated JavaScript and Rust files. The [Toronto data inventory](README.md#data-and-assets) lists the local extracts. The Toronto scene in `deck/city/` and the illustrated [launch map](launch/public/media/map.webp) also use this data.

Contains information licensed under the [Open Government Licence - Toronto](https://open.toronto.ca/open-data-licence/), including traffic counts, TTC schedule data, 3D building massing, [Street Tree Data](https://open.toronto.ca/dataset/street-tree-data/) and [Topographic Mapping - Physical Location of Trees](https://open.toronto.ca/dataset/topographic-mapping-physical-location-of-trees/). Contains information licensed under the [Open Government Licence - Canada](https://open.canada.ca/en/open-government-licence-canada), including Natural Resources Canada lidar heights. See the [Toronto sources and modifications](README.md#data-and-assets).

The lists of benches, bins, hydrants, racks, boxes, meters and shelters in `scene/street.json` and `scene/*/street.json` join OpenStreetMap with the open data of the cities, so they are available under the Open Database License 1.0. [Their script](scene/furniture.py) keeps the place and the kind of each thing. They contain information licensed under the [Open Government Licence - Toronto](https://open.toronto.ca/open-data-licence/) and the [Open Government Licence - City of Calgary](https://data.calgary.ca/stories/s/Open-Calgary-Terms-of-Use/u45n-7awa), data of the City of New York from [NYC Open Data](https://opendata.cityofnewyork.us/), and data of the City and County of San Francisco from [DataSF](https://datasf.org/opendata/) under the [Public Domain Dedication and License](https://opendatacommons.org/licenses/pddl/1-0/).

The time run on Bay Street uses `deck/past/` and `scene/past/`. The files with outlines and years derive from OpenStreetMap and are available under the Open Database License 1.0. The years also use the [heritage register](https://open.toronto.ca/dataset/heritage-register/) under the Open Government Licence - Toronto, [Wikidata](https://www.wikidata.org/) under [CC0](https://creativecommons.org/publicdomain/zero/1.0/) and years of completion from [Wikipedia](https://en.wikipedia.org/wiki/List_of_tallest_buildings_in_Toronto). The photographs `bay-1903.jpg` (Alexander W. Galbraith, Series 409, Item 61) and `bay-1904.jpg` (William James, Fonds 1244, Item 2) are from the City of Toronto Archives and in the public domain. Keep their credits.

The following regional notes give the sources, licenses, modifications and required attribution for each map pack. Keep the notices with the data.

| Region | Sources |
| --- | --- |
| New York | [Midtown](scene/nyc/README.md), [regional map](scene/nyc/region/README.md), [street activity](scene/editions/activity/README.md) |
| Beirut and Lebanon | [Beirut Urban Lab, CNRS and OpenStreetMap](scene/beirut/README-sources.md), [regional map](scene/beirut/region/README-sources.md), [terrain and satellite imagery](scene/lebanon/README-sources.md) |
| Dubai | [Downtown](scene/dubai/README-sources.md), [regional map, imagery and Copernicus WorldDEM-30 obligations](scene/dubai/region/README-sources.md) |
| San Francisco | [City](scene/sf/README-sources.md), [Bay Area](scene/sf/region/README-sources.md) |
| Calgary | [City](scene/calgary/README-sources.md), [landmarks](scene/calgary/landmark-sources.md), [regional map](scene/calgary/region/README-sources.md), [terrain](scene/calgary/region/terrain-sources.md) |
| Open City Streets globe | [Natural Earth land and lake data](hosting/ocs/world/land-data/README.md) |

The files `scene/facts.json` and `scene/{nyc,beirut,dubai,sf,calgary}/facts.json` keep in one short row what public surveys say about a building: its year, floors, use, walls and colour. [`facts.py`](scene/facts.py) joins the tags of OpenStreetMap with the registers below, saved on 23 December 2026, so these files are available under the Open Database License too. They hold no owner and no address.

| City | Registers | Terms |
| --- | --- | --- |
| Toronto | [Heritage register](https://open.toronto.ca/dataset/heritage-register/), [business improvement areas](https://open.toronto.ca/dataset/business-improvement-areas/), [neighbourhoods](https://open.toronto.ca/dataset/neighbourhoods/) | [Open Government Licence - Toronto](https://open.toronto.ca/open-data-licence/) |
| New York | [PLUTO](https://data.cityofnewyork.us/d/64uk-42ks) of the Department of City Planning, [buildings](https://data.cityofnewyork.us/d/5zhs-2jue) of the Office of Technology and Innovation, [facade filings](https://data.cityofnewyork.us/d/xubg-57si), [landmarks](https://data.cityofnewyork.us/d/gpmc-yuvp) of the Landmarks Preservation Commission, [storefronts](https://data.cityofnewyork.us/d/92iy-9c3n) | [NYC Open Data terms of use](https://opendata.cityofnewyork.us/overview/#termsofuse) |
| San Francisco | [Property tax rolls](https://data.sfgov.org/d/wv5m-vpq2), [tall buildings](https://data.sfgov.org/d/5kya-mfst), [land use](https://data.sfgov.org/d/c5ge-t6pj), [neighborhoods](https://data.sfgov.org/d/gfpk-269f) | [PDDL 1.0](https://opendatacommons.org/licenses/pddl/1-0/) for the first two, [CC0](https://creativecommons.org/publicdomain/zero/1.0/) for the land use, public domain for the neighborhoods |
| Calgary | [Property assessments](https://data.calgary.ca/d/4bsw-nn7w), [communities](https://data.calgary.ca/d/surr-xmvs), [historic resources](https://data.calgary.ca/d/99yf-6c5u), [buildings](https://data.calgary.ca/d/uc4c-6kbd), [business licences](https://data.calgary.ca/d/vdjc-pybd) | [Open Government Licence - City of Calgary](https://data.calgary.ca/stories/s/Open-Calgary-Terms-of-Use/u45n-7awa) |
| Beirut | The survey of the [Beirut Urban Lab and CNRS](scene/beirut/README-sources.md) | [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/) |
| Dubai | None, only the tags of OpenStreetMap | [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/) |

If you operate your own deployment, check the terms for the optional live [weather](https://open-meteo.com/en/terms) and [aircraft](https://www.adsb.lol/) services separately.

## Street recordings

The three clips under `deck/ambience` use excerpts from these Toronto field recordings released under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). The [audio preparation script](scene/music/streets.mjs) selects sections of the high-quality MP3 previews, filters and crossfades them, and adjusts their loudness. Run `bun scene/music/streets.mjs` with FFmpeg installed to rebuild them.

| Game sound | Freesound sources |
| --- | --- |
| Daytime traffic | [Chinatown street, Toronto](https://freesound.org/people/TRP/sounds/616851/) by TRP |
| Nighttime traffic | [Distant traffic from a residential rooftop](https://freesound.org/people/TRP/sounds/572530/) by TRP |
| Sidewalk voices and footsteps | [Luminato food festival on John Street](https://freesound.org/people/geogblog/sounds/157829/) and [A walk through Toronto's Koreatown](https://freesound.org/people/geogblog/sounds/157713/) by geogblog |

## Models, artwork and fonts

- The [current cars](deck/vehicle-credits.txt) are original, unofficial models of the Porsche 911 GT3, BMW M3 and Mercedes-AMG G 63. The [model sources and references](scene/production/README.md) use geometry and rigging tools shared with Exact Racing. Earlier releases and recordings of the Vector GT and Vector R used an adaptation of Car Concept by Eric Chadwick, © 2024 Darmstadt Graphics Group GmbH, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). That car was based on Unity Fan’s CC0 Concept Car 004. Earlier versions removed the logos, plate, steering emblem and wiper, simplified materials, straightened the axles, rigged the wheels and added their own lamps and plates. See the [original model](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept) and [upstream exclusions](https://github.com/KhronosGroup/glTF-Sample-Assets/blob/main/Models/CarConcept/LICENSE.md).
- Earlier releases also used the [Mint sedan](https://mint.gg/free-3d-models/realistic-modern-car) and [crossover](https://mint.gg/free-3d-models/red-crossover-suv). These and the Poly Haven textures and environments are [CC0](https://creativecommons.org/publicdomain/zero/1.0/). The [asset list](README.md#data-and-assets) links to the environments.
- The stones of the roads and pavements come from scans under [CC0](https://creativecommons.org/publicdomain/zero/1.0/): Asphalt 026 A, 031 and 032 by [ambientCG](https://ambientcg.com/) and Granular Concrete and Asphalt 04 by [Poly Haven](https://polyhaven.com/). The [preparation script](scene/street-grain.py) packs them into four pictures.
- The goods in the shop windows and the rooms behind the glass come from models and panoramas by [Poly Haven](https://polyhaven.com/) under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). The [goods](scene/modules/goods.py) and [rooms](scene/modules/rooms.py) scripts name each one.
- The invented names over the shops are pictures drawn with fonts from [Google Fonts](https://fonts.google.com/) under the [SIL Open Font License](https://openfontlicense.org/). The [names script](scene/modules/names.py) lists the fonts. The font files do not ship with the game.
- The people of the streets, their clothes and their moves come from the [Microsoft Rocketbox Avatar Library](https://github.com/microsoft/Microsoft-Rocketbox), © 2020 Microsoft, under the [MIT License](deck/people/LICENSE.txt). The [scripts](scene/people/README.md) give them fewer triangles, smaller pictures and other colours.
- [Archivo](launch/public/fonts/archivo-license.txt), [Mr Dafoe](launch/public/fonts/mr-dafoe-license.txt), [Anton](launch/concepts/anton-license.txt), [Fredoka](hosting/ocs/public/fonts/fredoka-license.txt) and [Nunito](hosting/ocs/public/fonts/nunito-license.txt) carry their respective SIL Open Font License notices.
- The [launch artwork and film credits](launch/README.md#map-and-film) describe how the illustrations, game footage and effects were made. The MIT license does not cover the project's standalone artwork, audio, videos, wordmark or branding. For permission to reuse those materials beyond existing rights, [contact Rami Maalouf](https://www.linkedin.com/in/rami-m).
- Names, logos, crests and trademarks belong to their respective owners. This independent game is not affiliated with or endorsed by the public agencies, transit operators or other brands depicted.
