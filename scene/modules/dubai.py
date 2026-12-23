"""dubai: towers of mirror glass with fins, white flats with blue balconies, sand coloured houses and arcades."""

from .kit import Module, arched, rect
from .pieces import railing, shopfront, surround


def finned():
    # a tower of glass that shades itself with three thin shelves on every floor.
    m = Module("finned", 3.0, 4.0, room="office")
    m.opening(rect((0, 3.0), (0, 4.0)), 0.08)
    m.face("glass", [(p, -0.05, q) for p, q in rect((0, 3.0), (0, 4.0))])
    m.box("accent", (0, 3.0), (0.0, 0.3), (-0.06, -0.02), 0)
    for x in (0, 1.5, 3.0):
        m.box("metal", (x - 0.025, x + 0.025), (0, 4.0), (-0.05, 0.02), 0.004)
    for z in (0.3, 1.6, 2.9):
        m.part("trim", (0, 3.0), (z, z + 0.07), (0, 0.5), 0.01)
    return m


def stripe():
    # white flats: a wall, and a band of blue glass that runs up the whole house.
    m = Module("stripe", 3.4, 3.3, room="home")
    m.opening(rect((0.85, 2.55), (0, 3.3)), 0.14)
    m.face("glass", [(p, -0.1, q) for p, q in rect((0.85, 2.55), (0, 3.3))])
    m.box("accent", (0.85, 2.55), (0.0, 0.55), (-0.12, -0.08), 0.005)
    for x in (0.85, 1.7, 2.55):
        m.box("metal", (x - 0.03, x + 0.03), (0, 3.3), (-0.1, -0.03), 0.005)
    m.box("metal", (0.85, 2.55), (0.53, 0.59), (-0.1, -0.03), 0.005)
    m.box("wall", (0, 0.85), (0.0, 0.03), (-0.02, 0), 0)
    m.close()
    return m


def azure():
    # the same flats where they have a balcony, behind a sheet of blue glass.
    m = Module("azure", 3.8, 3.3, room="home")
    m.opening(rect((0.22, 3.58), (0.06, 2.85)), 1.0)
    m.frame("metal", (0.22, 3.58), (0.06, 2.85), -0.92, 0.06, (3, 1), 0.07)
    m.close()
    m.part("trim", (0.0, 3.8), (-0.24, 0.06), (0, 0.95), 0.03)
    railing(m, (0.04, 3.76), (0.06, 1.12), 0.9, 0)
    return m


def casement():
    # sand coloured flats: a window deep in a frame that stands out of the wall.
    m = Module("casement", 3.6, 3.3, room="home", spot=(2.6, 0.2))
    m.opening(rect((0.7, 2.5), (0.62, 2.62)), 0.34)
    m.frame("metal", (0.7, 2.5), (0.62, 2.62), -0.26, 0.06, (2, 1), 0.06)
    surround(m, (0.7, 2.5), (0.62, 2.62), 0.2, 0.22)
    m.box("trim", (0.5, 2.7), (0.42, 0.62), (0, 0.26), 0.02)
    m.parts += [("trim", (0.5, 2.7), (2.62, 2.82), (0, 0.22)), ("trim", (0.5, 0.7), (0.62, 2.62), (0, 0.22)), ("trim", (2.5, 2.7), (0.62, 2.62), (0, 0.22)), ("trim", (0.5, 2.7), (0.42, 0.62), (0, 0.26))]
    m.box("wall", (0, 3.6), (0.0, 0.1), (0, 0.04), 0.02)
    m.close()
    return m


