# The land beyond the streets

The files in each city's `land` folder hold the colour, the relief and the houses of the country around it, cut into square tiles. `land.py` cuts them from open data, and a worker in the browser paints the ground from them.

[© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium](https://esa-worldcover.org/en/data-access). The colour and the land cover use the 2021 Sentinel-2 RGBNIR annual composite and the 2021 v200 land cover classification under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See Zanaga et al. (2022), [ESA WorldCover 10 m 2021 v200](https://doi.org/10.5281/zenodo.7254221). The game resamples them, removes what is left of the light and adds roads, roofs, trees and fields.

The relief uses the [Copernicus GLO-30 digital elevation model](https://registry.opendata.aws/copernicus-dem/). Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30. Close to the eye the drawn ground follows the coarser height grid that cars and planes touch.

The houses are the building outlines of [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright), reduced to boxes. They are available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Heights without a survey are estimates.

The grain of soil, grass, rock, rippled sand and paving slabs close to the car comes from the scans `rocky_trail`, `withered_grass`, `leafy_grass`, `rock_face_03`, `sandy_gravel`, `aerial_beach_01` and `concrete_pavement_02` of [Poly Haven](https://polyhaven.com/textures), released under [CC0](https://creativecommons.org/publicdomain/zero/1.0/).

## Rebuilding

Build the city once, because the relief follows its levelled heights. Then run these commands from the repository root. The cache keeps the downloads. The map extract is the one that the region of the city uses, see the readme in its `region` folder.

```sh
uv run scene/editions/earth.py /path/to/cache/earth
uv run scene/editions/land.py beirut /path/to/cache/ground <build>/deck /path/to/lebanon-latest.osm.pbf
```
