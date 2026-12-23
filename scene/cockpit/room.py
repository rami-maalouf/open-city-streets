"""The flight deck of a Dash 8-400, by eye from photographs. Lengths are metres from the eyes of the pilots."""

import math
import random

from mathutils import Vector
from shapes import Board, Drum, Shape, rect, rounded

# the walls are as thick as this, and the glass sits near their outer side.
WALL, GLASS = 0.045, 0.036
SEAT, HUB = (
    0.53,
    -0.575,
)  # how far each pilot sits from the middle, and how low the yoke turns.
# the windscreen lies in one plane on each side: a point in it and the way out.
SCREEN = Vector((0.035, -0.33, -1.30)), Vector((0.2352, 0.4844, -0.545)).normalized()
SIDE = Vector((1.08, -0.40, 0.20)), Vector((0.8713, 0.2005, -0.1006)).normalized()
WINDOWS = (
    # the corners of the front window by x and y, and of the side window by y and z.
    [(0.045, -0.345), (0.905, -0.32), (0.795, 0.305), (0.045, 0.305)],
    [(-0.27, -0.845), (-0.25, 0.03), (0.28, 0.03), (0.285, -0.355)],
)


def on(plane, x=None, y=None, z=None):
    """The point of a plane whose two other places are given."""
    point, out = plane
    known = [a if a is not None else 0 for a in (x, y, z)]
    k = (x, y, z).index(None)
    known[k] = (
        out.dot(point) - sum(out[i] * known[i] for i in range(3) if i != k)
    ) / out[k]
    return Vector(known)


def panes(side, out=0.0):
    """The outlines of the two windows on one side, in the wall or some way out of it."""
    front = [on(SCREEN, x=x, y=y) + SCREEN[1] * out for x, y in WINDOWS[0]]
    beside = [on(SIDE, y=y, z=z) + SIDE[1] * out for y, z in WINDOWS[1]]
    return [[Vector((side * p.x, p.y, p.z)) for p in pane] for pane in (front, beside)]


def lining():
    """The points and faces of the closed room, before the windows are cut into it."""
    right = [
        on(SCREEN, x=0, y=-0.40), on(SCREEN, x=0, y=0.355), on(SCREEN, x=0.845, y=0.345), on(SCREEN, x=0.945, y=-0.40),
        on(SIDE, y=0.345, z=0.20), Vector((1.08, -0.40, 0.20)), Vector((0, 0.50, 0.20)), Vector((0.93, 0.36, 0.95)),
        Vector((0, 0.52, 0.95)), Vector((1.10, -0.40, 0.95)), Vector((0.62, -1.18, -1.32)), Vector((0, -1.18, -1.40)),
        Vector((0.82, -1.18, 0.20)), Vector((0.82, -1.18, 0.95)), Vector((0, -1.18, 0.95)),
    ]  # fmt: skip
    faces = [
        (0, 3, 2, 1), (3, 5, 4, 2), (1, 2, 4, 6), (6, 4, 7, 8), (5, 9, 7, 4), (0, 11, 10, 3),
        (3, 10, 12, 5), (5, 12, 13, 9), (11, 14, 13, 12), (11, 12, 10), (8, 7, 9, 13, 14),
    ]  # fmt: skip
    middle = {0, 1, 6, 8, 11, 14}
    points, mirror = list(right), {}
    for i, p in enumerate(right):
        mirror[i] = i if i in middle else len(points)
        if i not in middle:
            points.append(Vector((-p.x, p.y, p.z)))
    return points, faces + [tuple(mirror[i] for i in reversed(face)) for face in faces]


def glareshield(s):
    ease = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(
        min(max((x - a) / (b - a), 0), 1)
    )
    rings = []
    for k in range(37):
        x = -0.93 + 1.86 * k / 36
        far = abs(x)
        drop, thick = -0.150 - 0.125 * ease(far, 0.44, 0.90), 0.030 + 0.13 * ease(
            far, 0.615, 0.70
        )
        lip = -0.625 - 0.10 * ease(far, 0.55, 0.93)
        front = on(SCREEN, x=min(far, 0.9), y=-0.37).z + 0.02
        profile = [
            (-thick, -0.06), (-thick, -0.014), (-thick + 0.006, -0.003), (-0.016, 0.0), (-0.005, -0.006), (0.0, -0.018),
            (0.002, -0.06), (-0.006, -0.16),
        ]  # fmt: skip
        ring = [Vector((x, drop + y, lip + z)) for y, z in profile]
        ring.append(Vector((x, max(-0.37, drop - 0.19), front)))
        rings.append(ring)
    s.skin([ring[::-1] for ring in rings], "soft", caps="none", loop=False)


