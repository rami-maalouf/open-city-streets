"""beirut: rooms open to the street, roller shutters, triple arches and cut sandstone."""

from .kit import Module, arched, rect
from .pieces import louvres, railing, roller, shopfront, surround


def loggia(name="loggia", down=0.34, curtain=False):
    # rue hamra: a room open to the street, a scored back wall, a shutter box and four narrow doors.
    m = Module(name, 3.6, 3.15, room="home", spot=(0.3, 0.24))
    m.opening(rect((0.14, 3.46), (0.98, 2.82)), 1.5)
    m.box("wall", (0.14, 3.46), (0.9, 2.82), (-1.55, -1.5))
    m.box("trim", (0.94, 2.96), (0.9, 2.44), (-1.5, -1.45), 0.02)
    m.frame("trim", (1.04, 2.86), (0.9, 2.34), -1.43, 0.06, (4, 1), 0.07)
    roller(m, (1.0, 2.9), (0.9, 2.36), -1.38, down)
    m.box("wall", (0, 3.6), (2.86, 3.12), (0, 0.06), 0.02)
    m.box("wall", (0.1, 3.5), (0.1, 0.92), (0, 0.05), 0.02)
    m.box("trim", (0.06, 3.54), (0.92, 0.99), (-0.06, 0.09), 0.015)
    if curtain:
        # canvas on a wire keeps the sun off the balcony.
        folds = 26
        for i in range(folds):
            a, b = (0.2 + (2.35 if curtain == "half" else 3.2) * k / folds for k in (i, i + 1))
            y = (-0.1, -0.02) if i % 2 else (-0.02, -0.1)
            m.face("accent", [(a, y[0], 1.0), (b, y[1], 1.0), (b, y[1], 2.74), (a, y[0], 2.74)])
        m.box("metal", (0.14, 3.46), (2.74, 2.77), (-0.1, -0.06), 0)
    m.close()
    return m


def drawn():
    return loggia("drawn", 0.3, True)


def balcony():
    # a slab with a railing in front of a double door, louvred shutters folded back beside it.
    m = Module("balcony", 3.3, 3.1, room="home", spot=(0.08, 2.44))
    m.opening(rect((1.02, 2.28), (0.06, 2.42)), 0.22)
    surround(m, (1.02, 2.28), (0.0, 2.42), 0.1)
    m.frame("trim", (1.02, 2.28), (0.06, 2.42), -0.16, 0.07, (2, 3), 0.045)
    for x in ((0.36, 0.9), (2.4, 2.94)):
        louvres(m, x, (0.08, 2.4))
    m.close()
    m.part("wall", (0.12, 3.18), (-0.15, 0.0), (0, 1.15), 0.015)
    railing(m, (0.15, 3.15), (0, 1.02), 1.12)
    return m


def window():
    # a plain window with its shutter half down and a sill.
    m = Module("window", 3.3, 3.1, room="home", spot=(1.22, 0.16))
    m.opening(rect((0.95, 2.35), (0.95, 2.4)), 0.2)
    m.frame("trim", (0.95, 2.35), (0.95, 2.4), -0.13, 0.05, (2, 1), 0.06)
    roller(m, (0.95, 2.35), (0.95, 2.4), -0.05, 0.3)
    m.box("trim", (0.85, 2.45), (0.86, 0.95), (0, 0.09), 0.015)
    m.close()
    return m


def fins():
    # offices of the sixties: concrete blades in front of aluminium windows over a ledge.
    m = Module("fins", 3.2, 3.3, room="office", spot=(1.95, 0.1))
    m.opening(rect((0.0, 3.2), (0.78, 2.95)), 0.55)
    m.frame("trim", (0.0, 3.2), (0.78, 2.95), -0.5, 0.05, (3, 1), 0.05)
    m.box("trim", (0.0, 3.2), (2.36, 2.41), (-0.54, -0.49), 0.005)
    m.box("wall", (0.0, 3.2), (0.0, 0.7), (0, 0.03), 0.01)
    m.close()
    for x in (0.0, 1.6, 3.2):
        m.box("wall", (x - 0.07, x + 0.07), (0.0, 3.3), (-0.55, 0.32), 0.015)
    m.parts.append(("wall", (1.53, 1.67), (0.0, 3.3), (0, 0.32)))
    m.parts.append(("wall", (-0.07, 0.07), (0.0, 3.3), (0, 0.32)))
    return m


