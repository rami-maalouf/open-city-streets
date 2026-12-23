"""calgary: rough sandstone of the first avenues, precast towers, and wooden houses with a veranda."""

import random

from .kit import Module, arched, rect
from .pieces import railing, sash, surround


def courses(m, name, holes, low=0.0):
    """stones with a broken face, in courses. they leave the openings free."""
    pick = random.Random(name)
    rows = round((m.height - low) / 0.4)
    step = (m.height - low) / rows
    for row in range(rows):
        z = low + row * step
        # the last stone of a course goes on as the first one of the next bay.
        x = pick.uniform(0.1, 0.5)
        first = x
        while x < m.width + first - 0.05:
            end = min(x + pick.uniform(0.45, 0.95), m.width + first)
            if m.width + first - end < 0.3:
                end = m.width + first
            out = pick.uniform(0.025, 0.1)
            for shift in (0, -m.width):
                a, b = x + shift + 0.008, end + shift - 0.008
                blocks = [(a, b)]
                for u, v, lower, upper in holes:
                    if lower < z + step - 0.02 and upper > z + 0.02:
                        blocks = [p for s, t in blocks for p in ((s, min(t, u)), (max(s, v), t)) if p[1] - p[0] > 0.04]
                for s, t in blocks:
                    if t > 0 and s < m.width:
                        m.box("wall", (s, t), (z + 0.008, z + step - 0.008), (0, out), 0.03)
            x = end


def sandstone():
    # quarry faced blocks around two windows with dark frames.
    m = Module("sandstone", 3.6, 3.6, room="office")
    openings = [(0.4, 1.4, 0.8, 2.8), (2.2, 3.2, 0.8, 2.8)]
    courses(m, "sandstone", [(a - 0.1, b + 0.1, z0 - 0.2, z1 + 0.4) for a, b, z0, z1 in openings])
    for a, b, z0, z1 in openings:
        m.opening(rect((a, b), (z0, z1)), 0.4)
        sash(m, (a, b), (z0, z1), -0.26, finish="accent")
        m.box("wall", (a - 0.1, b + 0.1), (z1, z1 + 0.4), (0, 0.12), 0.03)
        m.box("trim", (a - 0.1, b + 0.1), (z0 - 0.2, z0), (0, 0.16), 0.03)
    m.close()
    return m


def romanesque():
    # the ground floor of the same stone: a wide arch, and cut stones around it.
    m = Module("romanesque", 3.8, 4.6, room="lobby")
    courses(m, "romanesque", [(0.45, 3.35, 0.0, 4.35)])
    m.opening(arched((0.75, 3.05), (0.5, 2.6), 1.15), 0.6, arch=(1.15, 0))
    m.frame("accent", (0.75, 3.05), (0.5, 2.6), -0.45, 0.07, (3, 1), 0.06)
    m.plate("glass", arched((0.75, 3.05), (2.55, 2.6), 1.15), (-0.5, -0.47))
    m.box("accent", (0.75, 3.05), (2.56, 2.68), (-0.5, -0.4), 0.01)
    m.plate("wall", arched((0.4, 3.4), (2.5, 2.6), 1.5), (0, 0.14), [arched((0.75, 3.05), (2.0, 2.6), 1.15)], 0.04)
    for a in (0.45, 3.05):
        m.box("wall", (a, a + 0.3), (0.0, 2.5), (0, 0.12), 0.03)
    m.box("trim", (0.45, 3.35), (0.3, 0.5), (0, 0.18), 0.03)
    m.close()
    return m


def square():
    # an office tower of the oil years: a square window in every panel of pale concrete.
    m = Module("square", 3.0, 3.7, room="office")
    m.opening(rect((0.5, 2.5), (0.9, 2.9)), 0.42)
    m.face("glass", [(p, -0.4, q) for p, q in rect((0.5, 2.5), (0.9, 2.9))])
    m.box("metal", (1.47, 1.53), (0.9, 2.9), (-0.41, -0.35), 0)
    surround(m, (0.5, 2.5), (0.9, 2.9), 0.1, 0.05, "wall")
    m.box("wall", (0.02, 2.98), (0.02, 0.62), (0, 0.03), 0.02)
    m.box("wall", (0.02, 2.98), (3.12, 3.68), (0, 0.03), 0.02)
    m.close()
    return m


