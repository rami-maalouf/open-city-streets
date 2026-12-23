"""pieces that many modules share: railings, shutters, sash windows and shop fronts."""

from .kit import Module, rect


def surround(m, x, z, wide, out=0.035, finish="trim"):
    """a flat frame of stone or wood around an opening, on the face of the wall."""
    m.plate(finish, rect((x[0] - wide, x[1] + wide), (z[0], z[1] + wide)), (0, out), [rect(x, (z[0] - 1, z[1]))], 0.01)


def railing(m, x, z, y, pitch=0.12, bar=0.014):
    """an iron railing with thin bars, returned to the wall at both ends."""
    low, high = z
    m.layer = "thin"
    for z0, z1, half in ((high - 0.045, high, 0.025), (low + 0.08, low + 0.11, 0.012)):
        m.box("metal", x, (z0, z1), (y - 0.025 - half, y - 0.025 + half), 0.004)
        for at in x:
            m.box("metal", (at - half, at + half), (z0, z1), (0, y - 0.025), 0)
    count = round((x[1] - x[0]) / pitch)
    for i in range(count + 1):
        at = x[0] + (x[1] - x[0]) * i / count
        m.box("metal", (at - bar / 2, at + bar / 2), (low + 0.02, high - 0.04), (y - 0.032, y - 0.018), 0)
    for i in range(1, round(y / pitch)):
        for at in x:
            m.box("metal", (at - bar / 2, at + bar / 2), (low + 0.02, high - 0.04), (i * pitch, i * pitch + bar), 0)
    m.layer = "wall"


def roller(m, x, z, y, down, finish="accent", box="trim"):
    """a roller shutter below its box, let down by a share of the opening."""
    m.box(box, x, (z[1] - 0.2, z[1]), (y - 0.08, y + 0.04))
    at, foot = z[1] - 0.2, z[1] - 0.2 - (z[1] - z[0] - 0.2) * down
    while at > foot + 0.01:
        m.box(finish, (x[0] + 0.03, x[1] - 0.03), (max(foot, at - 0.046), at), (y - 0.03, y), 0.008)
        at -= 0.05


def louvres(m, x, z, finish="accent"):
    """one leaf of a louvred shutter, folded back against the wall."""
    middle = z[0] + (z[1] - z[0]) * 0.47
    fields = [rect((x[0] + 0.07, x[1] - 0.07), f) for f in ((z[0] + 0.08, middle - 0.04), (middle + 0.04, z[1] - 0.08))]
    m.plate(finish, rect(x, z), (0.035, 0.07), fields, 0.006)
    for f in ((z[0] + 0.08, middle - 0.04), (middle + 0.04, z[1] - 0.08)):
        m.slats(finish, (x[0] + 0.07, x[1] - 0.07), f, (0.038, 0.066), 0.06)


def cooler(m, x, z):
    """a split air conditioner on the wall, with its fan behind a grille."""
    m.layer = "part"
    m.box("trim", (x, x + 0.82), (z, z + 0.56), (0.06, 0.37), 0.02)
    m.tube("metal", (x + 0.3, 0.36, z + 0.28), (x + 0.3, 0.376, z + 0.28), 0.215, 20)
    for r in (0.17, 0.11, 0.05):
        m.tube("trim", (x + 0.3, 0.36, z + 0.28), (x + 0.3, 0.376 + (0.2 - r) * 0.02, z + 0.28), r, 18)
        m.tube("metal", (x + 0.3, 0.36, z + 0.28), (x + 0.3, 0.377 + (0.2 - r) * 0.02, z + 0.28), r - 0.022, 18)
    m.layer = "wall"


def sash(m, x, z, y, bars=(1, 1), finish="trim"):
    """a window of two sliding halves: the upper one stands in front of the lower one."""
    middle = (z[0] + z[1]) / 2
    m.frame(finish, x, (z[0], middle + 0.03), y - 0.05, 0.055, bars, 0.025)
    m.frame(finish, x, (middle - 0.03, z[1]), y, 0.055, bars, 0.025)


def shopfront(name, width, height, door=None, shutters=(), riser=0.4, post=0.3, frame="metal", board=(3.05, 3.8), open_=False):
    """a shop between two posts, under the board for its name.

    the board takes the colour of the shop, so it is an accent. deck/facades.js writes
    the name on it.
    """
    m = Module(name, width, height, room="shop", board=[board[0] + 0.08, board[1] - 0.08], open=open_)
    head = board[0] - 0.05
    x = (post, width - post)
    if shutters:
        m.box("trim", (0, width), (0, 0.12), (0, 0.03), 0.01)
        for a, b in shutters:
            m.opening(rect((a, b), (0.0, head)), 0.14)
            at = head
            while at > 0.06:
                m.box("trim", (a, b), (max(0.05, at - 0.07), at), (-0.12, -0.085), 0.014)
                at -= 0.076
            m.box("metal", (a, b), (0.0, 0.055), (-0.13, -0.07), 0.01)
    else:
        m.opening(rect(x, (0.0, head)), 2.4 if open_ else 0.42, "trim")
        if open_:
            m.box("metal", x, (head - 0.22, head), (-0.5, -0.1), 0.02)
            m.plate("glass", rect(x, (0.0, head)), (-2.45, -2.4))
        else:
            sides = [(x[0], door[0]), (door[1], x[1])]
            for a, b in sides:
                if b - a > 0.3:
                    m.box("trim", (a, b), (0, riser), (-0.42, -0.24), 0.015)
                    m.frame(frame, (a, b), (riser, head), -0.24, 0.06, (max(1, round((b - a) / 1.4)), 1), 0.05)
            m.frame(frame, door, (0.02, 2.3), -0.32, 0.09, (1 if door[1] - door[0] < 1.25 else 2, 1), 0.12)
            m.frame(frame, door, (2.3, head), -0.28, 0.05)
            m.box("trim", (door[0] + 0.12, door[0] + 0.15), (0.95, 1.35), (-0.3, -0.26), 0)
    m.close()
    m.box("accent", (0.06, width - 0.06), board, (0, 0.16), 0.02)
    for a in (0, width):
        m.box("trim", (a - post * 0.6, a + post * 0.6), (0, board[0] - 0.02), (0, 0.06), 0.015)
    m.box("wall", (0, width), (height - 0.16, height), (0, 0.07), 0.02)
    return m