def strip(s):
    """The long board under the glareshield, with the clocks and the flight guidance."""
    b = Board(
        s, (0, -0.232, -0.672), (0, math.cos(0.26), -math.sin(0.26)), (1.27, 0.12), 1.5
    )
    outline = [
        (-0.612, -0.06),
        (0.612, -0.06),
        (0.63, -0.03),
        (0.61, 0.0),
        (0.45, 0.06),
        (-0.45, 0.06),
        (-0.61, 0.0),
        (-0.63, -0.03),
    ]
    b.plate(rounded(outline, 0.02, 3), 0.012, "panel", -0.03, 0.002)
    for u in (-0.166, 0.166):
        b.line([(u, -0.06), (u, 0.06)], "black", 0.0012)
    b.line([(-0.166, 0.021), (0.166, 0.021)], "black", 0.0012)
    for side in (-1, 1):
        for u, v in (
            (0.595, -0.045),
            (0.59, -0.012),
            (0.43, 0.048),
            (0.30, 0.05),
            (0.18, 0.05),
            (0.18, -0.05),
            (0.38, -0.05),
        ):
            top(b, 0.012).screw(side * u, v)
    face = top(b, 0.012)
    for n, words in enumerate(("RUD 1", "SPLR 1", "SPLR 2", "RUD 2")):
        u = (n - 1.5) * 0.034
        face.button(u, 0.037, 0.018, 0.018)
        b.label(u, 0.0505, words, 2.2)
    b.label(0, 0.0565, "POWERED FLIGHT CONTROL SHUTOFFS", 2.0)
    for side in (-1, 1):
        # the clock with its two rings, and the lamps beside it.
        face.block(
            side * 0.318, 0.004, 0.056, 0.056, 0.004, "plastic", corner=0.008, steps=2
        )
        clock = top(b, 0.016)
        clock.lathe(
            side * 0.318,
            0.004,
            [(0.0245, 0), (0.0245, 0.004), (0.021, 0.004), (0.020, 0.001)],
            "bezel",
            24,
            caps="none",
        )
        disc(clock, side * 0.318, 0.004, 0.0205, 0.0012, "clock")
        for a, c in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
            clock.lathe(
                side * 0.318 + a * 0.0225,
                0.004 + c * 0.0225,
                [(0.003, 0), (0.0025, 0.004)],
                "metal",
                8,
            )
        for u, v, words in (
            (-0.386, 0.019, "STICK PUSHER\nSHUT OFF"), (-0.386, -0.022, "ELEVATOR TRIM\nSHUT OFF"), (-0.262, 0.027, ""),
            (-0.262, 0.008, ""), (-0.262, -0.027, "TERRAIN\nINHIBIT"), (-0.222, 0.004, ""),
        ):  # fmt: skip
            face.button(side * u, v)
            if words:
                b.label(side * u, v + (0.0165 if v > 0 else -0.0155), words, 1.9)
        b.patch(rect(side * 0.205, -0.047, 0.034, 0.009), "black")
        b.patch(rect(side * 0.507, 0.006, 0.034, 0.009), "black")
        b.patch(rect(side * 0.565, -0.030, 0.052, 0.013), "white")
    face.button(-0.507, -0.026)
    b.label(-0.507, -0.011, "PROPELLER\nGROUND RANGE", 1.9)
    face.button(-0.452, 0.014, 0.024, 0.009, "white")
    face.button(-0.452, 0.002, 0.024, 0.009, "white")
    b.label(-0.452, 0.026, "SPOILERS", 2.1)
    face.switch(-0.424, 0.004)
    b.label(-0.424, 0.017, "FLIGHT", 1.9)
    b.label(-0.424, -0.014, "TAXI", 1.9)
    face.switch(0.44, -0.026, False, "red")
    b.label(0.44, -0.012, "ANTI SKID\nTEST", 1.9)
    # the guidance: course and heading on both sides, a wheel for the nose in the middle.
    for u, v, words, turn in (
        (-0.143, -0.004, "COURSE", 0.5), (-0.143, -0.041, "HDG", 2.2), (-0.108, -0.004, "NAV SOURCE", 0.3), (-0.108, -0.041, "ALT", 0.8),
        (0.143, -0.004, "COURSE", 0.9), (0.143, -0.041, "HDG", 2.6), (0.108, -0.004, "NAV SOURCE", 0.0),
    ):  # fmt: skip
        face.knob(u, v, 0.0088, 0.016, turn)
        b.label(u, v + 0.0145, words, 2.0)
    for k in range(5):
        for u in (-0.064, -0.034, 0.034, 0.064):
            if (k, u) not in ((0, 0.064), (4, 0.034)):
                face.lid(rect(u, 0.009 - k * 0.0135, 0.015, 0.0078), 0.004, "key")
                b.patch(rect(u, 0.009 - k * 0.0135, 0.009, 0.0014), "white")
    b.patch(rect(0, -0.018, 0.013, 0.05), "black")
    wheel = Vector(b.place(0, -0.018, 0.004))
    s.rod(
        [wheel - Vector((0.004, 0, 0)), wheel + Vector((0.004, 0, 0))],
        0.019,
        "plastic",
        sides=18,
    )
    b.label(0, 0.0145, "NOSE DN", 1.8)
    b.label(0, -0.0535, "NOSE UP", 1.8)
    # the row of small lamps that lights the screens at night.
    lamp = Board(s, (0, -0.2925, -0.672), (0, 0, 1), (1.2, 0.02), 0.05)
    for u in (-0.55, -0.332, 0, 0.332, 0.55):
        lamp.block(u, 0, 0.14, 0.008, 0.003, "lamp")
    return b


def top(board, height):
    """The same board, a little higher: things stand on its lid."""
    raised = Board(
        board.shape,
        board.place(0, 0, height),
        board.up,
        board.size,
        board.density,
        board.right,
        board,
    )
    return raised


def disc(board, u, v, radius, height, finish, sides=24):
    """A round glass that counts from nought to one."""
    ring = [math.tau * k / sides for k in range(sides)]
    board.shape.add(
        [
            board.place(u + radius * math.cos(a), v + radius * math.sin(a), height)
            for a in ring
        ],
        [tuple(range(sides))],
        finish,
        ink=[(0.5 + 0.5 * math.cos(a), 0.5 + 0.5 * math.sin(a)) for a in ring],
    )