def deck():
    # small flats of wood: a balcony between posts, with a white railing.
    m = Module("deck", 4.4, 2.8, room="home")
    m.opening(rect((0.45, 2.45), (0.06, 2.15)), 0.14)
    m.frame("trim", (0.45, 2.45), (0.06, 2.15), -0.05, 0.06, (2, 1), 0.07)
    m.opening(rect((3.1, 4.0), (0.85, 2.15)), 0.12)
    m.frame("trim", (3.1, 4.0), (0.85, 2.15), -0.04, 0.05)
    surround(m, (3.1, 4.0), (0.85, 2.15), 0.09, 0.04)
    m.close()
    m.part("trim", (0.1, 2.85), (-0.2, 0.0), (0, 1.5), 0.02)
    for x in (0.1, 2.73):
        m.part("trim", (x, x + 0.12), (0.0, 2.6), (1.36, 1.48), 0.01)
    railing(m, (0.14, 2.81), (0.0, 1.0), 1.44, 0.12)
    return m


def clap():
    # the upper floor of a wooden house: a pair of windows with white boards around them, and a small one.
    m = Module("clap", 4.8, 2.9, room="home")
    for a, b in ((0.85, 1.65), (1.72, 2.52), (3.5, 4.1)):
        m.opening(rect((a, b), (0.8, 2.15)), 0.12)
        sash(m, (a, b), (0.8, 2.15), -0.04)
    for x in ((0.85, 2.52), (3.5, 4.1)):
        surround(m, x, (0.8, 2.15), 0.11, 0.04)
        m.box("trim", (x[0] - 0.16, x[1] + 0.16), (0.68, 0.8), (0, 0.07), 0.012)
    m.box("trim", (0, 4.8), (0.0, 0.2), (0, 0.03), 0.01)
    m.close()
    return m


def veranda():
    # a deck in front of the whole house, under a roof on white posts.
    m = Module("veranda", 5.4, 3.3, room="home")
    m.opening(rect((0.8, 2.5), (1.15, 2.55)), 0.14)
    sash(m, (0.8, 1.62), (1.15, 2.55), -0.04)
    sash(m, (1.68, 2.5), (1.15, 2.55), -0.04)
    surround(m, (0.8, 2.5), (1.15, 2.55), 0.11, 0.04)
    m.opening(rect((3.7, 4.65), (0.5, 2.6)), 0.14, "trim")
    m.box("accent", (3.72, 4.63), (0.5, 2.6), (-0.12, -0.06), 0.02)
    m.frame("accent", (3.95, 4.4), (1.7, 2.4), -0.02, 0.05)
    surround(m, (3.7, 4.65), (0.5, 2.6), 0.11, 0.04)
    m.close()
    m.part("trim", (0.0, 5.4), (0.32, 0.5), (0, 1.75), 0.02)
    m.part("trim", (0.0, 5.4), (2.78, 3.0), (0, 1.95), 0.03)
    for x in (0.1, 3.35, 5.14):
        m.part("trim", (x, x + 0.16), (0.5, 2.78), (1.56, 1.72), 0.02)
    m.part("trim", (3.6, 4.95), (0.0, 0.17), (1.75, 2.1), 0.01)
    railing(m, (0.2, 3.4), (0.5, 1.35), 1.66, 0.13)
    return m


def garagedoor():
    # the garage on the back lane: one door of panels for two cars.
    m = Module("garagedoor", 5.4, 2.7)
    m.opening(rect((0.45, 4.95), (0.0, 2.2)), 0.16, "trim")
    for i in range(4):
        for j in range(4):
            x, z = 0.47 + i * 1.12, 0.02 + j * 0.545
            m.box("trim", (x, x + 1.1), (z, z + 0.53), (-0.14, -0.1), 0.01)
            m.box("trim", (x + 0.12, x + 0.98), (z + 0.1, z + 0.43), (-0.1, -0.08), 0.02)
    surround(m, (0.45, 4.95), (0.0, 2.2), 0.12, 0.04)
    m.close()
    return m


modules = [sandstone, romanesque, square, deck, clap, veranda, garagedoor]
