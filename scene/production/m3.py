"""2021 BMW M3 saloon (G80). Dimensions in metres, rear axle first."""

from math import cos, pi, sin, tau

from cars import Model
from coachwork import Profile, Shell, clamp
from geometry import (
    BLACK,
    CARBON,
    STEEL,
    WHITE,
    V,
    X,
    Y,
    Z,
    mix,
    refine,
    samples,
    spline,
)
from lettering import lettering

spec = Model(
    "avenue",
    "bmw-m3.glb",
    (-1.320, 1.537),
    (0.8025, 0.8085),
    (0.285, 0.275),
    0.340,
    (0, 0.746, -2.383),
    (0.008, 0.234, 0.184),
)

# each section holds longitudinal station, half breadth, shoulder and deck height.
profile = Profile(
    [
        (-2.352, 0.808, 0.919, 1.022),
        (-2.185, 0.889, 0.945, 1.038),
        (-1.949, 0.932, 0.972, 1.047),
        (-1.519, 0.945, 0.966, 1.036),
        (-1.242, 0.944, 0.947, 1.024),
        (-0.864, 0.918, 0.934, 1.021),
        (-0.410, 0.891, 0.904, 1.014),
        (0.395, 0.890, 0.886, 1.006),
        (0.953, 0.901, 0.862, 0.992),
        (1.193, 0.926, 0.849, 0.981),
        (1.527, 0.945, 0.828, 0.951),
        (1.849, 0.928, 0.795, 0.914),
        (2.101, 0.894, 0.763, 0.855),
        (2.277, 0.845, 0.731, 0.779),
        (2.351, 0.814, 0.695, 0.751),
    ],
    sill=0.164,
    bow=(0.149, 0.187),
    cowl=(-1.942, 0.983, 0.798),
    roof=(-1.012, 0.290, 0.595),
    height=1.433,
    arch=0.382,
    power=1,
)


