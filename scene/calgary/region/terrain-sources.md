# Calgary terrain

The 1025 by 1025 ground grid uses 48 m spacing and comes from the [Copernicus GLO-30 digital elevation model](https://registry.opendata.aws/copernicus-dem/). The [required credit for modified data](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) applies.

Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30.

Heights are relative to a 1,040 m local reference. The builder filters roof and canopy spikes, levels the downtown core and runways and softens the transitions. Both driving and flight use the resulting surface. This is approximate game terrain.

The 4096 by 4096 picture of the atlas uses 12 m pixels. [© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium](https://esa-worldcover.org/en/data-access), available under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). It is a resampled and colour-adjusted Sentinel-2 RGBNIR composite with enhanced vegetation and water. See Zanaga et al. (2022), [ESA WorldCover 10 m 2021 v200](https://doi.org/10.5281/zenodo.7254221).

Run `uv run scene/calgary/region/raster.py /path/to/cache` from the project root to regenerate both assets. Raw elevation tiles and cropped Sentinel data remain in the external cache.

The land that the game draws, from the prairie to the Canadian Rockies, comes from `scene/editions/land.py`. Its sources are in `scene/editions/land-sources.md`.
