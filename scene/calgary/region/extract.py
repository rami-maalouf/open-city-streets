# /// script
# requires-python = ">=3.12"
# dependencies = ["osmium==4.2.0", "numpy==2.5.5", "shapely==2.2.0"]
# ///
"""read calgary from the alberta osm extract."""

import sys
from pathlib import Path

import coordinates
import numpy as np
from campus_survey import collect

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from editions.footprints import footprints
from editions.survey import filter_source


def houses(source, cache):
    # the survey of the city ends at its limits. the towns west of it come from the map.
    found = footprints(source, coordinates.LAT, coordinates.LON, coordinates.SOUTH, coordinates.EAST, 2)
    _, e, _, w = coordinates.VALLEY
    np.save(cache / "houses.npy", found[(found[:, 1] > e) & (found[:, 1] < w)])


if __name__ == "__main__":
    source, cache = sys.argv[1], Path(sys.argv[2])
    filter_source(source, cache, coordinates)
    collect(source, cache)
    houses(source, cache)
