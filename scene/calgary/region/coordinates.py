"""metres south and west of downtown calgary."""

LAT, LON = 51.047, -114.064
SOUTH, EAST = 111200, 70000
# the city and its fields, and the bow valley as far as canmore and the first peaks.
CITY = (-22000, -24000, 27152, 25152)
VALLEY = (-22000, 25152, 27152, 98880)
BOUNDS = (-22000, -24000, 27152, 98880)
CORE = (-1210, -1210, 1160, 1710)


def local(lat, lon):
    return round((LAT - lat) * SOUTH, 1), round((LON - lon) * EAST, 1)