def arches():
    # the hall window of a house in gemmayze: three pointed arches on thin columns.
    m = Module("arches", 4.8, 4.3, room="home")
    for i in range(3):
        a = 0.93 + i
        x = (a, a + 0.94)
        m.opening(arched(x, (0.08, 2.5), 0.86, 0.55), 0.3, arch=(0.86, 0.55))
        m.plate("trim", arched((a - 0.1, a + 1.04), (2.4, 2.5), 0.98, 0.55), (0, 0.05), [arched(x, (2.3, 2.5), 0.86, 0.55)], 0.015)
        m.frame("trim", x, (0.08, 2.44), -0.24, 0.06, (2, 3), 0.05)
        m.box("trim", x, (2.4, 2.5), (-0.28, -0.2))
        for k in range(1, 4):
            m.box("trim", (a + 0.235 * k - 0.012, a + 0.235 * k + 0.012), (2.5, 3.3), (-0.28, -0.24), 0)
        m.plate("glass", arched(x, (2.45, 2.5), 0.86, 0.55), (-0.32, -0.29))
    for a in (0.9, 1.9, 2.9, 3.9):
        m.box("trim", (a - 0.06, a + 0.06), (0.08, 2.32), (0, 0.06), 0.02)
        m.box("trim", (a - 0.11, a + 0.11), (2.3, 2.46), (0, 0.09), 0.02)
        m.box("trim", (a - 0.1, a + 0.1), (0.08, 0.2), (0, 0.08), 0.015)
    m.close()
    m.part("trim", (0.5, 4.3), (-0.16, 0.0), (0, 1.2), 0.02)
    m.box("trim", (0.45, 4.35), (-0.05, 0.0), (0, 1.26), 0.015)
    for x in (0.8, 1.9, 2.9, 4.0):
        m.box("trim", (x - 0.09, x + 0.09), (-0.5, -0.16), (0, 0.32), 0.03)
        m.box("trim", (x - 0.09, x + 0.09), (-0.32, -0.16), (0.3, 0.8), 0.03)
    railing(m, (0.55, 4.25), (0, 0.98), 1.17, 0.15)
    return m


def tall():
    # the rooms beside the hall: a tall window between louvred shutters.
    m = Module("tall", 2.6, 4.3, room="home")
    m.opening(rect((0.8, 1.8), (0.75, 3.15)), 0.26)
    surround(m, (0.8, 1.8), (0.75, 3.15), 0.13)
    m.frame("trim", (0.8, 1.8), (0.75, 3.15), -0.18, 0.06, (2, 4), 0.04)
    m.box("trim", (0.6, 2.0), (0.62, 0.75), (0, 0.14), 0.02)
    m.box("trim", (0.62, 1.98), (3.3, 3.42), (0, 0.16), 0.03)
    for x in ((0.16, 0.65), (1.95, 2.44)):
        louvres(m, x, (0.77, 3.13))
    m.close()
    return m


def glazed():
    # the new towers: glass from floor to ceiling behind a glass balustrade.
    m = Module("glazed", 3.6, 3.4, room="home")
    m.opening(rect((0.0, 3.6), (0.0, 3.06)), 1.6)
    m.frame("metal", (0.0, 3.6), (0.0, 3.06), -1.5, 0.05, (3, 1), 0.05)
    m.box("trim", (0, 3.6), (3.06, 3.4), (0, 0.05), 0.02)
    m.close("trim")
    m.part("trim", (0, 3.6), (-0.3, 0.02), (0, 0.5), 0.02)
    # a pitch of nought is a sheet of glass.
    railing(m, (0, 3.6), (0.02, 1.1), 0.46, 0)
    return m


def service():
    # the side that nobody looks at: a kitchen window, pipes and a small bathroom light.
    m = Module("service", 3.4, 3.1, room="home")
    m.opening(rect((0.6, 1.5), (1.15, 2.3)), 0.16)
    m.frame("trim", (0.6, 1.5), (1.15, 2.3), -0.1, 0.05, (2, 1), 0.05)
    m.opening(rect((2.35, 2.85), (1.7, 2.3)), 0.16)
    m.frame("trim", (2.35, 2.85), (1.7, 2.3), -0.1, 0.05)
    m.box("wall", (0.54, 1.56), (1.09, 1.15), (0, 0.05), 0.01)
    m.close()
    for x, r in ((1.95, 0.055), (2.1, 0.035)):
        m.tube("trim", (x, r + 0.02, 0), (x, r + 0.02, 3.1), r, 8)
    return m


def blocks():
    # pierced concrete blocks give a stair its light and its air.
    m = Module("blocks", 2.8, 3.1)
    holes = []
    for i in range(7):
        for j in range(9):
            x, z = 0.42 + i * 0.28, 0.2 + j * 0.3
            holes.append(rect((x + 0.035, x + 0.245), (z + 0.035, z + 0.265)))
    m.holes.append(rect((0.42, 2.38), (0.2, 2.9)))
    m.plate("wall", rect((0.38, 2.42), (0.16, 2.94)), (-0.12, 0.03), holes, 0.01)
    m.plate("metal", rect((0.42, 2.38), (0.2, 2.9)), (-0.6, -0.5))
    m.close()
    return m


def parapet():
    m = Module("parapet", 3.4, 1.1)
    m.box("wall", (0, 3.4), (0.0, 0.16), (0, 0.08), 0.02)
    m.box("trim", (0, 3.4), (1.0, 1.1), (0, 0.07), 0.02)
    m.close()
    return m


