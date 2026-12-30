"""the banff springs hotel, as a set of blocks with steep roofs.

the places of its walls follow the outline of openstreetmap (way 24823886) and those of its convention centre (way
24823875). the map has no heights. they are read from photographs taken at surprise corner, with the angles between
the wings as the measure.
"""

from math import atan2, cos, pi, sin

# a point near the middle of the hotel. the outline is measured from it, in metres to the south and to the west.
AT = (-13066, 104900)
# the long house runs from the north to the south-east. its wings are square to it.
LONG = atan2(-0.475, 0.88)
CORNER = (-3.1, -55.1)
STONE, HALL = 0, 1


def along(a0, a1, b0, b1):
    """a rectangle beside the east wall of the long house: metres along the wall, and metres to the west of it."""
    a, b = (a0 + a1) / 2, (b0 + b1) / 2
    return (CORNER[0] + a * cos(LONG) - b * sin(LONG), CORNER[1] + a * sin(LONG) + b * cos(LONG), a1 - a0, b1 - b0, LONG)


def turned(south, west, long, wide, angle):
    return (south, west, long, wide, angle)


# where it stands, how high its walls are and its roof, how much of its length and width is left at the top of the
# roof, its rows of dormers, and what it is made of. a last number lifts a block above a road.
BLOCKS = [
    # the long house: the north wing, the middle tower with its four turrets, and the south wing.
    (along(-54, 0, 0, 19), 17, 26, 54, 9, 2, STONE),
    (along(-2, 18, 1, 23), 29, 46, 11, 3, 3, STONE),
    *((along(a - 2.4, a + 2.4, b - 2.4, b + 2.4), 31, 41, 0.3, 0.3, 0, STONE) for a in (-1, 17) for b in (2, 22)),
    (along(18, 66, 0, 19), 18, 27, 48, 9, 2, STONE),
    # the wing toward the river, and the lower house beside it.
    (along(0, 16, -34, 1), 21, 33, 0.6, 28, 3, STONE),
    (along(16, 25, -25, 0), 17, 23, 3, 16, 1, STONE),
    # the tower at the north end looks down the river.
    (turned(-62, -14, 21, 18, 0.297), 27, 35, 0.6, 18, 0, STONE),
    (turned(-66.5, -15.4, 11, 11, 0.297), 28, 43, 0.4, 0.4, 1, STONE),
    # the tower at the south end, with the low house behind it.
    (turned(73, -68, 19, 22, 0.379), 26, 33, 0.6, 22, 0, STONE),
    (turned(76, -61, 10, 10, 0.379), 30, 46, 0.4, 0.4, 1, STONE),
    (turned(81, -85.5, 10, 9, LONG), 17, 24, 3, 0.6, 1, STONE),
    # the great halls and the terraces toward the drive.
    (along(-32, 56, 19, 34), 12, 12.6, 87, 14, 0, STONE),
    (along(-28, 52, 34, 47), 6.6, 7.2, 79, 12, 0, STONE),
    (along(-58, -32, 19, 31), 9, 9.6, 25, 11, 0, STONE),
    (turned(-33, 13, 22, 19, 0.31), 7, 7.6, 21, 18, 0, STONE),
    # the houses beyond the court: the baths, and three wings with rooms.
    (turned(91, -124, 26, 38, -0.43), 9, 13, 14, 24, 1, STONE),
    (turned(57, -152.5, 30, 13, -0.2), 13, 20, 30, 0.6, 1, STONE),
    (turned(82, -170.5, 32, 15, -0.715), 13, 20, 32, 0.6, 1, STONE),
    (turned(159.5, -143.5, 32, 13, -1.093), 13, 20, 32, 0.6, 1, STONE),
    (turned(148, -115, 24, 14, 0.75), 11, 17, 24, 0.6, 1, STONE),
    # the convention centre around its court. its roofs are green.
    (turned(197, -55, 86, 24, 1.173), 9, 17, 86, 0.6, 1, HALL),
    (turned(177, -17, 34, 28, -0.45), 9, 17, 34, 0.6, 1, HALL),
    (turned(181, -78, 22, 28, -0.45), 9, 17, 22, 0.6, 1, HALL),
    (turned(143, -32, 9, 9, 0.35), 9.5, 17, 0.4, 0.4, 0, HALL),
]


def springs():
    """the blocks in the places of the region."""
    x, z = AT
    return {
        "at": [x, z],
        "blocks": [
            [round(x + u, 1), round(z + v, 1), round(w, 1), round(d, 1), eaves, round((angle + pi / 2) % pi - pi / 2, 4), *more]
            for (u, v, w, d, angle), eaves, *more in BLOCKS
        ],
    }
