"""north american bays: window walls, warehouses, main streets, houses and the towers of the banks."""

from .kit import Module, arched, rect
from .pieces import railing, sash, shopfront, surround


def pane():
    # a condo tower: a pale slab edge, dark spandrel glass and three narrow windows.
    m = Module("pane", 3.0, 2.9, room="home")
    m.opening(rect((0, 3.0), (0.2, 2.9)), 0.1)
    m.box("trim", (0, 3.0), (0, 0.2), (0, 0.06), 0.012)
    m.box("accent", (0, 3.0), (0.2, 0.78), (-0.1, -0.05), 0.01)
    m.frame("trim", (0, 3.0), (0.78, 2.9), -0.02, 0.045, (3, 1), 0.05)
    m.box("trim", (1.02, 1.98), (0.8, 0.84), (-0.06, -0.01), 0.005)
    m.close("trim")
    return m


def inset():
    # the same tower where a balcony is cut into it, behind a sheet of glass.
    m = Module("inset", 3.0, 2.9, room="home")
    m.opening(rect((0.06, 2.94), (0.2, 2.78)), 1.5, "trim")
    m.box("trim", (0, 3.0), (0, 0.2), (0, 0.06), 0.012)
    m.frame("trim", (0.06, 2.94), (0.2, 2.78), -1.42, 0.05, (3, 1), 0.06)
    m.box("metal", (0.06, 2.94), (0.2, 0.24), (-0.06, 0.0), 0)
    m.close("trim")
    railing(m, (0.06, 2.94), (0.22, 1.28), 0.01, 0)
    return m


def terrace():
    # a slab that runs out of the tower on every floor, with glass before it.
    m = Module("terrace", 3.4, 2.95, room="home")
    m.opening(rect((0, 3.4), (0.16, 2.95)), 0.12)
    m.frame("metal", (0, 3.4), (0.16, 2.95), -0.05, 0.05, (3, 1), 0.06)
    m.close("trim")
    m.part("trim", (0.04, 3.36), (-0.2, 0.0), (0, 1.7), 0.02)
    railing(m, (0.06, 3.34), (0.0, 1.08), 1.66, 0)
    return m


def band():
    # long blocks of brick red bands, with dark glass set back between them.
    m = Module("band", 3.2, 2.95, room="home")
    m.opening(rect((0, 3.2), (1.12, 2.95)), 0.5)
    m.frame("metal", (0, 3.2), (1.12, 2.9), -0.42, 0.05, (2, 1), 0.06)
    m.close("wall")
    m.part("wall", (0, 3.2), (0.0, 1.12), (0, 0.34), 0.02)
    m.box("trim", (0, 3.2), (1.12, 1.2), (0.12, 0.34), 0.01)
    return m


def grid():
    # a pale precast frame around white windows.
    m = Module("grid", 3.4, 3.0, room="home", spot=(0.1, 0.02))
    m.opening(rect((0.32, 3.08), (0.42, 2.72)), 0.34)
    m.frame("trim", (0.32, 3.08), (0.42, 2.72), -0.24, 0.07, (3, 1), 0.07)
    m.box("trim", (0.32, 3.08), (1.05, 1.12), (-0.28, -0.22), 0.005)
    m.box("wall", (0, 3.4), (0.0, 0.05), (-0.03, 0.02), 0.005)
    m.close()
    return m


def curtain():
    # an office tower: glass from edge to edge, behind thin fins of metal.
    m = Module("curtain", 3.0, 3.9, room="office")
    m.opening(rect((0, 3.0), (0, 3.9)), 0.09)
    m.box("accent", (0, 3.0), (0, 0.95), (-0.09, -0.05), 0.01)
    m.face("glass", [(p, -0.06, q) for p, q in rect((0, 3.0), (0.95, 3.9))])
    for z in (0.95, 3.86):
        m.box("metal", (0, 3.0), (z - 0.03, z + 0.03), (-0.06, 0.0), 0.005)
    for x in (0, 1.5, 3.0):
        m.box("metal", (x - 0.035, x + 0.035), (0, 3.9), (-0.06, 0.12), 0.008)
    return m


