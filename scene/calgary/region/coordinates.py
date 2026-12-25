"""metres south and west of downtown calgary."""

LAT, LON = 51.047, -114.064
SOUTH, EAST = 111200, 70000
# the city and its fields, and the bow valley as far as banff and the road to sunshine.
CITY = (-22000, -24000, 27152, 25152)
VALLEY = (-22000, 25152, 27152, 117312)
BOUNDS = (-22000, -24000, 27152, 117312)
# the heights of the valley lie 96 m apart.
CELLS = [(VALLEY[2] - VALLEY[0]) // 96, (VALLEY[3] - VALLEY[1]) // 96]
CORE = (-1210, -1210, 1160, 1710)
# the eastbound highway comes in over the western edge. the map begins its last piece four kilometres behind it.
BEHIND = 6000


def local(lat, lon):
    return round((LAT - lat) * SOUTH, 1), round((LON - lon) * EAST, 1)
