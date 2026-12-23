"""san francisco: bay windows of painted wood, balconies of chinatown, stucco over garages, white towers."""

from .kit import Module, arched, rect
from .pieces import railing, sash, surround


def oriel():
    # a bay window of wood that climbs from floor to floor, and one tall window beside it.
    m = Module("oriel", 4.4, 3.2, room="home")
    m.opening(rect((0.85, 2.75), (0.8, 2.5)), 0.2)
    m.box("wall", (0.45, 3.15), (0.0, 0.7), (0, 0.8), 0.03)
    for a, b in ((0.6, 1.1), (1.22, 2.38), (2.5, 3.0)):
        sash(m, (a, b), (0.8, 2.5), 0.76)
        m.box("trim", (a + 0.05, b - 0.05), (0.14, 0.58), (0.79, 0.82), 0.012)
        m.box("wall", (a + 0.12, b - 0.12), (0.2, 0.52), (0.8, 0.84), 0.02)
    m.box("trim", (0.4, 3.2), (0.7, 0.8), (0, 0.88), 0.02)
    m.box("trim", (0.42, 3.18), (2.5, 2.74), (0, 0.84), 0.02)
    for i in range(14):
        m.box("trim", (0.46 + i * 0.195, 0.55 + i * 0.195), (2.76, 2.88), (0, 0.9), 0.01)
    m.box("trim", (0.36, 3.24), (2.88, 3.04), (0, 0.98), 0.04)
    m.box("wall", (0.45, 3.15), (3.04, 3.2), (0, 0.8), 0.02)
    for x in (0.52, 1.16, 2.44, 3.08):
        m.tube("trim", (x, 0.8, 0.8), (x, 0.8, 2.5), 0.05, 10)
    m.parts += [("wall", (0.45, 3.15), (0.0, 3.2), (0, 0.8)), ("trim", (0.36, 3.24), (2.88, 3.04), (0, 0.98))]
    m.opening(rect((3.52, 4.16), (0.72, 2.5)), 0.16)
    sash(m, (3.52, 4.16), (0.72, 2.5), -0.08)
    surround(m, (3.52, 4.16), (0.72, 2.5), 0.1, 0.05)
    m.box("trim", (3.36, 4.32), (2.6, 2.74), (0, 0.2), 0.03)
    m.close()
    return m


def hood():
    # flats over a street of shops: tall windows, each under a small roof of carved wood.
    m = Module("hood", 3.4, 3.2, room="home", spot=(0.5, 0.78))
    for a, b in ((0.42, 1.28), (2.12, 2.98)):
        m.opening(rect((a, b), (0.76, 2.46)), 0.18)
        sash(m, (a, b), (0.76, 2.46), -0.08)
        surround(m, (a, b), (0.76, 2.46), 0.12, 0.05)
        for x in (a - 0.12, b):
            m.box("trim", (x, x + 0.12), (2.46, 2.74), (0, 0.16), 0.03)
        m.box("trim", (a - 0.22, b + 0.22), (2.74, 2.86), (0, 0.26), 0.03)
        m.box("trim", (a - 0.18, b + 0.18), (0.62, 0.76), (0, 0.14), 0.02)
    m.box("trim", (0, 3.4), (0.06, 0.2), (0, 0.06), 0.02)
    m.close()
    return m