def piers():
    # a tower of the seventies: stone from the street to the sky, dark glass between.
    m = Module("piers", 3.0, 3.8, room="office")
    for x in (0.38, 1.88):
        m.opening(rect((x, x + 0.74), (0.9, 3.5)), 0.42)
        m.face("glass", [(p, -0.4, q) for p, q in rect((x, x + 0.74), (0.9, 3.5))])
        m.box("accent", (x, x + 0.74), (0.0, 0.9), (-0.2, -0.06), 0.01)
    m.holes += [rect((x, x + 0.74), (0.0, 0.9)) for x in (0.38, 1.88)]
    m.close()
    for x in (0.0, 1.5, 3.0):
        m.box("wall", (x - 0.3, x + 0.3), (0, 3.8), (0, 0.24), 0.03)
    m.parts += [("wall", (1.2, 1.8), (0, 3.8), (0, 0.24)), ("wall", (-0.3, 0.3), (0, 3.8), (0, 0.24))]
    return m


def punched():
    # stone or brick offices of the twenties: a pair of sash windows over a stone sill.
    m = Module("punched", 3.2, 3.7, room="office", spot=(0.42, 0.95))
    for x in ((0.38, 1.42), (1.78, 2.82)):
        m.opening(rect(x, (0.95, 2.95)), 0.24)
        sash(m, x, (0.95, 2.95), -0.12)
        m.box("trim", (x[0] - 0.08, x[1] + 0.08), (0.82, 0.95), (0, 0.09), 0.012)
        m.box("trim", (x[0] - 0.06, x[1] + 0.06), (2.95, 3.16), (0, 0.03), 0.01)
    m.close()
    return m


def plinth():
    # the first floor of the same offices: courses of cut stone, wide windows, and a band above them.
    m = Module("plinth", 3.2, 3.7, room="office")
    m.opening(rect((0.45, 2.75), (0.5, 3.0)), 0.36)
    m.frame("accent", (0.45, 2.75), (0.5, 3.0), -0.24, 0.07, (3, 2), 0.06)
    for i in range(6):
        z = 0.05 + i * 0.56
        for a, b in ((0.0, 0.45), (2.75, 3.2)):
            m.box("wall", (a, b), (z, z + 0.5), (0, 0.07), 0.03)
    m.box("trim", (1.4, 1.8), (2.96, 3.36), (0, 0.16), 0.04)
    m.close()
    m.part("trim", (0, 3.2), (3.42, 3.66), (0, 0.24), 0.04)
    return m


def attic():
    # their last floor: three narrow arches between pilasters, under a carved band.
    m = Module("attic", 3.2, 3.7, room="office")
    for x in (0.36, 1.28, 2.2):
        m.opening(arched((x, x + 0.64), (0.75, 2.45), 0.32), 0.3, arch=(0.32, 0))
        sash(m, (x, x + 0.64), (0.75, 2.5), -0.16)
        m.plate("glass", arched((x, x + 0.64), (2.42, 2.45), 0.32), (-0.24, -0.21))
        m.plate("trim", arched((x - 0.1, x + 0.74), (2.35, 2.45), 0.42), (0, 0.06), [arched((x, x + 0.64), (2.2, 2.45), 0.32)], 0.015)
    for x in (0.18, 1.14, 2.06, 3.02):
        m.box("trim", (x - 0.09, x + 0.09), (0.7, 2.4), (0, 0.12), 0.03)
    m.box("trim", (0, 3.2), (0.5, 0.7), (0, 0.16), 0.03)
    for i in range(8):
        m.box("trim", (i * 0.4 + 0.08, i * 0.4 + 0.32), (3.12, 3.36), (0, 0.06), 0.03)
    m.close()
    m.part("trim", (0, 3.2), (3.44, 3.62), (0, 0.22), 0.04)
    return m


def ribbon():
    # offices of the sixties: a strip of windows between strips of wall.
    m = Module("ribbon", 3.0, 3.6, room="office")
    m.opening(rect((0, 3.0), (1.0, 2.95)), 0.2)
    m.frame("metal", (0, 3.0), (1.0, 2.95), -0.12, 0.05, (2, 1), 0.06)
    m.box("trim", (0, 3.0), (0.92, 1.0), (0, 0.05), 0.01)
    m.close()
    return m


