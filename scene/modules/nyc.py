"""new york: tenements with fire escapes, brownstones over a stoop, lofts and limestone towers."""

from .kit import Module, rect
from .pieces import sash, surround


def brownstone():
    # two tall windows, each under a heavy hood that rests on brackets.
    m = Module("brownstone", 3.8, 3.4, room="home", spot=(0.5, 0.75))
    for a, b in ((0.45, 1.45), (2.35, 3.35)):
        m.opening(rect((a, b), (0.72, 2.72)), 0.26)
        sash(m, (a, b), (0.72, 2.72), -0.14, finish="accent")
        surround(m, (a, b), (0.72, 2.72), 0.16, 0.07, "wall")
        for x in (a - 0.22, b + 0.08):
            m.box("wall", (x, x + 0.14), (2.5, 2.9), (0, 0.2), 0.03)
            m.box("wall", (x, x + 0.14), (0.4, 0.6), (0, 0.12), 0.03)
        m.box("wall", (a - 0.24, b + 0.24), (2.86, 2.94), (0, 0.2), 0.02)
        m.box("wall", (a - 0.32, b + 0.32), (2.94, 3.1), (0, 0.32), 0.05)
        m.box("wall", (a - 0.26, b + 0.26), (0.58, 0.72), (0, 0.17), 0.03)
    m.close()
    return m


def stoop():
    # stone steps climb to the door of the parlour floor. behind them lie the windows of the basement.
    m = Module("stoop", 5.6, 4.7, room="home")
    for a, b in ((0.55, 1.55), (2.05, 3.05)):
        m.opening(rect((a, b), (2.05, 4.05)), 0.26)
        sash(m, (a, b), (2.05, 4.05), -0.14, finish="accent")
        surround(m, (a, b), (2.05, 4.05), 0.14, 0.07, "wall")
        m.box("wall", (a - 0.24, b + 0.24), (4.2, 4.34), (0, 0.28), 0.04)
        m.box("wall", (a - 0.2, b + 0.2), (1.9, 2.05), (0, 0.16), 0.03)
        m.opening(rect((a, b), (0.35, 1.3)), 0.2)
        m.frame("metal", (a, b), (0.35, 1.3), -0.1, 0.04, (5, 1), 0.025)
    m.box("wall", (0, 5.6), (1.5, 1.66), (0, 0.08), 0.03)
    m.opening(rect((3.75, 4.95), (1.62, 4.15)), 0.5)
    m.box("accent", (3.8, 4.33), (1.62, 3.6), (-0.46, -0.38), 0.03)
    m.box("accent", (4.37, 4.9), (1.62, 3.6), (-0.46, -0.38), 0.03)
    for x in (3.9, 4.47):
        m.frame("accent", (x, x + 0.33), (2.4, 3.45), -0.34, 0.05)
    m.frame("accent", (3.8, 4.9), (3.65, 4.1), -0.36, 0.05)
    for x in (3.5, 4.97):
        m.box("wall", (x, x + 0.23), (1.62, 4.2), (0, 0.18), 0.04)
    m.part("wall", (3.35, 5.35), (4.2, 4.42), (0, 0.55), 0.06)
    m.close()
    for i in range(6):
        m.part("wall", (3.72, 4.98), (0.0, 1.62 - i * 0.27), (0, 0.42 + i * 0.27), 0.02)
    for x in (3.5, 4.98):
        # the cheeks of the steps fall towards the street.
        m.box("wall", (x, x + 0.22), (0.0, 1.9), (0, 0.6), 0.03)
        m.parts.append(("wall", (x, x + 0.22), (0.0, 1.95), (0, 1.85), 1.35))
    return m


def prewar():
    # a house of flats from before the war: a pair of sash windows, and a small one for the bathroom.
    m = Module("prewar", 4.4, 3.05, room="home", spot=(0.62, 0.8))
    for a, b in ((0.55, 1.4), (1.48, 2.33), (3.12, 3.82)):
        m.opening(rect((a, b), (0.8, 2.4)), 0.2)
        sash(m, (a, b), (0.8, 2.4), -0.1)
    for a, b in ((0.45, 2.43), (3.02, 3.92)):
        m.box("trim", (a, b), (0.68, 0.8), (0, 0.09), 0.012)
        m.box("wall", (a, b), (2.4, 2.62), (0, 0.025), 0.008)
    m.box("wall", (0, 4.4), (0.04, 0.12), (0, 0.03), 0.008)
    m.close()
    return m