def instruments(s):
    """Five screens, and between them the spare instrument and the gear lever."""
    tilt = (0, math.cos(0.21), -math.sin(0.21))
    b = Board(s, (0, -0.475, -0.80), tilt, (1.52, 0.37), 0.4)
    outline = [
        (-0.76, -0.185),
        (0.76, -0.185),
        (0.77, 0.05),
        (0.70, 0.17),
        (-0.70, 0.17),
        (-0.77, 0.05),
    ]
    b.plate(rounded(outline, 0.02), 0.004, "panel", -0.05, 0.002)
    face = top(b, 0.004)
    for n, u in enumerate((-0.55, -0.332, 0, 0.332, 0.55)):
        face.screen(u, 0, 0.212, 0.29, (0.182, 0.243), f"screen{n}", up=-0.010)
    column = Board(s, b.place(-0.166, 0, 0.004), tilt, (0.112, 0.29), 1.5)
    column.block(0, 0, 0.108, 0.29, 0.004, "panel", corner=0.004)
    high = top(column, 0.004)
    high.screen(
        0, 0.09, 0.082, 0.094, (0.062, 0.062), "standby", 0.01, "plastic", 0.006, 0.008
    )
    high.knob(0.029, 0.052, 0.005, 0.017)
    column.label(-0.012, 0.0535, "CAGE", 2.0)
    for v in (-0.012, -0.097):
        high.block(0, v, 0.088, 0.078, 0.003, "panel", corner=0.012, steps=3)
    for a in (-1, 1):
        for v in (0.135, 0.032, -0.055, -0.138):
            high.screw(a * 0.047, v)
    # the card with the speeds, held by a clip.
    card = top(column, 0.0085)
    card.block(0, -0.06, 0.076, 0.118, 0.002, "white", corner=0.001)
    high.block(0, 0.004, 0.034, 0.012, 0.012, "plastic")
    for k, wide in enumerate(
        (0.034, 0.05, 0.05, 0.044, 0.05, 0.05, 0.038, 0.05, 0.046)
    ):
        column.patch(
            rect(-0.03 + wide / 2, -0.02 - k * 0.0105, wide, 0.0028 if k else 0.005),
            "black",
        )
    # the landing gear: lamps, the lever with its white wheel, and the switches below.
    gear = Board(s, b.place(0.166, 0, 0.004), tilt, (0.112, 0.29), 1.5)
    gear.block(0, 0, 0.108, 0.29, 0.004, "panel", corner=0.004)
    high = top(gear, 0.004)
    for a in (-1, 0, 1):
        for v, lamp in ((0.128, "gear moving"), (0.107, "gear locked")):
            high.block(a * 0.029, v, 0.020, 0.013, 0.004, lamp)
    gear.label(0, 0.088, "LANDING GEAR", 2.2)
    gear.patch(rounded(rect(0, 0.038, 0.011, 0.082), 0.005), "black")
    for v, words in ((0.077, "UP"), (0.0, "DN")):
        gear.label(-0.015, v, words, 2.4)
    high.lathe(
        -0.031,
        0.026,
        [(0.007, 0), (0.007, 0.004), (0.004, 0.006), (0.004, 0.012)],
        "red",
        10,
    )
    gear.label(-0.031, 0.042, "LOCK\nRELEASE", 1.8)
    high.knob(0.032, 0.012, 0.006, 0.012, 0.8)
    gear.label(0.032, 0.028, "HORN\nMUTE", 1.8)
    lever = s.rod(
        [
            high.place(0, 0.064, 0.0),
            high.place(0, 0.063, 0.03),
            high.place(0, 0.058, 0.046),
        ],
        [0.004, 0.004, 0.005],
        "metal",
        "gear",
    )
    knob = high.place(0, 0.055, 0.052)
    s.rod(
        [
            knob - Vector((0.009, 0, 0)),
            knob - Vector((0.006, 0, 0)),
            knob + Vector((0.006, 0, 0)),
            knob + Vector((0.009, 0, 0)),
        ],
        [0.012, 0.0165, 0.0165, 0.012],
        "white",
        "gear",
        16,
    )
    gear.line([(-0.05, -0.024), (0.05, -0.024)], "black", 0.001)
    gear.label(0, -0.032, "GPWS LANDING FLAP", 2.0)
    high.button(0.027, -0.056, 0.018, 0.018)
    high.lathe(-0.012, -0.056, [(0.013, 0), (0.011, 0.005)], "bezel", 14)
    high.switch(-0.012, -0.056)
    gear.line([(-0.05, -0.084), (0.05, -0.084)], "black", 0.001)
    gear.label(0, -0.091, "HYDRAULIC CONTROL", 2.0)
    for a, words in (
        (-1, "STBY HYD\nPRESS"),
        (0, "PTU\nCNTRL"),
        (1, "HYD #3\nISOL VLV"),
    ):
        high.button(a * 0.032, -0.122, 0.018, 0.018)
        gear.label(a * 0.032, -0.1045, words, 1.8)
    # small boards at both ends with the knobs of the speed bugs.
    ends = None
    for side in (-1, 1):
        ends = Board(
            s, b.place(side * 0.705, 0.03, 0.004), tilt, (0.07, 0.18), 1.5, share=ends
        )
        ends.block(0, 0, 0.068, 0.18, 0.004, "panel", corner=0.004)
        high = top(ends, 0.004)
        for v in (0.048, -0.005, -0.058):
            high.knob(0.013, v, 0.0085, 0.015, 1.1)
            high.button(-0.018, v, 0.011, 0.011)
        for a in (-1, 1):
            for c in (-1, 1):
                high.screw(a * 0.027, c * 0.082)
    if not ends.home.paint:
        for v, words in (
            (0.068, "SPEED BUGS"),
            (0.015, "BARO SET"),
            (-0.038, "ALT SEL"),
        ):
            ends.label(0.0, v, words, 2.0)
    # the knee board below, and the dark hollow for the feet.
    knee = Board(
        s, (0, -0.712, -0.752), (0, math.cos(0.12), -math.sin(0.12)), (1.5, 0.12), 0.05
    )
    knee.plate(rect(0, 0, 1.5, 0.115), 0.004, "panel", -0.03, 0.003)
    for side in (-1, 1):
        for a in (-0.1, 0.1):
            spot = Vector((side * SEAT + a, -0.96, -1.03))
            s.pillow(
                spot,
                (0.055, 0.085, 0.012),
                "metal",
                turn=-0.45,
                square=6,
                around=12,
                up=5,
            )
            s.rod([spot, spot + Vector((0, 0.24, -0.05))], 0.012, "frame")


def keys(board, u, v, across, down, step, size):
    """Rows of flat keys. They are paint: from the seat nobody sees that they do not stand out."""
    for i in range(across):
        for k in range(down):
            a, b = u + (i - (across - 1) / 2) * step[0], v - k * step[1]
            board.patch(rect(a, b, *size), "black")
            board.patch(rect(a, b, size[0] * 0.42, 0.0016), "white")