def loft():
    # a warehouse: brick piers, and between them a wide window of many small panes under a flat arch.
    m = Module("loft", 4.2, 3.9, room="office")
    top = arched((0.62, 3.58), (0.92, 2.95), 0.34)
    m.opening(top, 0.36, arch=(0.34, 0))
    for a, b in ((0.62, 1.62), (1.66, 2.54), (2.58, 3.58)):
        m.frame("metal", (a, b), (0.92, 2.98), -0.24, 0.05, (3, 4), 0.03)
    m.plate("glass", arched((0.62, 3.58), (2.9, 2.95), 0.34), (-0.3, -0.27))
    m.box("trim", (0.5, 3.7), (0.78, 0.92), (0, 0.1), 0.015)
    for i in range(9):
        # the bricks of the arch stand on end.
        x = 0.62 + 2.96 * (i + 0.5) / 9
        s = (x - 2.1) / 1.48
        z = 2.95 + 0.34 * (1 - s * s) ** 0.5
        m.box("wall", (x - 0.13, x + 0.13), (z + 0.02, z + 0.3), (0, 0.035), 0.01)
    m.close()
    for x in (0.0, 4.2):
        m.box("wall", (x - 0.42, x + 0.42), (0, 3.9), (0, 0.13), 0.02)
    m.parts.append(("wall", (-0.42, 0.42), (0, 3.9), (0, 0.13)))
    return m


def row():
    # the floors over a shop on a main street: two tall sash windows under brick arches.
    m = Module("row", 2.8, 3.2, room="home", spot=(1.72, 0.72))
    for x in ((0.32, 1.16), (1.64, 2.48)):
        m.opening(arched(x, (0.72, 2.42), 0.2), 0.2, arch=(0.2, 0))
        sash(m, x, (0.72, 2.46), -0.1)
        m.plate("glass", arched(x, (2.4, 2.42), 0.2), (-0.16, -0.13))
        m.plate("trim", arched((x[0] - 0.12, x[1] + 0.12), (2.36, 2.44), 0.32), (0, 0.05), [arched(x, (2.2, 2.42), 0.2)], 0.012)
        m.box("trim", (x[0] - 0.09, x[1] + 0.09), (0.6, 0.72), (0, 0.09), 0.012)
    m.box("wall", (0, 2.8), (0.28, 0.4), (0, 0.04), 0.01)
    m.close()
    return m


def window():
    # one sash window in a plain wall, with a sill and a lintel of stone.
    m = Module("single", 2.7, 3.0, room="home", spot=(0.93, 0.9))
    x = (0.9, 1.8)
    m.opening(rect(x, (0.9, 2.45)), 0.18)
    sash(m, x, (0.9, 2.45), -0.08)
    m.box("trim", (0.8, 1.9), (0.79, 0.9), (0, 0.08), 0.012)
    m.box("trim", (0.8, 1.9), (2.45, 2.66), (0, 0.02), 0.008)
    m.close()
    return m


def tenement(name="tenement"):
    # two windows of an old house of flats, under lintels of painted stone.
    m = Module(name, 3.8, 3.1, room="home", spot=(0.5, 0.75))
    for a, b in ((0.42, 1.32), (2.48, 3.38)):
        m.opening(rect((a, b), (0.74, 2.44)), 0.2)
        sash(m, (a, b), (0.74, 2.44), -0.1, finish="accent")
        m.box("trim", (a - 0.14, b + 0.14), (2.44, 2.7), (0, 0.06), 0.012)
        m.box("trim", (a - 0.2, b + 0.2), (2.7, 2.8), (0, 0.15), 0.025)
        m.box("trim", (a - 0.14, b + 0.14), (0.6, 0.74), (0, 0.12), 0.015)
    m.box("wall", (0, 3.8), (0.1, 0.2), (0, 0.03), 0.01)
    m.close()
    return m


def escape():
    # the same windows behind a fire escape: a landing on every floor, and a stair down to the next one.
    m = tenement("escape")
    m.part("metal", (0.2, 3.6), (0.0, 0.07), (0, 1.0), 0.01)
    m.plate("metal", [(0.95, 0.07), (1.2, 0.07), (2.95, 3.1), (2.7, 3.1)], (0.45, 0.9))
    m.parts.append(("metal", (0.95, 2.95), (0.0, 0.16), (0.45, 0.9), -3.0))
    railing(m, (0.22, 3.58), (0.07, 0.98), 0.96, 0.15)
    return m