def entry():
    # the ground floor on a hill: a door for the car, and steps in a porch that go up to the flats.
    m = Module("entry", 4.4, 3.5, room="home")
    m.opening(rect((0.35, 2.85), (0.0, 2.3)), 0.25, "trim")
    for i in range(4):
        for j in range(4):
            x, z = 0.38 + i * 0.615, 0.03 + j * 0.565
            m.box("trim", (x, x + 0.6), (z, z + 0.55), (-0.22, -0.18), 0.01)
            m.box("trim", (x + 0.08, x + 0.52), (z + 0.09, z + 0.46), (-0.18, -0.15), 0.02)
    m.opening(arched((3.2, 4.15), (0.0, 2.5), 0.3), 1.3, "trim")
    for i in range(5):
        m.box("trim", (3.2, 4.15), (0.0, 0.18 * (i + 1)), (-0.3 - i * 0.2, -0.1 - i * 0.2), 0.01)
    m.box("accent", (3.3, 4.05), (0.9, 2.78), (-1.29, -1.24), 0.03)
    m.frame("accent", (3.42, 3.93), (1.7, 2.6), -1.2, 0.05)
    surround(m, (0.35, 2.85), (0.0, 2.3), 0.12, 0.05)
    m.close()
    m.part("trim", (0.0, 4.4), (3.22, 3.4), (0, 0.5), 0.04)
    return m


def marina():
    # stucco, and a wide window of three parts behind a small railing of iron.
    m = Module("marina", 5.0, 3.1, room="home")
    m.opening(arched((1.55, 3.45), (0.62, 2.2), 0.42), 0.22, arch=(0.42, 0))
    m.frame("trim", (1.55, 3.45), (0.62, 2.2), -0.1, 0.06, (3, 1), 0.05)
    m.plate("glass", arched((1.55, 3.45), (2.16, 2.2), 0.42), (-0.17, -0.14))
    m.box("trim", (1.55, 3.45), (2.17, 2.24), (-0.14, -0.08), 0.01)
    for a, b in ((0.7, 1.2), (3.8, 4.3)):
        m.opening(rect((a, b), (0.62, 2.2)), 0.22)
        m.frame("trim", (a, b), (0.62, 2.2), -0.1, 0.05, (1, 3), 0.03)
    m.plate("trim", arched((1.42, 3.58), (0.5, 2.2), 0.55), (0, 0.06), [arched((1.55, 3.45), (0.3, 2.2), 0.42)], 0.02)
    m.part("trim", (0.55, 4.45), (0.36, 0.5), (0, 0.42), 0.04)
    railing(m, (0.6, 4.4), (0.5, 1.15), 0.38, 0.13)
    m.close()
    return m


def gallery():
    # chinatown: a deep balcony between painted columns, with a railing of coloured iron.
    m = Module("gallery", 3.8, 3.4, room="home")
    m.opening(rect((0.12, 3.68), (0.1, 2.85)), 1.2, "trim")
    for a, b in ((0.2, 1.25), (1.35, 2.45), (2.55, 3.6)):
        m.frame("accent", (a, b), (0.1, 2.2), -1.1, 0.07, (2, 3), 0.04)
    m.frame("accent", (0.2, 3.6), (2.26, 2.8), -1.1, 0.06, (8, 1), 0.035)
    m.close()
    m.part("trim", (0, 3.8), (-0.18, 0.06), (0, 0.95), 0.03)
    m.part("accent", (0, 3.8), (2.72, 2.98), (0.72, 0.9), 0.02)
    for x in (0.0, 3.8):
        m.box("accent", (x - 0.09, x + 0.09), (0.06, 2.72), (0.72, 0.9), 0.02)
    m.parts.append(("accent", (-0.09, 0.09), (0.06, 2.72), (0.72, 0.9)))
    for i in range(9):
        x = 0.3 + i * 0.4
        m.box("accent", (x - 0.012, x + 0.012), (2.42, 2.72), (0.79, 0.82), 0)
    m.box("accent", (0.09, 3.71), (2.4, 2.44), (0.78, 0.83), 0)
    railing(m, (0.05, 3.75), (0.06, 1.08), 0.9, 0.17)
    return m