class Saloon(Shell):
    def __init__(self, model, mobile, traffic):
        super().__init__(model, mobile or traffic, traffic)
        self.shape = profile
        self.ends = (profile.sections[0][0], profile.sections[-1][0])

    def hood(self, z, u):
        pt = super().hood(z, u)
        # the two forward creases fan out from the narrow centre of the grille.
        if z > 0.84:
            strength = clamp((z - 0.84) * 2.6) * clamp((2.351 - z) * 8)
            ridge = 0.108 + 0.173 * (2.351 - z)
            pt.y += strength * (
                0.029 * max(0, 1 - abs(abs(u) - ridge) * 7)
                - 0.020 * max(0, 1 - abs(abs(u) - ridge - 0.159) * 6.5)
            )
        return pt

    def flank(self, z, y, off=0):
        pt = super().flank(z, y, off)
        # sculpt the rear quarters down into the shoulder of the bumper.
        if z < -1.78:
            t = clamp((-1.78 - z) / 0.572)
            pt.z += t * (
                0.095 * clamp((0.475 - y) * 3.1) ** 2
                - 0.032 * max(0, 1 - abs(y - 0.495) * 7)
            )
        return pt

    def face(self, front, u, y, lift=0):
        pt = super().face(front, u, y, lift)
        # crease across the boot below the plate and return into the bumper.
        if not front:
            bulge = max(0, 1 - abs(y - 0.486) * 6)
            pt.z += (
                u * u * (self.flank(self.ends[0], y).z - self.depth(self.ends[0], 1))
            )
            pt.z -= (1 - u * u) * bulge * 0.039
        return pt

    def kidneys(self, p):
        trim = p["Trim"]
        front = self.face
        # horizontal sections through one kidney, from the narrow lower lip up.
        aperture = [
            (0.240, 0.093, 0.198),
            (0.250, 0.047, 0.251),
            (0.278, 0.026, 0.279),
            (0.428, 0.020, 0.371),
            (0.526, 0.020, 0.397),
            (0.595, 0.024, 0.383),
            (0.670, 0.042, 0.352),
            (0.695, 0.075, 0.321),
            (0.701, 0.140, 0.269),
        ]
        rows = refine(aperture, self.count(3, 2, 1))
        trim.grid(
            [[front(True, u, y, 0.017) for u in (a, b)] for y, a, b in rows],
            Z,
            0x07090D,
        )
        outline = [(a, y) for y, a, _ in rows] + [(b, y) for y, _, b in reversed(rows)]
        if self.traffic:
            trim.grid(
                [
                    [
                        front(True, u, y, 0.020),
                        front(True, 0.2 + 1.090 * (u - 0.2), y, 0.021),
                    ]
                    for u, y in outline + outline[:1]
                ],
                Z,
                0x20232B,
            )
        else:
            path = [front(True, u, y, 0.021) for u, y in outline + outline[:1]]
            trim.tube(path, 0.018, 0x161A20, self.count(8, 6, 0), axis=Z)
            p["Metal"].tube([pt + 0.017 * Z for pt in path], 0.003, 0x59616A, 4, axis=Z)
        for y in samples(0.277, 0.663, self.count(9, 9, 5)):
            a, b = spline(aperture, y)
            bar = (
                [(0, 0.031), (0.008, 0.023)]
                if self.traffic
                else [
                    (-0.006, 0.013),
                    (0, 0.032),
                    (0.005, 0.032),
                    (0.009, 0.017),
                ]
            )
            trim.grid(
                [[front(True, u, y + dy, d) for u in (a, b)] for dy, d in bar],
                Z,
                0x434852 if self.traffic else 0x272D36,
            )
        # lower intercooler apertures and outboard air curtains.
        intake = [
            (0.230, 0.331, 0.592),
            (0.246, 0.298, 0.691),
            (0.278, 0.326, 0.764),
            (0.324, 0.355, 0.752),
            (0.424, 0.415, 0.677),
        ]
        trim.grid(
            [
                [front(True, u, y, 0.021) for u in samples(a, b, self.count(7, 4, 2))]
                for y, a, b in intake
            ],
            Z,
            BLACK,
        )
        if not self.traffic:
            for y in samples(0.268, 0.407, 5):
                a, b = spline(intake, y)
                trim.tube(
                    [
                        front(True, u, y, 0.025)
                        for u in samples(a + 0.015, b - 0.017, 5)
                    ],
                    0.005,
                    0x242931,
                    4,
                )
            # fold the bodywork back from each intake into the air curtain.
            p["Paint"].grid(
                [
                    [
                        front(True, u, y, d)
                        for u, d in [
                            (edge, 0.006),
                            (edge + 0.014, depth),
                            (0.859, depth * 0.56),
                            (0.922, 0.002),
                        ]
                    ]
                    for y, edge, depth in [
                        (0.200, 0.608, 0.024),
                        (0.240, 0.724, 0.038),
                        (0.280, 0.772, 0.042),
                        (0.332, 0.746, 0.042),
                        (0.427, 0.653, 0.037),
                        (0.539, 0.586, 0.004),
                    ]
                ],
                Z,
            )
        trim.grid(
            [
                [front(True, u, y, 0.016) for u in (a, b)]
                for y, a, b in [
                    (0.203, 0.948, 0.971),
                    (0.416, 0.905, 0.969),
                    (0.505, 0.926, 0.952),
                ]
            ],
            Z,
            BLACK,
        )
        # wrap the lower splitter towards the wheel opening.
        lip = [
            front(True, u, 0.184 + 0.020 * u**6, 0.041)
            for u in samples(0, 1, self.count(16, 9, 4))
        ]
        lip += [self.flank(1.953, 0.182, 0.009)]
        trim.grid(
            [
                [pt + delta for pt in lip]
                for delta in [V((0, 0.010, -0.065)), V(), -0.030 * Y]
            ],
            Z,
            CARBON,
            smooth=False,
        )

    def lamp(self, p, front):
        # one continuous lens round the corner. beyond the bumper the coordinate
        # increases along the fender instead of across the face.
        direction = 1 if front else -1

        def lens(u, y, d):
            edge = d * clamp((u - 0.918) * 12) * 0.61
            if u <= 1:
                return self.face(front, u, y, d) + edge * X
            z = self.ends[front] - direction * (u - 1)
            t = clamp((u - 1) * 13)
            return self.flank(z, y, edge) + (1 - t) * d * direction * Z

        if front:
            shape = [
                (0.444, 0.649, 0.675),
                (0.482, 0.618, 0.688),
                (0.554, 0.604, 0.700),
                (0.800, 0.617, 0.731),
                (0.932, 0.632, 0.741),
                (1, 0.645, 0.742),
                (1.168, 0.661, 0.764),
                (1.264, 0.692, 0.764),
                (1.373, 0.740, 0.750),
            ]
        else:
            shape = [
                (0.272, 0.778, 0.854),
                (0.312, 0.766, 0.877),
                (0.712, 0.757, 0.900),
                (0.883, 0.767, 0.914),
                (1.0, 0.800, 0.925),
                (1.164, 0.832, 0.933),
                (1.246, 0.875, 0.928),
                (1.322, 0.911, 0.921),
            ]
        facing = direction * Z + X
        trim = p["Trim"]
        trim.grid(
            [
                [lens(u, y, 0.013) for y in (a, b)]
                for u, a, b in refine(shape, self.count(4, 2, 1))
            ],
            facing,
            0x101621 if front else 0x330B12,
        )
        if not self.traffic:
            for lo, hi, colour in [
                (0.12, 0.87, 0x242D39 if front else 0x71111B),
                (0.75, 0.88, 0x566272 if front else 0x545662),
            ]:
                trim.grid(
                    [
                        [lens(u, mix(a, b, t), 0.017 + lo * 0.006) for t in (lo, hi)]
                        for u, a, b in refine(shape, 2)
                    ],
                    facing,
                    colour,
                )
        if front:
            if not self.traffic:
                # reflective fin inside the outboard corner of the headlamp.
                p["Metal"].grid(
                    [
                        [lens(u, a, 0.024), lens(u, b, 0.024)]
                        for u, a, b in [
                            (0.941, 0.674, 0.694),
                            (0.983, 0.656, 0.721),
                            (1.092, 0.671, 0.733),
                            (1.174, 0.691, 0.735),
                            (1.232, 0.708, 0.721),
                        ]
                    ],
                    facing,
                    0x4D586C,
                )
            for u in (0.638, 0.849):
                y = spline(shape, u)[0] + 0.027
                if not self.traffic:
                    for r, d, tint in [
                        (0.033, 0.026, STEEL),
                        (0.027, 0.029, 0x152137),
                        (0.015, 0.032, 0x758CAB),
                    ]:
                        p["Metal"].polygon(
                            [
                                lens(u + r * cos(a), y + 0.024 + r * sin(a), d)
                                for a in samples(0, tau, 12)[:-1]
                            ],
                            Z,
                            tint,
                        )
                    p["Metal"].tube(
                        [
                            lens(u + du, y + dy, 0.030)
                            for du, dy in [
                                (-0.052, 0.037),
                                (-0.030, 0.066),
                                (0.032, 0.066),
                            ]
                        ],
                        0.005,
                        0x247BD3,
                        5,
                    )
                # laserlight's paired hexagonal lower outlines.
                led = [
                    (-0.091, 0.029),
                    (-0.054, 0),
                    (0.040, 0),
                    (0.080, 0.040),
                    (0.060, 0.064),
                ]
                p["Headlight"].grid(
                    [
                        [
                            lens(u + du - h * du * 8, y + dy + h, 0.033)
                            for h in (-0.006, 0.008)
                        ]
                        for du, dy in led
                    ],
                    facing,
                )
        else:
            red = [
                (0.288, 0.793, 0.817),
                (0.717, 0.787, 0.814),
                (0.830, 0.796, 0.831),
                (0.913, 0.806, 0.863),
                (0.962, 0.826, 0.898),
                (1, 0.842, 0.900),
                (1.144, 0.851, 0.911),
                (1.232, 0.896, 0.917),
            ]
            p["Brakelight"].grid(
                [
                    [lens(u, y, 0.029) for y in (a, b)]
                    for u, a, b in refine(red, self.count(4, 2, 1))
                ],
                facing,
            )
            if not self.traffic:
                p["Metal"].grid(
                    [
                        [lens(u, y, 0.024) for y in (a, b)]
                        for u, a, b in [
                            (0.311, 0.837, 0.858),
                            (0.598, 0.845, 0.871),
                            (0.826, 0.854, 0.880),
                            (0.886, 0.881, 0.887),
                        ]
                    ],
                    -Z,
                    0x70737B,
                )
                trim.tube(
                    [lens(0.662, y, 0.030) for y in [0.758, 0.900]], 0.005, BLACK, 5
                )

    def rear(self, p):
        trim = p["Trim"]

        # round the outer shoulders into a dark diffuser beneath the bumper.
        def back(u, y, d):
            return self.face(False, u, y, d)

        tray = [
            (0, 0.167, 0.391),
            (0.42, 0.156, 0.388),
            (0.685, 0.181, 0.368),
            (0.735, 0.202, 0.349),
            (0.818, 0.231, 0.241),
        ]
        rows = refine(tray, self.count(5, 2, 1))
        trim.grid(
            [
                [back(u, a, 0.024), back(u, b, 0.030), back(u, b + 0.023, 0.003)]
                for u, a, b in rows
            ],
            -Z,
            CARBON,
        )
        trim.grid(
            [
                [back(u, y, 0.039) for y in (0.162, 0.339)]
                for u in [0.274, 0.520, 0.674]
            ],
            -Z,
            BLACK,
        )
        # annular stainless tips with a recessed, blackened inner pipe.
        angles = samples(0, tau, self.count(24, 14, 7))[:-1]

        def ring(x, z, radius):
            return [(x + radius * cos(a), 0.242 + radius * sin(a), z) for a in angles]

        for x in [0.302, 0.421]:
            tip = ring(x, -2.398, 0.053)
            throat = ring(x, -2.398, 0.043)
            inset = ring(x, -2.387, 0.041)
            if not self.traffic:
                p["Metal"].grid(
                    [ring(x, -2.333, 0.051), tip], colour=0x77818B, wrap=True, flip=True
                )
                trim.grid([throat, inset], colour=0x07090B, wrap=True, flip=True)
            metal = trim if self.traffic else p["Metal"]
            metal.grid([tip, throat], colour=0xD2D4D6, wrap=True, flip=True)
            trim.polygon(throat if self.traffic else inset, -Z, BLACK)
        # small body-colour lip spoiler on the tail edge.
        lip = [
            self.hood(self.ends[0], u) for u in samples(0, 0.93, self.count(16, 8, 4))
        ]
        p["Paint"].grid(
            [
                [pt + V((0, dy, dz)) for pt in lip]
                for dy, dz in [
                    (0.009, 0.103),
                    (0.036, -0.018),
                    (0.016, -0.022),
                    (-0.003, 0),
                ]
            ],
            Y,
        )
        if self.traffic:
            return
        for u in [0.074, 0.257, 0.687]:
            trim.box(back(u, 0.241, 0.028), (0.018, 0.197, 0.055), 0x20242C, 0.121)
        trim.tube(
            [back(u, 0.339, 0.045) for u in samples(0.275, 0.651, 7)], 0.009, BLACK
        )
        trim.grid(
            [
                [back(u, y, 0.013) for u in (a, b)]
                for y, a, b in [
                    (0.297, 0.890, 0.914),
                    (0.510, 0.917, 0.955),
                    (0.559, 0.928, 0.950),
                ]
            ],
            -Z,
            0x98141A,
        )
        # trunk lid shut line.
        trim.tube(
            [
                back(u, y, 0.005)
                for u, y in [
                    (0, 0.602),
                    (0.414, 0.603),
                    (0.552, 0.611),
                    (0.593, 0.630),
                    (0.623, 0.659),
                    (0.658, 0.763),
                    (0.659, 0.894),
                    (0.677, 0.996),
                ]
            ],
            0.003,
            0x27282C,
            4,
        )

    def doors(self, p):
        trim, paint = p["Trim"], p["Paint"]
        # swept mirror stalk enters the bottom of the black window surround.
        stem = self.canopy(0.911, 0.152, 1)
        trim.tube(
            [stem - 0.019 * X, (0.863, 0.990, 0.564), (0.928, 1.007, 0.537)],
            0.023,
            CARBON,
            self.count(8, 6, 4),
        )
        if self.traffic:
            trim.polygon(
                [
                    self.flank(z, y, 0.015)
                    for z, y in [
                        (1.021, 0.600),
                        (1.082, 0.681),
                        (0.905, 0.819),
                        (0.875, 0.805),
                    ]
                ],
                X,
                BLACK,
            )
            trim.loft(
                [
                    (0.446, 0.098, 0.989, 1.097, 0.929),
                    (0.598, 0.088, 1.003, 1.085, 0.910),
                ],
                CARBON,
                sides=6,
                power=0.65,
            )
            for z in (-1.014, 0.005):
                y = self.section(z)[1] - 0.074
                trim.box(self.flank(z, y, 0.012), (0.021, 0.029, 0.179), CARBON)
            return
        for material, low, high, tint in [
            (trim, 0.974, 1.025, CARBON),
            (paint, 1.021, 1.105, WHITE),
        ]:
            material.loft(
                [
                    (0.446, 0.099, low, high, 0.926),
                    (0.525, 0.109, low - 0.001, high + 0.004, 0.926),
                    (0.595, 0.089, low + 0.007, high - 0.007, 0.908),
                    (0.623, 0.056, low + 0.016, high - 0.015, 0.889),
                ],
                tint,
                power=0.59,
                sides=self.count(14, 10, 0),
            )
        p["Metal"].loft(
            [(0.441, 0.091, 0.988, 1.090, 0.926), (0.446, 0.092, 0.984, 1.092, 0.926)],
            0x657782,
            power=0.61,
            sides=12,
        )
        paint.tube(
            [(0.886, 1.075, 0.549), (0.819, 1.088, 0.585), (0.778, 1.104, 0.596)],
            (0.011, 0.021),
            WHITE,
            6,
        )
        # the opening in the wing runs back into the front door shut line.
        gill = [
            (0.600, 1.021, 1.028),
            (0.681, 0.953, 1.082),
            (0.729, 0.918, 1.047),
            (0.803, 0.882, 0.951),
            (0.819, 0.865, 0.905),
        ]
        trim.grid(
            [[self.flank(z, y, 0.012) for z in (a, b)] for y, a, b in gill], X, BLACK
        )
        for y in [0.689, 0.720]:
            a, b = spline(gill, y)
            p["Metal"].tube([self.flank(z, y, 0.018) for z in [a, b]], 0.005, STEEL, 5)

        def seam(points):
            trim.tube(points, 0.003, 0x26272B, 4)

        for path in [
            [(0.278, 0.846), (0.573, 0.874), (0.809, 0.876), (0.869, 0.853)],
            [(0.278, -0.111), (0.489, -0.113), (0.806, -0.165), (0.907, -0.166)],
            [
                (0.278, -0.727),
                (0.325, -0.858),
                (0.651, -1.051),
                (0.842, -1.235),
                (0.951, -1.295),
            ],
        ]:
            seam(
                [self.flank(z, y, 0.004) for y, z in refine(path, self.count(6, 3, 0))]
            )
        seam(
            [
                self.flank(z, 0.278, 0.004)
                for z in samples(-0.727, 0.846, self.count(20, 9, 0))
            ]
        )
        for z in (-1.014, 0.005):
            y = self.section(z)[1] - 0.074
            for part, off, r, tint in [
                (trim, 0.005, 0.022, 0x32373A),
                (paint, 0.021, 0.016, WHITE),
            ]:
                part.tube(
                    [
                        self.flank(z + d, y, off * t)
                        for d, t in [
                            (-0.098, 0),
                            (-0.078, 1),
                            (0.067, 1),
                            (0.097, 0),
                        ]
                    ],
                    r,
                    tint,
                    7,
                    caps=True,
                )
        seam(
            [
                self.hood(mix(0.893, 2.345, t), mix(0.793, 0.598, t)) + 0.005 * Y
                for t in samples(0, 1, self.count(22, 16, 0))
            ]
        )

    def glasshouse(self, p):
        paint, trim, glass = p["Paint"], p["Trim"], p["Glass"]
        tint = 0x192432
        # height, rear edge of the glass, b-pillar and a-pillar.
        # the lower rear corner turns forward into the hofmeister kink.
        stations = [
            (0.000, 0.197, 0.618, 0.912),
            (0.124, 0.184, 0.612, 0.919),
            (0.169, 0.165, 0.609, 0.929),
            (0.279, 0.126, 0.601, 0.941),
            (0.378, 0.108, 0.596, 0.946),
            (0.482, 0.107, 0.591, 0.948),
            (0.694, 0.125, 0.583, 0.945),
            (0.871, 0.180, 0.579, 0.924),
            (0.920, 0.223, 0.579, 0.904),
            (1.000, 0.292, 0.578, 0.855),
        ]
        if self.traffic:
            stations = [stations[i] for i in [0, 2, 4, 8, 9]]
        # carry the same rail around both screens and the carbon roof.
        span = [-1] + samples(-0.912, 0.912, self.count(16, 10, 4)) + [1]
        for front, normal in [(0, -Z), (1, Z)]:
            screen = [[self.canopy(front, t, u) for u in span] for t, *_ in stations]
            trim.grid(screen[:2], normal, CARBON)
            glass.grid(screen[1:-1], normal, tint)
            trim.grid(screen[-2:], normal, CARBON)
        roof = [
            [self.canopy(s, 1, u) for u in span]
            for s in samples(0, 1, self.count(12, 8, 4))
        ]
        trim.grid([row[1:-1] for row in roof], Y, CARBON)
        with p.pair():
            paint.grid([row[-2:] for row in roof], Y)
            # every edge meets at the same point, including the corners
            # where the quarter glass curves into the rear door.
            sections = [
                (paint, WHITE, 3),
                (trim, BLACK, 1),
                (glass, tint, 10),
                (trim, BLACK, 1),
                (glass, tint, 9),
                (trim, BLACK, 1),
                (paint, WHITE, 2),
            ]
            rows = [[] for _ in sections]
            for t, rear, pillar, front in stations:
                cuts = [
                    0,
                    rear - 0.012,
                    rear,
                    pillar - 0.026,
                    pillar + 0.026,
                    front,
                    front + 0.011,
                    1,
                ]
                for i, (_, _, steps) in enumerate(sections):
                    n = self.count(steps, (steps + 1) // 2, max(1, steps // 4))
                    rows[i].append(
                        [self.canopy(s, t, 1) for s in samples(cuts[i], cuts[i + 1], n)]
                    )
            for (part, colour, _), surface in zip(sections, rows):
                paint.grid(surface[:2], X)
                paint.grid(surface[-2:], X)
                if self.traffic:
                    part.grid(surface[1:-1], X, colour)
                else:
                    frame = paint if part is paint else trim
                    frame_colour = WHITE if frame is paint else BLACK
                    frame.grid(surface[1:3], X, frame_colour)
                    frame.grid(surface[-3:-1], X, frame_colour)
                    part.grid(surface[2:-2], X, colour)
            if not self.traffic:
                quarter = []
                for t in samples(0.132, 0.725, 6):
                    rear = self.canopy(0, t, 1).z
                    depth = self.canopy(1, t, 1).z - rear
                    quarter.append(self.canopy((-1.027 - rear) / depth, t, 1, 0.006))
                trim.tube(quarter, 0.009, BLACK, 5)
                trim.tube([row[-2] for row in roof], 0.006, BLACK, 4)
                for side in (0, -1):
                    trim.tube([row[side] for row in rows[side]], 0.007, CARBON, 5)
        # antenna fin and high-level stop bar.
        if not self.traffic:
            paint.loft(
                [
                    (-1.074, 0.014, 1.371, 1.390),
                    (-0.990, 0.035, 1.377, 1.433),
                    (-0.948, 0.039, 1.384, 1.433),
                    (-0.848, 0.017, 1.404, 1.422),
                ],
                sides=12,
            )
            p["Brakelight"].grid(
                [
                    [self.canopy(0, t, u, 0.008) for u in samples(-0.27, 0.27, 7)]
                    for t in (0.924, 0.947)
                ],
                -Z,
            )
            if not self.mobile:
                for a, b in [(-0.911, -0.085), (-0.032, 0.849)]:
                    trim.tube(
                        [
                            self.canopy(1, 0.185 + 0.016 * t, mix(a, b, t), 0.009)
                            for t in samples(0, 1, 10)
                        ],
                        0.009,
                        BLACK,
                        5,
                    )

    def cockpit(self, p):
        super().cockpit(p)
        # kyalami leather over the bolsters, leaving the centre panels black.
        with p.pair():
            for x in (0.172, 0.542):
                p["Cockpit"].tube(
                    [
                        (x, 0.951, -0.013),
                        (x, 1.072, -0.042),
                        (x, 1.150, -0.094),
                        (mix(x, 0.356, 0.39), 1.182, -0.122),
                    ],
                    (0.037, 0.047),
                    0xC75D21,
                    self.count(9, 6, 0),
                    caps=True,
                )
            p["Cockpit"].loft(
                [
                    (-0.254, 0.093, 1.188, 1.286, 0.360),
                    (-0.209, 0.122, 1.138, 1.301, 0.360),
                    (-0.139, 0.109, 1.151, 1.282, 0.360),
                ],
                0xC75D21,
                sides=12,
                power=0.60,
            )


def roundel(p, car, front):
    normal = (Z + 0.66 * Y).normalized() if front else -Z
    vertical = V((0, abs(normal.z), -normal.y))
    middle = V((0, 0.738, 2.364)) if front else V((0, 0.943, -2.361))
    n = car.count(32, 20, 12)
    metal = p["Trim"] if car.traffic else p["Metal"]
    if not car.traffic:
        metal.tube(
            [middle - 0.008 * normal, middle + 0.007 * normal],
            0.044,
            STEEL,
            n,
            caps=True,
        )
    metal.polygon(
        [
            middle + 0.008 * normal + 0.041 * (cos(a) * X + sin(a) * vertical)
            for a in samples(0, tau, n)[:-1]
        ],
        normal,
        BLACK,
    )
    center = middle + 0.010 * normal
    for i in range(4):
        arc = samples(i * pi / 2, (i + 1) * pi / 2, n // 4)
        metal.polygon(
            [center] + [center + 0.028 * (cos(a) * X + sin(a) * vertical) for a in arc],
            normal,
            0x168CD2 if i % 2 == front else WHITE,
        )
    if not car.mobile:
        lettering(
            metal,
            "BMW",
            middle + 0.011 * normal + 0.033 * vertical,
            0.027,
            0.006,
            front=front,
            slope=-0.66 if front else 0,
        )


def m_badge(p, car, front):
    normal = Z if front else -Z
    across = X if front else -X
    centre = car.face(
        front,
        0.218 if front else -0.532,
        0.602 if front else 0.938,
        0.045 if front else 0.008,
    )
    height = 0.023 if front else 0.029
    for i, colour in enumerate((0x0799F4, 0x1B338F, 0xF91936)):
        p["Metal"].polygon(
            [
                centre + height * ((-1.93 + (i + u) * 0.35 + v * 0.41) * across + v * Y)
                for u, v in [(0, -0.5), (1, -0.5), (1, 0.5), (0, 0.5)]
            ],
            normal,
            colour,
        )
    lettering(
        p["Metal"],
        "M3",
        centre + 0.527 * height * across,
        height * 2.9,
        height,
        front=front,
        italic=0.41,
    )


def build(parts, spec, mobile, traffic=False):
    car = Saloon(spec, mobile, traffic)
    car.panels(parts)
    car.glasshouse(parts)
    with parts.pair():
        car.kidneys(parts)
        car.lamp(parts, True)
        car.lamp(parts, False)
        car.rear(parts)
        car.doors(parts)
    parts["Trim"].box(V(spec.plate) + 0.019 * Z, (0.390, 0.205, 0.031), 0x151820)
    if traffic:
        parts["Trim"].box(spec.plate, (0.346, 0.173, 0.008), 0xC6CFD4)
    else:
        car.cockpit(parts)
    for front in (False, True):
        roundel(parts, car, front)
        if not traffic:
            m_badge(parts, car, front)