def flats():
    # a slab of the sixties: brick, a wide window, and a concrete balcony with a painted railing.
    m = Module("flats", 3.7, 2.75, room="home", spot=(2.62, 0.12))
    m.opening(rect((0.4, 2.3), (0.06, 2.3)), 0.16)
    m.frame("trim", (0.4, 2.3), (0.06, 2.3), -0.08, 0.05, (2, 1), 0.06)
    m.opening(rect((2.6, 3.4), (0.95, 2.3)), 0.14)
    m.frame("trim", (2.6, 3.4), (0.95, 2.3), -0.08, 0.05)
    m.close()
    m.part("trim", (0.14, 3.56), (-0.18, 0.0), (0, 1.35), 0.02)
    railing(m, (0.18, 3.52), (0.0, 1.05), 1.3, 0.11)
    return m


def wide():
    # the plain side of the same slab.
    m = Module("wide", 3.4, 2.75, room="home", spot=(0.95, 0.12))
    m.opening(rect((0.75, 2.65), (0.95, 2.35)), 0.14)
    m.frame("trim", (0.75, 2.65), (0.95, 2.35), -0.07, 0.05, (3, 1), 0.05)
    m.box("trim", (0.68, 2.72), (0.86, 0.95), (0, 0.06), 0.01)
    m.close()
    return m


def gable():
    # the upper floor of a victorian house: a bay window over the one below, and a tall window over the door.
    m = Module("gable", 5.2, 3.1, room="home")
    m.opening(rect((0.95, 2.35), (0.7, 2.5)), 0.2)
    for a, b in ((0.62, 1.12), (1.22, 2.18), (2.28, 2.78)):
        sash(m, (a, b), (0.7, 2.5), 0.72)
    m.box("wall", (0.45, 2.95), (0.0, 0.58), (0, 0.74), 0.03)
    m.box("trim", (0.4, 3.0), (0.58, 0.7), (0, 0.8), 0.02)
    m.box("trim", (0.4, 3.0), (2.5, 2.72), (0, 0.8), 0.03)
    m.box("wall", (0.45, 2.95), (2.72, 3.1), (0, 0.74), 0.02)
    for x in (0.48, 1.17, 2.23, 2.84):
        m.box("trim", (x - 0.06, x + 0.06), (0.7, 2.5), (0.6, 0.76), 0.01)
    m.parts.append(("wall", (0.45, 2.95), (0.0, 3.1), (0, 0.74)))
    m.opening(arched((3.6, 4.5), (0.72, 2.2), 0.3), 0.2, arch=(0.3, 0))
    sash(m, (3.6, 4.5), (0.72, 2.22), -0.1)
    m.plate("glass", arched((3.6, 4.5), (2.15, 2.2), 0.3), (-0.16, -0.13))
    m.plate("trim", arched((3.48, 4.62), (2.15, 2.2), 0.42), (0, 0.05), [arched((3.6, 4.5), (2.0, 2.2), 0.3)], 0.012)
    m.box("trim", (3.5, 4.6), (0.6, 0.72), (0, 0.1), 0.012)
    m.close()
    return m


def porch():
    # the ground floor of that house: the foot of the bay window, a door, and a porch with a roof.
    m = Module("porch", 5.2, 3.5, room="home")
    m.opening(rect((0.95, 2.35), (1.15, 2.85)), 0.2)
    for a, b in ((0.62, 1.12), (1.22, 2.18), (2.28, 2.78)):
        sash(m, (a, b), (1.15, 2.85), 0.72)
    m.box("wall", (0.45, 2.95), (0.0, 1.03), (0, 0.74), 0.03)
    m.box("trim", (0.4, 3.0), (1.03, 1.15), (0, 0.8), 0.02)
    m.box("trim", (0.4, 3.0), (2.85, 3.05), (0, 0.8), 0.03)
    m.box("wall", (0.45, 2.95), (3.05, 3.5), (0, 0.74), 0.02)
    for x in (0.48, 1.17, 2.23, 2.84):
        m.box("trim", (x - 0.06, x + 0.06), (1.15, 2.85), (0.6, 0.76), 0.01)
    m.parts.append(("wall", (0.45, 2.95), (0.0, 3.5), (0, 0.74)))
    m.opening(rect((3.62, 4.62), (0.6, 2.95)), 0.2, "trim")
    m.box("accent", (3.66, 4.58), (0.6, 2.62), (-0.14, -0.08), 0.02)
    m.frame("accent", (3.8, 4.44), (1.55, 2.45), -0.04, 0.06)
    m.frame("trim", (3.66, 4.58), (2.66, 2.95), -0.06, 0.04)
    m.close()
    for i in range(3):
        m.part("trim", (3.4, 4.85), (0.0, 0.6 - i * 0.2), (0, 1.0 + i * 0.3), 0.01)
    m.part("trim", (3.2, 5.1), (2.98, 3.2), (0, 1.35), 0.03)
    for x in (3.32, 4.98):
        m.part("trim", (x - 0.07, x + 0.07), (0.0, 2.98), (1.15, 1.29), 0.02)
    return m