def pedestal(s):
    """Between the seats: two keyboards, the round quadrant with its levers, and the radios."""
    up = Vector((0, 0.52, -0.86))
    b = Board(s, (0, -0.70, -0.665), up, (0.43, 0.235), 1.5)
    b.plate(rect(0, 0, 0.43, 0.235), 0.004, "panel", -0.12, 0.003)
    face = top(b, 0.004)
    for side in (-1, 1):
        u = side * 0.139
        face.block(u, 0, 0.144, 0.225, 0.006, "panel", corner=0.004)
        high = top(b, 0.010)
        high.screen(
            u, 0.056, 0.108, 0.076, (0.09, 0.056), "text", 0.005, "plastic", 0.004
        )
        random.seed(3)
        for k in range(8):
            wide = 0.012 + 0.024 * random.random()
            b.patch(rect(u - 0.04 + wide / 2, 0.079 - k * 0.0065, wide, 0.003), "white")
            wide = 0.010 + 0.018 * random.random()
            b.patch(rect(u + 0.04 - wide / 2, 0.079 - k * 0.0065, wide, 0.003), "white")
        for a in (-1, 1):
            keys(high, u + a * 0.0625, 0.077, 1, 5, (0, 0.0105), (0.009, 0.006))
        keys(high, u, 0.103, 5, 1, (0.024, 0), (0.019, 0.008))
        keys(high, u, 0.012, 9, 7, (0.0145, 0.0135), (0.011, 0.0095))
        for a, turn in ((-0.052, 0.3), (0.052, 2.0)):
            high.knob(u + a, -0.096, 0.007, 0.014, turn)
        keys(high, u, -0.090, 3, 2, (0.022, 0.012), (0.017, 0.008))
    # fuel, engines and propellers between the keyboards.
    face.block(0, 0, 0.126, 0.225, 0.004, "panel", corner=0.004)
    high = top(b, 0.008)
    b.label(0, 0.104, "FUEL CONTROL", 2.4)
    b.label(0, 0.052, "ENGINE CONTROL", 2.4)
    b.label(0, -0.012, "PROPELLER CONTROL", 2.4)
    for v in (0.060, -0.004):
        b.line([(-0.06, v), (0.06, v)], "white", 0.0005)
    high.switch(0, 0.082)
    for u in (-0.036, 0.036):
        high.button(u, 0.082, 0.015, 0.012)
        high.button(u * 1.25, 0.032, 0.015, 0.012)
        high.knob(u * 0.4, 0.034, 0.006, 0.011, u * 40)
        high.button(u, 0.010, 0.014, 0.011)
        high.button(u, -0.034, 0.020, 0.020, "bezel")
    high.button(0, 0.010, 0.014, 0.011)
    high.button(0, -0.036, 0.016, 0.013)
    high.block(0, -0.078, 0.088, 0.034, 0.003, "plastic", corner=0.003)
    high.knob(0, -0.080, 0.008, 0.016)
    # the two striped handles, one along and one across.
    for u, v, way in ((-0.069, 0.112, (0, 1)), (0.075, 0.118, (1, 0))):
        handle = Board(s, b.place(u, v, 0.03), up, (0.07, 0.07), 1.5)
        size = (0.052, 0.016) if way[0] else (0.016, 0.052)
        handle.plate(rounded(rect(0, 0, *size), 0.006), 0.007, "yellow", 0, 0.002)
        handle.stripes(0, 0, *size)
        handle.lathe(
            0, 0, [(0.0085, -0.03), (0.0085, 0.010), (0.006, 0.012)], "plastic", 12
        )
    quadrant(s)
    radios(s)


def quadrant(s):
    drum = Drum(s, (0, -0.915, -0.435), 0.185, (0.50, 0.40), 1.2)
    # the round lid, its two cheeks and the black slots for the levers.
    steps = [0.075 - 0.35 * k / 18 for k in range(19)]
    across = [-0.25 + 0.5 * k / 10 for k in range(11)]
    s.add(
        [drum.place(u, v) for v in steps for u in across],
        [
            (i * 11 + j, i * 11 + j + 1, i * 11 + j + 12, i * 11 + j + 11)[::-1]
            for i in range(18)
            for j in range(10)
        ],
        "panel",
        ink=[drum.texel(u, v) for v in steps for u in across],
    )
    for side in (-1, 1):
        rim = [drum.place(side * 0.25, v) for v in steps]
        hub = [Vector((side * 0.25, -1.10, -0.55)), Vector((side * 0.25, -1.10, -0.20))]
        s.add([hub[0], *rim, hub[1]], [tuple(range(21))[::side]], "panel")
    for u, a, c in (
        (-0.175, 0.03, -0.02),
        (-0.045, 0.045, -0.165),
        (0.035, 0.045, -0.165),
        (0.105, 0.05, -0.16),
        (0.150, 0.05, -0.16),
        (0.205, 0.055, -0.15),
    ):
        drum.patch(
            rounded(
                [(u - 0.0045, c), (u + 0.0045, c), (u + 0.0045, a), (u - 0.0045, a)],
                0.004,
            ),
            "black",
        )
    for u in (-0.215, -0.118, 0.07, 0.178):
        drum.line([(u, 0.07), (u, -0.27)], "black", 0.0009)
    for x in range(-24, 25, 6):
        drum.screw(x / 100, -0.20, 0.0034)
    for k, letter in enumerate("ELEVATOR TRIM"):
        drum.label(-0.236, 0.055 - k * 0.0135, letter, 7)
    for u, v, words, size in (
        (-0.005, 0.054, "POWER", 6), (-0.005, -0.045, "DISC", 5), (-0.005, -0.098, "MAX", 4.4), (-0.005, -0.112, "REV", 4.4), (0.128, 0.062, "PROP", 6),
        (0.128, 0.026, "MIN\n850", 4.4), (0.128, -0.028, "START &\nFEATHER", 4.4), (0.128, -0.148, "FUEL", 4.4), (0.236, 0.02, "0", 5),
        (0.236, -0.012, "5", 5), (0.236, -0.044, "10", 5), (0.236, -0.082, "15", 5), (0.236, -0.13, "35", 5), (-0.15, -0.028, "PARK", 4),
    ):  # fmt: skip
        drum.label(u, v, words, size)
    for u, v in ((-0.005, -0.053), (-0.005, -0.105), (0.128, -0.158), (0.128, 0.012)):
        drum.line([(u - 0.022, v), (u + 0.022, v)], "white", 0.0012)
    for u, words in ((-0.02, "FRICTION"), (0.115, "FRICTION")):
        end = drum.place(u, -0.247)
        s.rod([end, end + Vector((0, 0, 0.022))], 0.021, "panel", sides=20)
    handle(
        s,
        drum,
        (-0.045, 0.035),
        -0.02,
        0.085,
        "power",
        (("1", -0.032), ("2", 0.032)),
        0.0175,
        0.128,
    )
    handle(
        s,
        drum,
        (0.105, 0.150),
        -0.158,
        0.028,
        "room",
        (("1", -0.02), ("2", 0.02)),
        0.0165,
        0.082,
    )
    # the lock ahead of the power levers, the brake with its stripes, the white knob of the flaps.
    for u in (-0.062, 0.052):
        s.rod(
            [drum.place(u, 0.045, -0.02), drum.place(u, 0.05, 0.075)],
            0.006,
            "plastic",
            flat=0.5,
        )
    s.rod(
        [drum.place(-0.066, 0.05, 0.078), drum.place(0.056, 0.05, 0.078)],
        0.014,
        "plastic",
        sides=14,
    )
    s.rod(
        [drum.place(-0.175, 0.012, -0.01), drum.place(-0.175, 0.018, 0.045)],
        0.006,
        "plastic",
        flat=0.5,
    )
    brake = Board(
        s, drum.place(-0.182, 0.02, 0.052), (0, 0.55, -0.83), (0.085, 0.036), 1.5
    )
    brake.plate(rounded(rect(0, 0, 0.082, 0.03), 0.006), 0.011, "yellow", -0.011, 0.007)
    brake.stripes(0, 0, 0.085, 0.036)
    s.rod(
        [drum.place(0.205, 0.03, -0.02), drum.place(0.205, 0.034, 0.06)],
        0.005,
        "plastic",
        "flaps",
        flat=0.6,
    )
    s.pillow(
        drum.place(0.205, 0.036, 0.066),
        (0.019, 0.007, 0.012),
        "white",
        "flaps",
        0.5,
        5,
        12,
        5,
    )