def iwan():
    # a balcony under a pointed arch.
    m = Module("iwan", 3.6, 3.4, room="home")
    m.opening(arched((0.45, 3.15), (0.1, 1.95), 0.95, 0.35), 1.2, arch=(0.95, 0.35))
    m.frame("accent", (0.45, 3.15), (0.1, 2.3), -1.1, 0.07, (3, 1), 0.07)
    m.plate("trim", arched((0.28, 3.32), (0.1, 1.95), 1.12, 0.35), (0, 0.07), [arched((0.45, 3.15), (0.0, 1.95), 0.95, 0.35)], 0.02)
    m.close()
    m.part("trim", (0.25, 3.35), (-0.12, 0.1), (0, 0.4), 0.03)
    railing(m, (0.45, 3.15), (0.1, 1.05), 0.3, 0.12)
    return m


def mashrabiya():
    # a box of carved wood, so that one can look out and nobody can look in.
    m = Module("mashrabiya", 3.6, 3.4, room="home")
    m.box("accent", (0.75, 2.85), (0.45, 2.85), (0, 0.55), 0.03)
    for i in range(4):
        a = 0.86 + i * 0.48
        m.box("metal", (a, a + 0.42), (1.3, 2.6), (0.55, 0.556), 0)
        for k in range(5):
            m.box("accent", (a + 0.03 + k * 0.08, a + 0.07 + k * 0.08), (1.3, 2.6), (0.55, 0.58), 0.005)
        for k in range(16):
            m.box("accent", (a, a + 0.42), (1.32 + k * 0.081, 1.35 + k * 0.081), (0.55, 0.575), 0.005)
        m.box("accent", (a + 0.05, a + 0.37), (0.6, 1.14), (0.55, 0.59), 0.02)
    m.part("accent", (0.62, 2.98), (2.85, 3.0), (0, 0.8), 0.03)
    m.part("accent", (0.68, 2.92), (0.33, 0.47), (0, 0.66), 0.03)
    for x in (0.9, 1.75, 2.58):
        m.box("accent", (x, x + 0.12), (0.0, 0.33), (0, 0.42), 0.04)
    m.parts.append(("accent", (0.75, 2.85), (0.45, 2.85), (0, 0.55)))
    m.close()
    return m


def loophole():
    # the plain walls of the old houses: thick, with a small window high up and a row of air holes.
    m = Module("loophole", 3.4, 3.4, room="home", spot=(2.35, 1.3))
    m.opening(rect((0.85, 1.75), (1.0, 2.35)), 0.4)
    m.frame("accent", (0.85, 1.75), (1.0, 2.35), -0.28, 0.07, (2, 3), 0.035)
    for i in range(5):
        x = 0.62 + i * 0.29
        m.opening(rect((x, x + 0.16), (2.68, 2.9)), 0.2)
    m.box("trim", (0.75, 1.85), (0.9, 1.0), (0, 0.08), 0.02)
    m.close()
    return m


def perch():
    # the white blocks of satwa and karama: a balcony with a solid breast under a round arch.
    m = Module("perch", 3.6, 3.2, room="home", spot=(0.5, 1.18))
    m.opening(arched((0.4, 3.2), (0.0, 2.1), 0.7), 1.2, arch=(0.7, 0))
    m.frame("metal", (0.4, 3.2), (0.0, 2.2), -1.1, 0.06, (3, 1), 0.07)
    m.close()
    m.part("wall", (0.25, 3.35), (-0.1, 1.05), (0, 0.5), 0.03)
    m.box("trim", (0.2, 3.4), (1.05, 1.14), (0, 0.54), 0.02)
    return m


def shade():
    # their windows: brown glass, a thin shelf against the sun, and room for a cooler.
    m = Module("shade", 3.4, 3.2, room="home", spot=(2.25, 0.62))
    m.opening(rect((0.55, 1.95), (0.95, 2.35)), 0.16)
    m.frame("metal", (0.55, 1.95), (0.95, 2.35), -0.08, 0.05, (2, 1), 0.06)
    m.box("trim", (0.48, 2.02), (0.86, 0.95), (0, 0.06), 0.012)
    m.part("trim", (0.4, 2.1), (2.46, 2.56), (0, 0.5), 0.02)
    m.close()
    return m