def coping():
    m = Module("coping", 3.4, 1.0)
    m.box("metal", (0, 3.4), (0.88, 1.0), (0, 0.05), 0.015)
    m.close()
    return m


def cornice():
    # corbelled brick below a cornice of pressed metal.
    m = Module("cornice", 2.4, 1.2)
    for i in range(8):
        m.box("wall", (i * 0.3 + 0.05, i * 0.3 + 0.2), (0.0, 0.34), (0, 0.09), 0.01)
    m.box("wall", (0, 2.4), (0.34, 0.48), (0, 0.13), 0.01)
    for i in range(4):
        m.box("accent", (i * 0.6 + 0.2, i * 0.6 + 0.4), (0.5, 0.84), (0, 0.3), 0.03)
    m.box("accent", (0, 2.4), (0.48, 0.86), (0, 0.1), 0.01)
    m.part("accent", (0, 2.4), (0.86, 1.0), (0, 0.46), 0.03)
    m.part("accent", (0, 2.4), (1.0, 1.14), (0, 0.56), 0.05)
    m.close()
    return m


def eaves():
    # the edge of a roof: a white board with a gutter before it.
    m = Module("eaves", 2.6, 0.5)
    m.close()
    m.part("trim", (0, 2.6), (0.18, 0.42), (0, 0.4), 0.02)
    return m


def louvres():
    # the plant floors on the top of a tower, behind louvres of metal.
    m = Module("louvres", 3.0, 3.2)
    m.slats("trim", (0.04, 2.96), (0.1, 2.9), (-0.08, 0.02), 0.2)
    m.holes.append(rect((0.04, 2.96), (0.1, 2.9)))
    m.plate("metal", rect((0.04, 2.96), (0.1, 2.9)), (-0.2, -0.15))
    m.close("trim")
    return m


def store():
    # a shop at the foot of a new tower: glass between dark piers, and a flat board.
    return shopfront("store", 6.4, 5.0, door=(2.6, 4.2), riser=0.1, post=0.34, board=(3.7, 4.4))


def cafe():
    return shopfront("cafe", 6.4, 5.0, door=(0.5, 1.7), riser=0.45, post=0.34, board=(3.75, 4.3))


def kiosk():
    return shopfront("kiosk", 3.2, 5.0, door=(1.9, 2.9), riser=0.1, post=0.22, board=(3.7, 4.3))


def lobby():
    # the way into a tower: a wall of glass two people high, and a steel canopy.
    m = Module("lobby", 3.2, 5.0, room="lobby")
    m.opening(rect((0.1, 3.1), (0.02, 4.2)), 0.6, "trim")
    m.frame("metal", (0.1, 3.1), (0.02, 4.2), -0.5, 0.06, (3, 1), 0.07)
    m.box("metal", (0.1, 3.1), (2.5, 2.62), (-0.52, -0.44), 0.01)
    for x in (1.35, 1.75):
        m.box("trim", (x, x + 0.03), (0.9, 1.6), (-0.44, -0.38), 0)
    m.close()
    m.part("metal", (0.0, 3.2), (3.3, 3.5), (0, 1.9), 0.02)
    return m


def foot():
    # dark stone at the foot of a tower, with a high window.
    m = Module("foot", 3.2, 5.0, room="lobby")
    m.opening(rect((0.45, 2.75), (0.5, 4.1)), 0.35)
    m.frame("metal", (0.45, 2.75), (0.5, 4.1), -0.26, 0.05, (2, 2), 0.05)
    for z in (1.0, 2.0, 3.0, 4.0):
        m.box("wall", (0, 3.2), (z - 0.006, z + 0.006), (-0.02, -0.01), 0)
    m.close()
    return m