def handle(s, drum, arms, v, reach, part, numbers, radius, width):
    """Two arms out of the drum and a round grip across them, with the numbers of the engines."""
    for u in arms:
        s.rod(
            [drum.place(u, v - 0.012, -0.07), drum.place(u, v, reach)],
            [0.011, 0.0075],
            "plastic",
            part,
            flat=0.32,
        )
    middle = sum(arms) / 2
    for side in (-1, 1):
        a, b = (drum.place(middle + side * u, v, reach) for u in (0.0015, width / 2))
        ways = (0, 0.06, 0.3, 0.34, 0.4, 0.44, 0.94, 1)
        s.rod(
            [a.lerp(b, t) for t in ways],
            [radius * r for r in (0.9, 1, 1, 0.93, 0.93, 1, 1, 0.9)],
            "plastic",
            part,
            14,
        )
    out = (drum.place(0, v, 1) - drum.place(0, v, 0)).normalized()
    # the numbers look at the eyes, not along the lever.
    out = (out + Vector((0, 0.1, 0.8))).normalized()
    b = Board(
        s,
        drum.place(middle, v, reach) + out * (radius - 0.003),
        Vector((1, 0, 0)).cross(out) * -1,
        (width, 0.034),
        2,
    )
    for words, u in numbers:
        b.block(u, 0, 0.02, 0.028, 0.0036, "plastic", corner=0.003, part=part)
        b.label(u, 0, words, 27)


def radios(s):
    b = Board(s, (0, -0.885, 0.005), (0, 0.10, -0.995), (0.56, 0.50), 1.2)
    b.plate(rounded(rect(0, 0, 0.56, 0.50), 0.02), 0.004, "panel", -0.31, 0.004)
    face = top(b, 0.004)
    names = ("VHF", "NAV", "ATC", "ADF")
    random.seed(8)
    for side in (-1, 1):
        u = side * 0.172
        face.block(u, 0.08, 0.196, 0.30, 0.006, "panel", corner=0.004)
        high = top(b, 0.010)
        high.screen(
            u, 0.158, 0.106, 0.108, (0.088, 0.09), "text", 0.004, "plastic", 0.004
        )
        for k in range(6):
            b.label(
                u - 0.02,
                0.196 - k * 0.0145,
                f"{118 + random.randrange(18)}.{random.randrange(0, 40) * 25:03d}",
                9,
            )
            b.label(
                u + 0.026,
                0.196 - k * 0.0145,
                f"{108 + random.randrange(10)}.{random.randrange(0, 20) * 5:02d}",
                9,
            )
        for a in (-1, 1):
            keys(high, u + a * 0.068, 0.194, 1, 4, (0, 0.023), (0.013, 0.008))
        keys(high, u, 0.083, 4, 3, (0.025, 0.0155), (0.019, 0.010))
        high.knob(u - 0.077, 0.078, 0.011, 0.020, 0.7)
        high.knob(u + 0.077, 0.074, 0.014, 0.026, 2.1)
        for k in range(3):
            for i in range(6):
                if k == 1 and i in (2, 3):
                    continue
                high.knob(
                    u + (i - 2.5) * 0.030,
                    0.027 - k * 0.029,
                    0.0058,
                    0.015,
                    random.random() * 6,
                )
        high.knob(u, -0.002, 0.0125, 0.021, 0.2)
        s.rod(
            [
                b.place(u - 0.05, -0.095, 0.0),
                b.place(u - 0.05, -0.095, 0.02),
                b.place(u + 0.05, -0.095, 0.02),
                b.place(u + 0.05, -0.095, 0),
            ],
            0.004,
            "metal",
        )
    face.block(0, 0.08, 0.138, 0.30, 0.004, "panel", corner=0.004)
    high = top(b, 0.008)
    b.label(0, 0.186, "TRIM", 5)
    for side in (-1, 1):
        high.lathe(
            side * 0.036,
            0.200,
            [(0.022, 0), (0.022, 0.004), (0.018, 0.004), (0.0175, 0.001)],
            "plastic",
            20,
        )
        b.line([(side * 0.036 - 0.012, 0.203), (side * 0.036, 0.200)], "white", 0.0014)
        for k in range(7):
            a = math.pi * k / 6
            b.line(
                [
                    (side * 0.036 + r * math.cos(a), 0.200 + r * math.sin(a))
                    for r in (0.0125, 0.0155)
                ],
                "white",
                0.0008,
            )
        high.knob(side * 0.045, 0.128, 0.0075, 0.018, side)
        high.knob(side * 0.045, 0.088, 0.0075, 0.018, 2 * side)
        high.knob(side * 0.045, -0.012, 0.0075, 0.018, -side)
    high.block(-0.036, 0.158, 0.026, 0.012, 0.008, "white")
    high.knob(0.036, 0.160, 0.011, 0.015, 1.57, "metal")
    b.label(-0.036, 0.146, "AILERON", 2.4)
    b.label(0.036, 0.144, "RUDDER", 2.4)
    keys(high, 0, 0.118, 3, 2, (0.019, 0.012), (0.016, 0.009))
    high.knob(0, 0.082, 0.0075, 0.018)
    b.label(-0.045, 0.066, "EFIS ATT/HDG\nSOURCE", 2.2)
    b.label(0.045, 0.066, "EFIS ADC\nSOURCE", 2.2)
    b.line([(-0.066, 0.052), (0.066, 0.052)], "black", 0.001)
    keys(high, 0, 0.032, 4, 1, (0.026, 0), (0.022, 0.008))
    high.knob(0, -0.012, 0.0075, 0.018)
    for u, words in ((-0.045, "GAIN"), (0, "RADAR"), (0.045, "TILT")):
        b.label(u, -0.030, words, 2.4)
    b.line([(-0.28, -0.11), (0.28, -0.11)], "black", 0.0012)