def villa():
    # the upper floor of a villa: a tall window under an arch, framed in white plaster.
    m = Module("villa", 4.6, 3.6, room="home")
    m.opening(arched((1.55, 3.05), (0.5, 2.3), 0.6), 0.26, arch=(0.6, 0))
    m.frame("metal", (1.55, 3.05), (0.5, 2.3), -0.16, 0.06, (2, 1), 0.06)
    m.plate("glass", arched((1.55, 3.05), (2.25, 2.3), 0.6), (-0.22, -0.19))
    m.plate("trim", arched((1.36, 3.24), (0.35, 2.3), 0.8), (0, 0.08), [arched((1.55, 3.05), (0.2, 2.3), 0.6)], 0.03)
    m.box("trim", (1.2, 3.4), (0.2, 0.42), (0, 0.18), 0.03)
    m.box("trim", (0, 4.6), (0.0, 0.14), (0, 0.08), 0.02)
    m.close()
    return m


def portico():
    # the way into a villa: two columns carry a slab over a carved door.
    m = Module("portico", 5.2, 3.9, room="home")
    m.opening(rect((1.85, 3.35), (0.15, 2.75)), 0.35, "trim")
    for x in (1.9, 2.64):
        m.box("accent", (x, x + 0.66), (0.15, 2.7), (-0.28, -0.2), 0.02)
        m.box("accent", (x + 0.12, x + 0.54), (0.5, 1.3), (-0.2, -0.16), 0.02)
        m.box("accent", (x + 0.12, x + 0.54), (1.5, 2.45), (-0.2, -0.16), 0.02)
    surround(m, (1.85, 3.35), (0.0, 2.75), 0.2, 0.08)
    for a, b in ((0.4, 1.0), (4.2, 4.8)):
        m.opening(rect((a, b), (0.9, 2.5)), 0.2)
        m.frame("metal", (a, b), (0.9, 2.5), -0.1, 0.05)
    m.close()
    m.part("trim", (0.9, 4.3), (3.1, 3.55), (0, 1.8), 0.04)
    m.part("trim", (0.9, 4.3), (0.0, 0.15), (0, 1.9), 0.02)
    for x in (1.0, 3.86):
        m.part("trim", (x, x + 0.34), (0.15, 3.1), (1.36, 1.7), 0.06)
    return m


def souk():
    # shops behind an arcade of pointed arches.
    m = Module("souk", 4.0, 5.0, room="shop", board=[4.25, 4.72])
    m.opening(arched((0.5, 3.5), (0.0, 2.5), 1.25, 0.35), 1.9, arch=(1.25, 0.35))
    m.frame("accent", (0.5, 3.5), (0.0, 3.0), -1.8, 0.08, (3, 1), 0.08)
    m.plate("glass", rect((0.5, 3.5), (0.0, 3.9)), (-1.89, -1.87))
    m.plate("trim", arched((0.3, 3.7), (0.0, 2.5), 1.45, 0.35), (0, 0.06), [arched((0.5, 3.5), (-0.1, 2.5), 1.25, 0.35)], 0.02)
    m.close()
    m.part("accent", (0.6, 3.4), (4.2, 4.78), (0, 0.1), 0.02)
    m.box("trim", (0, 4.0), (4.86, 5.0), (0, 0.12), 0.03)
    return m


def bazaar():
    # a shop of satwa: the board over it is as high as a person.
    return shopfront("bazaar", 7.0, 4.6, door=(2.8, 4.2), riser=0.3, post=0.24, board=(3.0, 4.25))


def booth():
    return shopfront("booth", 3.5, 4.6, door=(2.1, 3.1), riser=0.3, post=0.2, board=(3.0, 4.25))


modules = [finned, stripe, azure, casement, iwan, mashrabiya, loophole, perch, shade, villa, portico, souk, bazaar, booth]