def dock():
    # a door for trucks, and a steel door beside it.
    m = Module("dock", 4.4, 4.4)
    m.opening(rect((0.3, 3.2), (0.0, 3.3)), 0.3)
    for i in range(11):
        m.box("trim", (0.3, 3.2), (i * 0.3 + 0.01, i * 0.3 + 0.29), (-0.26, -0.2), 0.02)
    m.opening(rect((3.45, 4.2), (0.05, 2.2)), 0.12)
    m.box("accent", (3.45, 4.2), (0.05, 2.2), (-0.12, -0.07), 0.01)
    m.box("metal", (0.2, 3.3), (3.3, 3.42), (0, 0.06), 0.01)
    m.box("metal", (0.14, 0.26), (0.0, 1.1), (0, 0.14), 0.02)
    m.close()
    return m


def parlour():
    # a shop of a main street: a painted wooden front with a cornice, and a door in the middle.
    m = shopfront("parlour", 5.6, 3.9, door=(2.25, 3.35), riser=0.55, post=0.26, frame="trim", board=(2.95, 3.55))
    m.part("trim", (0.0, 5.6), (3.55, 3.7), (0, 0.42), 0.03)
    m.box("trim", (0.0, 5.6), (3.7, 3.78), (0, 0.5), 0.02)
    return m


def corner():
    m = shopfront("corner", 5.6, 3.9, door=(4.1, 5.2), riser=0.35, post=0.18, board=(2.95, 3.65))
    m.part("trim", (0.0, 5.6), (3.65, 3.78), (0, 0.36), 0.03)
    return m


def stall():
    # the grocers put their crates out on the street.
    return shopfront("stall", 5.6, 3.9, open_=True, post=0.2, board=(2.95, 3.65))


def booth():
    return shopfront("booth", 2.8, 3.9, door=(1.6, 2.6), riser=0.5, post=0.16, frame="trim", board=(2.95, 3.5))


def stairs():
    # the door to the flats over the shops.
    m = Module("stairs", 2.8, 3.9, room="lobby")
    m.opening(rect((0.85, 1.95), (0.05, 2.75)), 0.35)
    m.frame("accent", (0.85, 1.95), (0.05, 2.2), -0.26, 0.14)
    m.frame("trim", (0.85, 1.95), (2.2, 2.75), -0.24, 0.05)
    surround(m, (0.85, 1.95), (0.0, 2.75), 0.12)
    m.box("trim", (0, 2.8), (3.62, 3.76), (0, 0.1), 0.02)
    m.close()
    return m


def basement():
    # the ground floor of a block of flats: windows over a course of stone.
    m = Module("basement", 3.2, 3.6, room="home")
    m.opening(rect((0.7, 2.5), (1.2, 2.75)), 0.18)
    sash(m, (0.7, 1.55), (1.2, 2.75), -0.08)
    sash(m, (1.65, 2.5), (1.2, 2.75), -0.08)
    m.box("trim", (1.55, 1.65), (1.2, 2.75), (-0.14, -0.04), 0.01)
    m.box("trim", (0.6, 2.6), (1.08, 1.2), (0, 0.08), 0.012)
    m.box("trim", (0, 3.2), (0.0, 0.6), (0, 0.06), 0.015)
    m.close()
    return m


def gate():
    # the front door of a block of flats, under a small roof of concrete.
    m = Module("gate", 3.2, 3.6, room="lobby")
    m.opening(rect((0.6, 2.6), (0.08, 2.7)), 0.5, "trim")
    m.frame("metal", (0.6, 2.6), (0.08, 2.7), -0.42, 0.07, (2, 1), 0.08)
    m.close()
    m.part("trim", (0.3, 2.9), (2.85, 3.05), (0, 1.5), 0.02)
    return m


modules = [
    pane, inset, terrace, band, grid, curtain, piers, punched, plinth, attic, ribbon, loft, row, window, tenement, escape, flats, wide, gable, porch, coping, cornice, eaves,
    louvres, store, cafe, kiosk, lobby, foot, dock, parlour, corner, stall, booth, stairs, basement, gate,
]