def overhead(s):
    """The board over the heads, the grips beside it and the row of warnings at its front."""
    b = Board(s, (0, 0.395, -0.245), (0, 0.17, 0.985), (0.62, 0.66), 1.1)
    b.plate(rounded(rect(0, 0, 0.62, 0.66), 0.012), 0.03, "panel", -0.10, 0.003)
    face, random.seed = top(b, 0.03), random.seed
    random.seed(21)
    titles = [
        ["DC CONTROL", "ENGINE 1", "ENGINE 2", "AC CONTROL"],
        ["ICE PROTECTION", "PFD ALTIMETER UNITS", "APU CONTROL", "AIR CONDITIONING"],
        ["WINDSHIELD", "EXTERIOR LIGHTS", "ENGINE START", "TEMP CONTROL"],
    ]
    for i in range(4):
        u = (i - 1.5) * 0.152
        for k in range(3):
            v = 0.215 - k * 0.212
            if k == 0 and i in (1, 2):
                # the handle that shuts off the fuel of a burning engine.
                b.stripes(u, v + 0.085, 0.144, 0.010)
                b.label(u, v + 0.066, titles[k][i], 5)
                s.rod(
                    [face.place(u, v + 0.04, 0), face.place(u, v + 0.035, 0.05)],
                    0.012,
                    "red",
                    flat=0.7,
                )
                face.block(
                    u, v + 0.005, 0.088, 0.036, 0.056, "red", 0.030, 0.006, 0.004
                )
                continue
            face.block(u, v, 0.148, 0.206, 0.003, "panel", corner=0.004)
            high = top(b, 0.033)
            b.label(u, v + 0.094, titles[k][i], 3.4)
            if (i + k) % 3 == 0:
                b.border(u, v + 0.058, 0.13, 0.05, "yellow", 0.003)
            for r, y in enumerate((0.066, 0.022, -0.024, -0.072)):
                n = (4, 3, 4, 5)[(r + i + k) % 4]
                for c in range(n):
                    a, kind = (c - (n - 1) / 2) * 0.128 / n, (r * 2 + i + k * 3) % 5
                    if kind in (0, 3):
                        high.switch(
                            u + a,
                            v + y,
                            random.random() > 0.4,
                            "red" if kind == 3 else "metal",
                        )
                    elif kind == 1:
                        high.knob(u + a, v + y, 0.0105, 0.018, random.random() * 6)
                    else:
                        high.button(u + a, v + y, 0.017, 0.012)
                    b.patch(
                        rect(
                            u + a,
                            v + y + 0.0175,
                            0.016 + 0.006 * random.random(),
                            0.0018,
                        ),
                        "white",
                    )
    # what is wrong, in amber and in red: every small window has its own words.
    alerts = Board(s, (0, 0.297, -0.612), (0, 0.985, 0.17), (0.43, 0.088), 2)
    alerts.plate(
        rounded(rect(0, 0, 0.43, 0.088), 0.005), 0.012, "plastic", -0.03, 0.003
    )
    warnings = """STALL SYST FAIL,FUELING ON,DC BUS,AC BUS,ANTI SKID,LDG GEAR INOP,PITCH TRIM,CHECK FIRE DET,ENG OIL PRESS,FUEL LOW,BLEED HOT,
        PROP DEICE,CABIN PRESS,SMOKE,STICK PUSHER,PARKING BRAKE,DC GEN,AC GEN HOT,INBD SPLR,OUTBD SPLR,ELEV FEEL,RUD CTRL,HYD FLUID HOT,
        FUEL FLTR,ENG FADEC,TOUCHED RUNWAY,DOORS,EMER LTS""".replace(
        "\n", ""
    ).split(
        ","
    )
    for n, words in enumerate(warnings):
        u, v = (n % 14 - 6.5) * 0.0295, 0.019 - n // 14 * 0.038
        top(alerts, 0.012).block(u, v, 0.0275, 0.036, 0.003, "alert", corner=0.001)
        alerts.label(u, v, "\n".join(words.split()), 3.6)
    for side in (-1, 1):
        a = side * 0.46
        s.rod(
            [
                (a, 0.400, -0.40),
                (a, 0.352, -0.395),
                (a + side * 0.012, 0.345, -0.38),
                (a + side * 0.085, 0.330, -0.24),
                (a + side * 0.09, 0.336, -0.225),
                (a + side * 0.09, 0.40, -0.215),
            ],
            0.0095,
            "plastic",
        )
        s.rod(
            [(side * 0.60, 0.46, -0.02), (side * 0.60, 0.395, -0.03)],
            [0.045, 0.040],
            "bezel",
            sides=20,
        )


