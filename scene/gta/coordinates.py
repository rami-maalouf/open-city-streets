"""metres south and west of bremner boulevard, in the district's projection."""

LAT, LON = 43.6407061, -79.3915229
SOUTH, EAST = 111100, 80500
BOUNDS = (-98304, -79872, 61440, 110592)
STEP = 128
# a little beyond each campus so that the walks and streets meet.
CAMPUSES = {
    "mcmaster": (43.2546, -79.932, 43.269, -79.909),
    "waterloo": (43.464, -80.555, 43.480, -80.532),
}


def local(lat, lon):
    return round((LAT - lat) * SOUTH, 1), round((LON - lon) * EAST, 1)


# detailed footprints, aligned to the corners of terrain cells
# (north, east, south, west).
SITES = {
    "mcmaster": (41216, 41728, 42624, 43008),
    "waterloo": (18176, 92160, 19456, 93440),
}