def trio():
    # a loft of the garment trade: three tall windows between piers, under a panel of terracotta.
    m = Module("trio", 5.0, 3.7, room="office")
    for x in (0.72, 1.94, 3.16):
        m.opening(rect((x, x + 1.12), (0.95, 3.05)), 0.3)
        sash(m, (x, x + 1.12), (0.95, 3.05), -0.16, (2, 1), "accent")
    m.box("trim", (0.62, 4.38), (0.82, 0.95), (0, 0.1), 0.015)
    m.box("trim", (0.62, 4.38), (3.05, 3.2), (0, 0.06), 0.012)
    for x in (0.86, 2.08, 3.3):
        m.box("wall", (x, x + 0.84), (0.22, 0.66), (0, 0.045), 0.02)
    m.close()
    for x in (0.0, 5.0):
        m.box("wall", (x - 0.42, x + 0.42), (0, 3.7), (0, 0.18), 0.025)
        m.box("trim", (x - 0.24, x + 0.24), (0, 3.7), (0.17, 0.22), 0.015)
    m.parts.append(("wall", (-0.42, 0.42), (0, 3.7), (0, 0.18)))
    return m


def shaft():
    # the towers of the thirties: piers of limestone run up without a stop, dark panels fall between them.
    m = Module("shaft", 3.4, 3.6, room="office")
    for x in (0.4, 2.1):
        m.opening(rect((x, x + 0.9), (0.95, 2.95)), 0.36)
        sash(m, (x, x + 0.9), (0.95, 2.95), -0.24, finish="metal")
        m.holes.append(rect((x, x + 0.9), (0.0, 0.95)))
        m.holes.append(rect((x, x + 0.9), (2.95, 3.6)))
        m.box("accent", (x, x + 0.9), (0.0, 0.95), (-0.2, -0.1), 0.01)
        m.box("accent", (x, x + 0.9), (2.95, 3.6), (-0.2, -0.1), 0.01)
        for i in range(4):
            m.box("accent", (x + 0.09 + i * 0.2, x + 0.19 + i * 0.2), (0.08, 0.8), (-0.1, -0.05), 0.02)
        m.box("wall", (x, x + 0.9), (0.88, 0.96), (-0.2, -0.02), 0.01)
    m.close()
    for x in (0.0, 1.7, 3.4):
        m.box("wall", (x - 0.24, x + 0.24), (0, 3.6), (0, 0.22), 0.04)
    m.parts += [("wall", (1.46, 1.94), (0, 3.6), (0, 0.22)), ("wall", (-0.24, 0.24), (0, 3.6), (0, 0.22))]
    return m


def sixties():
    # white or tan brick, a wide window of aluminium, and the grille of the air conditioner under it.
    m = Module("sixties", 3.6, 2.8, room="home")
    m.opening(rect((0.55, 3.05), (0.9, 2.4)), 0.12)
    m.frame("metal", (0.55, 3.05), (0.9, 2.4), -0.05, 0.05, (3, 1), 0.05)
    m.opening(rect((1.25, 2.35), (0.3, 0.72)), 0.06)
    m.slats("metal", (1.25, 2.35), (0.3, 0.72), (-0.05, 0.0), 0.06)
    m.box("trim", (0.48, 3.12), (0.82, 0.9), (0, 0.05), 0.01)
    m.close()
    return m


def crest():
    # a cornice of pressed metal that reaches out over the street.
    m = Module("crest", 2.4, 1.6)
    m.box("accent", (0, 2.4), (0.28, 1.0), (0, 0.08), 0.01)
    for i in range(4):
        x = i * 0.6 + 0.3
        m.box("accent", (x - 0.2, x + 0.2), (0.4, 0.78), (0.08, 0.12), 0.02)
        m.box("accent", (i * 0.6 - 0.07, i * 0.6 + 0.07), (0.3, 1.0), (0, 0.5), 0.05)
    for i in range(12):
        m.box("accent", (i * 0.2 + 0.05, i * 0.2 + 0.15), (0.9, 1.0), (0, 0.2), 0.01)
    m.box("trim", (0, 2.4), (0.1, 0.24), (0, 0.07), 0.01)
    m.part("accent", (0, 2.4), (1.0, 1.16), (0, 0.66), 0.04)
    m.part("accent", (0, 2.4), (1.16, 1.36), (0, 0.8), 0.07)
    m.close()
    return m


def canopy():
    # the doorman's door: brass, a stone frame, and a canopy of cloth as far as the kerb.
    m = Module("canopy", 4.4, 4.6, room="lobby")
    m.opening(rect((0.9, 3.5), (0.05, 3.1)), 0.5, "trim")
    m.frame("trim", (1.45, 2.95), (0.05, 2.45), -0.4, 0.09, (2, 1), 0.09)
    for a, b in ((0.9, 1.4), (3.0, 3.5)):
        m.frame("metal", (a, b), (0.05, 2.45), -0.4, 0.06)
    m.frame("metal", (0.9, 3.5), (2.5, 3.1), -0.4, 0.06, (4, 1), 0.04)
    surround(m, (0.9, 3.5), (0.0, 3.1), 0.32, 0.1)
    m.box("trim", (0.45, 3.95), (3.4, 3.62), (0, 0.24), 0.04)
    m.close()
    m.part("accent", (1.2, 3.2), (2.62, 3.02), (0, 2.5), 0.03)
    for x in (1.26, 3.08):
        m.part("metal", (x, x + 0.06), (0.0, 2.62), (2.36, 2.42), 0)
    return m


modules = [brownstone, stoop, prewar, trio, shaft, sixties, crest, canopy]