def moulding():
    # the stone cornice of an old house, on small blocks.
    m = Module("moulding", 2.4, 1.1)
    m.box("trim", (0, 2.4), (0.0, 0.1), (0, 0.08), 0.02)
    for i in range(6):
        m.box("trim", (0.1 + i * 0.4, 0.3 + i * 0.4), (0.34, 0.56), (0, 0.26), 0.03)
    m.part("trim", (0, 2.4), (0.56, 0.68), (0, 0.3), 0.02)
    m.part("trim", (0, 2.4), (0.68, 0.8), (0, 0.4), 0.05)
    m.box("wall", (0, 2.4), (0.8, 1.1), (0, 0.12), 0.02)
    m.close()
    return m


def shop():
    return shopfront("souk-shop", 6.8, 4.0, door=(2.75, 4.05), riser=0.42, post=0.36)


def closed():
    return shopfront("souk-closed", 6.8, 4.0, shutters=((0.4, 3.3), (3.5, 6.4)), post=0.4)


def market():
    return shopfront("souk-market", 6.8, 4.0, open_=True, post=0.3)


def boutique():
    return shopfront("souk-boutique", 6.8, 4.0, door=(4.9, 6.1), riser=0.08, post=0.12, frame="metal", board=(3.1, 3.95))


def small():
    return shopfront("souk-small", 3.4, 4.0, door=(2.0, 3.0), riser=0.42, post=0.2)


def entrance():
    # the way up to the flats: marble round an iron and glass door, and a lamp.
    m = Module("entrance", 3.4, 4.0, room="lobby")
    m.opening(rect((0.75, 2.65), (0.12, 2.75)), 0.7, "trim")
    m.plate("trim", rect((0.3, 3.1), (0.0, 3.2)), (0, 0.05), [rect((0.75, 2.65), (0.0, 2.75))], 0.015)
    m.box("trim", (0.75, 2.65), (0.0, 0.12), (-0.7, 0.02))
    m.frame("metal", (0.75, 2.65), (0.12, 2.75), -0.62, 0.07, (2, 1), 0.09)
    for i in range(1, 12):
        x = 0.75 + 1.9 * i / 12
        m.box("metal", (x - 0.01, x + 0.01), (0.3, 2.6), (-0.62, -0.6), 0)
    for z in (0.9, 1.8):
        m.box("metal", (0.8, 2.6), (z, z + 0.05), (-0.62, -0.595), 0)
    m.box("metal", (2.8, 2.98), (1.35, 1.75), (0.05, 0.075), 0.01)
    m.box("wall", (0, 3.4), (3.72, 4.0), (0, 0.06), 0.02)
    m.close()
    m.part("trim", (0.4, 3.0), (3.0, 3.14), (0, 1.1), 0.02)
    return m


def grille():
    # a ground floor flat: a window behind iron bars over a stone base.
    m = Module("grille", 3.4, 4.0, room="home")
    m.opening(rect((0.95, 2.45), (1.35, 2.85)), 0.22)
    m.frame("trim", (0.95, 2.45), (1.35, 2.85), -0.16, 0.06, (2, 1), 0.06)
    for i in range(1, 11):
        x = 0.95 + 1.5 * i / 11
        m.box("metal", (x - 0.008, x + 0.008), (1.3, 2.9), (0.02, 0.036), 0)
    for z in (1.45, 2.1, 2.75):
        m.box("metal", (0.92, 2.48), (z, z + 0.03), (0.015, 0.03), 0)
    m.box("trim", (0.85, 2.55), (1.25, 1.35), (0, 0.1), 0.015)
    m.box("trim", (0, 3.4), (0.0, 0.8), (0, 0.05), 0.015)
    m.box("wall", (0, 3.4), (3.72, 4.0), (0, 0.06), 0.02)
    m.close()
    return m


def garage():
    m = Module("garage", 3.4, 4.0)
    m.opening(rect((0.3, 3.1), (0.0, 2.7)), 1.2)
    for i in range(28):
        x = 0.35 + i * 0.1
        m.box("metal", (x - 0.012, x + 0.012), (0.05, 2.65), (-0.4, -0.37), 0)
    for z in (0.08, 1.3, 2.55):
        m.box("metal", (0.3, 3.1), (z, z + 0.06), (-0.41, -0.36), 0)
    m.box("wall", (0.3, 3.1), (0, 2.7), (-1.25, -1.2), 0)
    m.box("trim", (0.2, 3.2), (2.7, 2.95), (0, 0.04), 0.01)
    m.box("wall", (0, 3.4), (3.72, 4.0), (0, 0.06), 0.02)
    m.close()
    return m


def frame():
    # a tower without its walls: slabs, columns and the dark behind them.
    m = Module("frame", 4.2, 3.2)
    m.opening(rect((0.22, 3.98), (0.0, 2.84)), 6.0)
    m.box("wall", (0.0, 4.2), (0.0, 3.2), (-6.1, -6.0), 0)
    for x in (0.0, 4.2):
        m.box("wall", (x - 0.22, x + 0.22), (0.0, 2.84), (-0.5, 0.0), 0.02)
    m.close()
    return m


modules = [
    loggia, drawn, balcony, window, fins, arches, tall, glazed, service, blocks, frame, parapet, moulding,
    shop, closed, market, boutique, small, entrance, garage, grille,
]
