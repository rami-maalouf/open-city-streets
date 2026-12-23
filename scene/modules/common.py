"""things that hang on walls in many cities. the game hangs them on some bays, not on all."""

from .kit import Module, rect


def cooler():
    # a split air conditioner with its fan behind a grille.
    m = Module("cooler", 0.84, 0.58)
    m.part("trim", (0.0, 0.84), (0.0, 0.58), (0.05, 0.36), 0.02)
    m.tube("metal", (0.31, 0.35, 0.29), (0.31, 0.366, 0.29), 0.22, 24)
    for r in (0.18, 0.125, 0.07):
        m.tube("trim", (0.31, 0.35, 0.29), (0.31, 0.366 + (0.2 - r) * 0.02, 0.29), r, 24)
        m.tube("metal", (0.31, 0.35, 0.29), (0.31, 0.367 + (0.2 - r) * 0.02, 0.29), r - 0.03, 24)
    m.slats("metal", (0.6, 0.78), (0.1, 0.48), (0.355, 0.362), 0.06)
    return m


def awning():
    # striped canvas over a shop, let down by a share of its width.
    m = Module("awning", 3.2, 0.7, slant=0.42)
    m.part("accent", (0.0, 3.2), (0.0, 0.7), (0.0, 1.15), 0)
    for i in range(8):
        m.face("trim", [(p, 1.16, q) for p, q in rect((0.2 + i * 0.4, 0.4 + i * 0.4), (0.0, 0.7))])
    return m


modules = [cooler, awning]
