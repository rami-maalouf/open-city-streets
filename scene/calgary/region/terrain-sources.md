# Calgary terrain

The ground has two grids. The city and its fields have 1025 by 1025 heights every 48 m, in metres. The Bow valley, from the edge of the city to Canmore, has 513 by 769 heights every 96 m, in decimetres. Both grids have the same heights along the edge that they share. Both come from the [Copernicus GLO-30 digital elevation model](https://registry.opendata.aws/copernicus-dem/). The [required credit for modified data](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) applies.

Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.

Heights are relative to a 1,040 m local reference. The builder filters roof and canopy spikes, levels the downtown core and runways and softens the transitions. In the valley it also smooths the ground along the main roads and makes it level across them, so that a car can follow the highway over the crest at Scott Lake Hill and down to the mountains. Both driving and flight use the resulting surface. This is approximate game terrain.

The 5120 by 2048 picture of the atlas uses 24 m pixels. It contains modified Copernicus Sentinel data (2021) processed by the [ESA WorldCover consortium](https://esa-worldcover.org/en/data-access) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). It is a resampled and colour-adjusted Sentinel-2 RGBNIR composite with enhanced vegetation and water. See [Zanaga et al. 2022](https://doi.org/10.5281/zenodo.7254221).

Run `uv run scene/calgary/region/raster.py /path/to/cache` from the project root to regenerate the heights and the picture. The valley follows the roads in `world.json.gz`, so run `build.py` first. Raw elevation tiles and cropped Sentinel data remain in the external cache.

The land that the game draws, from the prairie to the Canadian Rockies, comes from `scene/editions/land.py`. Its sources are in `scene/editions/land-sources.md`.