def lane():
    # the plain fronts of chinatown: brick or stucco, sash windows in coloured frames.
    m = Module("lane", 3.4, 3.4, room="home", spot=(0.42, 0.82))
    for a, b in ((0.4, 1.34), (2.06, 3.0)):
        m.opening(rect((a, b), (0.8, 2.6)), 0.2)
        sash(m, (a, b), (0.8, 2.6), -0.08, (2, 1), "accent")
        m.box("trim", (a - 0.12, b + 0.12), (2.6, 2.84), (0, 0.05), 0.012)
        m.box("trim", (a - 0.1, b + 0.1), (0.66, 0.8), (0, 0.12), 0.015)
    m.box("trim", (0, 3.4), (0.08, 0.24), (0, 0.05), 0.012)
    m.close()
    return m


def tiles():
    # a skirt of glazed tiles over the street, with its ends turned up.
    m = Module("tiles", 2.6, 1.7)
    m.box("trim", (0, 2.6), (0.12, 0.34), (0, 0.12), 0.02)
    for i in range(5):
        m.box("accent", (i * 0.52 + 0.18, i * 0.52 + 0.34), (0.34, 0.62), (0, 0.6), 0.03)
    for i in range(13):
        x = i * 0.2 + 0.1
        m.tube("accent", (x, 0.06, 1.28), (x, 1.08, 0.74), 0.055, 8)
        m.tube("accent", (x, 1.05, 0.76), (x, 1.12, 0.74), 0.07, 8)
    m.face("accent", [(0, 1.05, 0.72), (2.6, 1.05, 0.72), (2.6, 0.0, 1.27), (0, 0.0, 1.27)])
    m.box("accent", (0, 2.6), (1.24, 1.4), (0, 0.16), 0.05)
    m.parts.append(("accent", (0, 2.6), (1.16, 1.32), (0, 1.1), 0.52))
    m.close()
    return m


def slot():
    # a tower of white concrete with deep and narrow windows.
    m = Module("slot", 3.0, 3.6, room="office")
    for x in (0.32, 1.82):
        m.opening(rect((x, x + 0.86), (0.55, 3.05)), 0.55)
        m.face("glass", [(p, -0.53, q) for p, q in rect((x, x + 0.86), (0.55, 3.05))])
        m.box("metal", (x, x + 0.86), (1.12, 1.17), (-0.54, -0.49), 0)
    m.box("wall", (0, 3.0), (0.0, 0.02), (-0.02, 0.0), 0)
    m.close()
    return m


def vault():
    # the hall of a bank: a tall arch between pilasters, over a base of cut stone.
    m = Module("vault", 4.4, 7.4, room="lobby")
    m.opening(arched((0.95, 3.45), (1.0, 4.9), 1.25), 0.7, arch=(1.25, 0))
    m.frame("metal", (0.95, 3.45), (1.0, 4.9), -0.55, 0.08, (3, 4), 0.06)
    m.plate("glass", arched((0.95, 3.45), (4.85, 4.9), 1.25), (-0.62, -0.59))
    m.box("metal", (0.95, 3.45), (4.86, 4.98), (-0.6, -0.5), 0.01)
    m.plate("trim", arched((0.7, 3.7), (4.7, 4.9), 1.5), (0, 0.09), [arched((0.95, 3.45), (4.0, 4.9), 1.25)], 0.03)
    m.box("trim", (2.0, 2.4), (5.95, 6.6), (0, 0.2), 0.04)
    for i in range(5):
        m.box("wall", (0, 4.4), (0.02 + i * 0.2, 0.18 + i * 0.2), (0, 0.1), 0.02)
    for x in (0.0, 4.4):
        m.box("wall", (x - 0.4, x + 0.4), (1.0, 6.2), (0, 0.22), 0.03)
        m.box("trim", (x - 0.5, x + 0.5), (6.0, 6.5), (0, 0.32), 0.06)
    m.parts.append(("wall", (-0.4, 0.4), (1.0, 6.2), (0, 0.22)))
    m.box("trim", (0, 4.4), (6.62, 6.8), (0, 0.2), 0.03)
    m.part("trim", (0, 4.4), (6.95, 7.25), (0, 0.55), 0.06)
    m.close()
    return m


modules = [oriel, hood, entry, marina, gallery, lane, tiles, slot, vault]