def yokes(s):
    """A bar with two horns on a grey column. A pilot holds it at the outer horn and trims with the thumb."""
    placard = None
    for side, part in ((-1, "yoke left"), (1, "yoke right")):
        x = side * SEAT
        up = Vector((0, 0.96, -0.28)).normalized()
        b = Board(s, (x, HUB, -0.505), up, (0.4, 0.3), 0.02)
        s.pillow(
            b.place(0, 0, 0), (0.05, 0.034, 0.026), "plastic", part, -0.28, 4, 16, 7
        )
        for horn in (-1, 1):
            path = [
                (0.0, -0.004, 0.0),
                (0.06, -0.008, 0.0),
                (0.118, -0.004, 0.001),
                (0.152, 0.012, 0.002),
                (0.172, 0.044, 0.003),
                (0.178, 0.085, 0.005),
                (0.171, 0.125, 0.009),
                (0.160, 0.158, 0.014),
                (0.153, 0.180, 0.018),
            ]
            thick = [
                0.021,
                0.021,
                0.0205,
                0.0195,
                0.0175,
                0.0165,
                0.0165,
                0.0185,
                0.0205,
            ]
            s.rod(
                [b.place(horn * u, v, w) for u, v, w in path],
                thick,
                "plastic",
                part,
                12,
                0.78,
                across=(0, 0, 1),
            )
            tip = b.place(horn * 0.151, 0.190, 0.021)
            s.pillow(tip, (0.0195, 0.013, 0.0185), "plastic", part, -0.5, 3, 12, 6)
            s.rod(
                [tip + Vector((0, 0.004, 0.010)), tip + Vector((0, 0.010, 0.022))],
                [0.007, 0.0055],
                "metal" if horn == side else "red",
                part,
                10,
            )
            s.rod(
                [
                    b.place(horn * 0.1575, 0.150, 0.02),
                    b.place(horn * 0.1575, 0.152, 0.034),
                ],
                [0.0055, 0.0045],
                "red" if horn == side else "bezel",
                part,
                8,
            )
        s.rod([b.place(0, 0, -0.01), b.place(0, 0.0, -0.085)], 0.022, "metal", part, 14)
        # the round badge in the middle, and the column down to the floor.
        b.lathe(
            0, 0, [(0.021, 0.02), (0.021, 0.0285), (0.018, 0.0295)], "bezel", 20, part
        )
        column = Board(s, (x, -0.80, -0.60), (0, 1, 0), (0.11, 0.6), 1, share=placard)
        column.block(0, -0.075, 0.10, 0.57, 0.03, "bezel", -0.05, 0.012, 0.004, 2)
        column.block(0, 0.05, 0.072, 0.052, 0.0306, "yellow", 0.029, 0.001, 0.0002)
        if placard is None:
            column.label(
                0,
                0.05,
                "CAUTION - SEAT MUST\nBE OCCUPIED BEFORE\nMAKING ADJUSTMENTS",
                5.4,
                "black",
            )
        placard = column
        s.pillow(
            (x + 0.005, -0.905, -0.545),
            (0.027, 0.042, 0.017),
            "plastic",
            square=3.4,
            around=14,
            up=6,
        )


def seats(s):
    for side in (-1, 1):
        x = side * SEAT
        s.pillow(
            (x, -0.725, 0.075),
            (0.225, 0.062, 0.245),
            "fleece",
            turn=0.07,
            square=3.2,
            around=28,
            up=10,
        )
        s.pillow(
            (x, -0.80, 0.10), (0.235, 0.045, 0.25), "liner", square=6, around=20, up=6
        )
        s.pillow(
            (x, -0.36, 0.385),
            (0.215, 0.345, 0.060),
            "fleece",
            turn=0.20,
            square=3.4,
            around=28,
            up=12,
        )
        s.pillow(
            (x, -0.37, 0.435),
            (0.235, 0.375, 0.052),
            "liner",
            turn=0.20,
            square=5,
            around=24,
            up=10,
        )
        s.pillow(
            (x, 0.075, 0.445),
            (0.135, 0.098, 0.045),
            "leather",
            turn=0.12,
            square=3,
            around=32,
            up=14,
        )
        for a in (-0.06, 0.06):
            s.rod([(x + a, -0.08, 0.45), (x + a, 0.03, 0.455)], 0.007, "metal")
        for a in (-1, 1):
            s.pillow(
                (x + a * 0.262, -0.50, 0.115),
                (0.030, 0.026, 0.185),
                "leather",
                square=4,
                around=16,
                up=7,
            )
            s.rod(
                [(x + a * 0.262, -0.52, 0.27), (x + a * 0.255, -0.62, 0.33)],
                0.018,
                "frame",
            )
            # the belts over the shoulders and across the lap.
            s.rod(
                [
                    (x + a * 0.075, 0.0, 0.40),
                    (x + a * 0.085, -0.10, 0.352),
                    (x + a * 0.075, -0.40, 0.300),
                    (x + a * 0.045, -0.62, 0.262),
                ],
                0.020,
                "soft",
                flat=0.11,
                across=(0, 0, 1),
                sides=6,
            )
            s.rod(
                [
                    (x + a * 0.23, -0.72, 0.30),
                    (x + a * 0.13, -0.655, 0.20),
                    (x + a * 0.03, -0.652, 0.10),
                ],
                0.022,
                "soft",
                flat=0.12,
                across=(0, 1, 0),
                sides=6,
            )
        s.pillow(
            (x, -0.65, 0.09), (0.03, 0.012, 0.03), "metal", square=4, around=12, up=5
        )
        s.pillow(
            (x, -0.99, 0.12), (0.16, 0.19, 0.19), "frame", square=7, around=16, up=5
        )


def sides(s):
    """What stands at the walls: consoles, the wheel that steers the nose gear, a door."""
    for side in (-1, 1):
        b = Board(
            s,
            (side * 0.90, -0.585, -0.13),
            (0, 0, -1),
            (0.25, 1.25),
            0.05,
            right=(1, 0, 0),
        )
        b.plate(rounded(rect(0, 0, 0.25, 1.24), 0.03), 0.0, "panel", -0.6, 0.012)
        for v, long in ((0.36, 0.26), (0.05, 0.22), (-0.28, 0.32)):
            b.block(side * 0.01, v, 0.17, long, 0.008, "panel", corner=0.01, steps=2)
            for n in range(6):
                spot = (
                    side * 0.01 - 0.055 + 0.055 * (n % 3),
                    v + (0.05 if n > 2 else -0.03),
                )
                (b.knob if (n + int(v * 100)) % 2 else b.switch)(*spot)
        s.rod(
            [(side * 0.885, -0.585, -0.60), (side * 0.885, -0.535, -0.595)],
            [0.034, 0.030],
            "bezel",
            sides=20,
        )
        s.rod(
            [(side * 0.885, -0.54, -0.60), (side * 0.885, -0.52, -0.595)],
            [0.046, 0.043],
            "plastic",
            sides=20,
        )
        # a gooseneck lamp and the book beside each seat.
        s.rod(
            [
                (side * 0.97, -0.57, -0.45),
                (side * 0.965, -0.47, -0.46),
                (side * 0.93, -0.42, -0.45),
                (side * 0.89, -0.425, -0.44),
            ],
            [0.006, 0.006, 0.006, 0.014],
            "plastic",
        )
        s.pillow(
            (side * 0.90, -0.555, 0.30),
            (0.09, 0.018, 0.13),
            "plastic",
            square=9,
            around=16,
            up=5,
        )
    door = Board(s, (0, -0.33, 0.93), (0, 1, 0), (0.62, 1.66), 0.05, right=(-1, 0, 0))
    door.block(0, 0, 0.60, 1.64, 0.012, "liner", 0, 0.03, 0.006, 3)
    door.block(0, 0.45, 0.10, 0.03, 0.03, "metal", 0.01, 0.01, 0.004, 2)
    door.knob(0.24, -0.05, 0.022, 0.05)


def middle_post(s):
    """The post between the windows, with the compass and the three balls that show where to sit."""
    out = SCREEN[1].copy()
    out.x = 0
    out.normalize()
    low, high = on(SCREEN, x=0, y=-0.37), on(SCREEN, x=0, y=0.36)
    b = Board(s, (low + high) / 2, high - low, (0.09, 0.95), 0.1)
    b.plate(rect(0, 0, 0.074, (high - low).length), 0.055, "frame", -0.02, 0.016)
    for k in range(7):
        top(b, 0.055).screw(0, -0.40 + k * 0.12, 0.004)
    face = top(b, 0.055)
    spot = face.place(0, 0.265)
    s.pillow(
        spot + Vector((0, 0, 0.02)),
        (0.030, 0.030, 0.034),
        "plastic",
        square=3,
        around=16,
        up=8,
    )
    face.block(0, 0.195, 0.05, 0.05, 0.02, "plastic", corner=0.01, steps=2)
    bar = face.place(0, 0.135, 0.014)
    s.rod(
        [bar - Vector((0.05, 0, 0)), bar + Vector((0.05, 0, 0))],
        0.0028,
        "metal",
        sides=6,
    )
    for a, finish in ((-0.05, "white"), (0, "plastic"), (0.05, "white")):
        s.pillow(
            bar + Vector((a, 0, 0.004)),
            (0.0085, 0.0085, 0.0085),
            finish,
            square=2,
            around=12,
            up=8,
        )


def wipers(s):
    """One blade for each front window. It rests beside the middle post, outside of the glass."""
    for side, part in ((-1, "wiper left"), (1, "wiper right")):
        foot = on(SCREEN, x=0.10, y=-0.36)
        tip = on(SCREEN, x=0.105, y=0.10)
        lift = SCREEN[1]
        foot, tip = foot + lift * GLASS, tip + lift * GLASS
        flip = lambda p: Vector((side * p.x, p.y, p.z))
        s.rod(
            [flip(foot + lift * 0.02), flip(foot.lerp(tip, 0.6) + lift * 0.035)],
            [0.008, 0.005],
            "plastic",
            part,
            6,
        )
        s.rod(
            [
                flip(foot.lerp(tip, t) + lift * h)
                for t, h in ((0.22, 0.012), (0.6, 0.02), (1.0, 0.012))
            ],
            [0.005, 0.007, 0.005],
            "plastic",
            part,
            6,
        )


def furnish():
    s = Shape()
    glareshield(s)
    strip(s)
    instruments(s)
    pedestal(s)
    overhead(s)
    yokes(s)
    seats(s)
    sides(s)
    middle_post(s)
    wipers(s)
    return s


def pivots():
    """A point and the axis through it for each of the PARTS. The gear lever turns behind its board."""
    quadrant_rod, shaft = (
        Vector((0, -0.915, -0.435)),
        Vector((0, 0.28, 0.96)).normalized(),
    )
    foot = on(SCREEN, x=0.10, y=-0.36)
    out = SCREEN[1]
    return [
        (Vector(), Vector((1, 0, 0))),
        (Vector((-SEAT, HUB, -0.505)), shaft),
        (Vector((SEAT, HUB, -0.505)), shaft),
        (quadrant_rod, Vector((1, 0, 0))),
        (quadrant_rod, Vector((1, 0, 0))),
        (Vector((0.166, -0.44, -0.90)), Vector((1, 0, 0))),
        (Vector((-foot.x, foot.y, foot.z)), Vector((-out.x, out.y, out.z))),
        (foot, out),
    ]
