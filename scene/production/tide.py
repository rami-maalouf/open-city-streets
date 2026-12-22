"""Tide, a little pelagic coupe with swept fins and a pearl underbelly."""

import itertools
from math import cos, pi, sin, tau

from cars import Model
from coachwork import Profile, Shell, clamp
from geometry import WHITE, V, X, Y, Z, mix, refine, samples, signed

spec = Model(
    "vector",
    "tide.glb",
    (-1.32, 1.30),
    (0.818, 0.821),
    (0.292, 0.254),
    0.352,
    (0, 0.464, -2.221),
    (0.021, 0.085, 0.708),
)
PEARL = 0xEBFAF6
AQUA = 0x31EBD5
SURF = 0xADFFF5
BLUE = 0x0C91C5
NAVY = 0x0A2041
DARK = 0x071426
CORAL = 0xFF8978

# tail to nose, shoulders and centreline follow different sweeps.
shape = Profile(
    [
        (-2.183, 0.771, 0.71, 0.726),
        (-2.094, 0.865, 0.797, 0.792),
        (-1.92, 0.95, 0.841, 0.825),
        (-1.57, 0.982, 0.868, 0.865),
        (-1.32, 0.996, 0.873, 0.887),
        (-1.05, 0.959, 0.845, 0.897),
        (-0.645, 0.912, 0.723, 0.897),
        (-0.255, 0.86, 0.695, 0.884),
        (0.16, 0.871, 0.736, 0.884),
        (0.59, 0.903, 0.772, 0.856),
        (0.96, 0.945, 0.79, 0.818),
        (1.294, 0.976, 0.829, 0.809),
        (1.605, 0.962, 0.807, 0.759),
        (1.88, 0.936, 0.741, 0.721),
        (2.059, 0.89, 0.638, 0.656),
        (2.176, 0.803, 0.57, 0.609),
        (2.21, 0.731, 0.538, 0.585),
    ],
    sill=0.154,
    bow=(0.168, 0.181),
    cowl=(-1.5, 1.19, 0.829),
    roof=(-0.5, 0.1, 0.56),
    height=1.354,
    arch=0.39,
    power=1,
)


def freckle(part, point, normal):
    # the markings are flush chromatic inlays with a slight curve to follow the body.
    part.polygon(
        [point(cos(a), sin(a)) for a in samples(0, tau, 10)[:-1]], normal, SURF
    )


def eye(p):
    # the eye cups bank outwards with the fenders. all of the moving
    # surfaces share one mesh so the two blinks stay in phase.
    centre = V((0.515, 0.825, 2.013))
    normal = V((0.285, 0.198, 1)).normalized()
    across = Y.cross(normal).normalized()
    up = normal.cross(across)
    sides = samples(0, tau, 24)[:-1]
    eyes = p["Eyes"]

    def disk(x, y, steps, stretch=1):
        for (r, d, colour), (r1, d1, _) in itertools.pairwise(steps):
            rings = []
            for size, depth in [(r, d), (r1, d1)]:
                base = centre + x * across + y * up + depth * normal
                rings.append(
                    [
                        base + size * (cos(a) * across + sin(a) * up * stretch)
                        for a in sides
                    ]
                )
            eyes.grid(rings, wrap=True, colour=colour)

    disk(
        0,
        0,
        [
            (0.214, -0.043, DARK),
            (0.218, 0, DARK),
            (0.208, 0.037, DARK),
            (0.193, 0.047, 0xDAF7FF),
            (0.143, 0.088, WHITE),
            (0.002, 0.099, None),
        ],
        1.015,
    )
    disk(
        -0.014,
        0.004,
        [
            (0.141, 0.083, NAVY),
            (0.122, 0.101, AQUA),
            (0.102, 0.112, BLUE),
            (0.089, 0.116, DARK),
            (0.054, 0.126, 0x03091B),
            (0.001, 0.131, None),
        ],
        1.04,
    )
    for x, y, r, d in [(-0.061, 0.06, 0.034, 0.133), (0.033, -0.024, 0.014, 0.135)]:
        base = centre + x * across + y * up + d * normal
        eyes.polygon(
            [base + r * (cos(a) * across + sin(a) * up) for a in sides[::2]],
            normal,
            WHITE,
        )


class Ray(Shell):
    def __init__(self, spec, mobile):
        super().__init__(spec, mobile)
        self.shape = shape
        self.ends = (shape.sections[0][0], shape.sections[-1][0])

    def hood(self, z, u):
        w, belt, h = self.section(z)
        t = abs(u)
        y = mix(h, belt + 0.047, t * t * (3 - 2 * t)) - 0.047 * t**16
        return V((u * w, y, self.depth(z, u)))

    def nose(self, p):
        paint, trim, metal = p["Paint"], p["Trim"], p["Metal"]

        def nose(u, y, lift=0):
            return self.face(True, u, y, lift)

        span = samples(-1, 1, 30)

        def belly(u):
            f = abs(u)
            return 0.305 + 0.216 * (1 - f * f) ** 2 + 0.043 * sin(2 * pi * f) ** 2

        # a swept pearl valance runs under the intake and curls up the cheeks.
        trim.grid(
            [
                [
                    nose(u, mix(0.151, belly(u), t), 0.013 + 0.028 * sin(pi * t))
                    for u in span
                ]
                for t in samples(0, 1, 4)
            ],
            Z,
            PEARL,
        )
        trim.tube([nose(u, belly(u), 0.015) for u in span], 0.012, AQUA, 6)
        trim.grid(
            [
                [nose(u, y + 0.039 * u * u, lift) for u in span]
                for y, lift in [
                    (0.204, 0.04),
                    (0.162, 0.061),
                    (0.119, 0.028),
                    (0.12, -0.041),
                ]
            ],
            Z,
            NAVY,
        )

        # the smile has a narrow raised lip, a dark throat, and a coral tongue.
        def smile(u, v):
            y = 0.269 + 0.15 * u * u + v * (1 - u * u) ** 0.7 * 0.133
            return nose(u * 0.461, y, 0.046 + 0.006 * (1 - u * u) - v * 0.004)

        trim.grid(
            [[smile(u, t) for t in [0, 0.35, 0.75, 1]] for u in span], Z, 0x190F2B
        )
        trim.tube([smile(u, 1) for u in span], 0.009, DARK, 6, caps=True)
        trim.grid(
            [
                [
                    smile(u, 0.275 * (1 - (u / 0.55) ** 2) * v) + 0.004 * Z
                    for v in (0, 1)
                ]
                for u in samples(-0.55, 0.55, 16)
            ],
            Z,
            CORAL,
        )
        with p.pair():
            # sculpted eye sockets flow back across the front axle.
            paint.loft(
                refine(
                    [
                        (1.217, 0.028, 0.703, 0.867, 0.617),
                        (1.47, 0.135, 0.691, 0.924, 0.585),
                        (1.75, 0.21, 0.657, 1.017, 0.562),
                        (1.911, 0.245, 0.591, 1.057, 0.527),
                        (1.963, 0.236, 0.601, 1.041, 0.51),
                        (2.026, 0.2, 0.647, 0.955, 0.483),
                        (2.065, 0.13, 0.698, 0.916, 0.458),
                        (2.081, 0.026, 0.772, 0.823, 0.44),
                    ],
                    2,
                ),
                sides=20,
            )
            eye(p)
            for u, y, r in [
                (0.506, 0.484, 0.022),
                (0.592, 0.445, 0.014),
                (0.642, 0.473, 0.011),
            ]:
                freckle(
                    trim,
                    lambda a, b, u=u, y=y, r=r: nose(u + a * r * 1.2, y + b * r, 0.038),
                    Z,
                )
            # paired curved headlight strips sweep around the bumper.
            brow = refine(
                [
                    (0.536, 0.338, 0.003),
                    (0.589, 0.301, 0.036),
                    (0.71, 0.277, 0.052),
                    (0.837, 0.307, 0.052),
                    (0.966, 0.382, 0.024),
                    (1.0, 0.42, 0.009),
                ],
                3,
            )
            for part, offset, scale, colour in [
                (trim, 0.06, 1.4, NAVY),
                (metal, 0.065, 0.94, AQUA),
                (p["Headlight"], 0.07, 0.49, WHITE),
            ]:
                part.grid(
                    [
                        [nose(u, y + h * k * scale, offset) for k in (-1, 1)]
                        for u, y, h in brow
                    ],
                    Z,
                    colour,
                )
            # little constellation spots on either side of the bonnet.
            for z, u, r in [
                (1.55, 0.301, 0.046),
                (1.458, 0.301, 0.023),
                (1.475, 0.202, 0.028),
                (1.328, 0.266, 0.015),
                (1.369, 0.173, 0.019),
                (1.515, 0.103, 0.018),
            ]:
                freckle(
                    trim,
                    lambda a, b, z=z, u=u, r=r: (
                        self.hood(z + b * r * 1.3, u + r * a) + 0.009 * Y
                    ),
                    Y,
                )

    def bubble(self, p):
        # a single bubble with a spine and swept window seals.
        def canopy(a, u, off=0):
            t = signed(sin(a), 0.905)
            z = -0.178 + 1.431 * t
            x = 0.797 * u * cos(a) ** 0.794
            h = 0.632 * cos(a) ** 0.894 * max(0, 1 - abs(u) ** 2.59) ** 0.577
            return V((x, 0.766 + h + off, z))

        stations = samples(-pi * 0.497, pi * 0.497, 24)
        span = [signed(sin(a), 1.19) for a in samples(-pi / 2, pi / 2, 24)]
        p["Glass"].grid([[canopy(a, u) for u in span] for a in stations], Y, 0x14314C)
        p["Trim"].grid(
            [[canopy(a, u) - 0.057 * Y for u in span[::2]] for a in stations[::2]],
            Y,
            DARK,
        )
        with p.pair():
            # deep-blue crown panels flank a transparent skylight.
            def sweep(a):
                return 0.877 - 0.186 * sin(a + 0.98) - 0.084 * (sin(a) + 0.6)

            us = samples(-1, 1, 3)
            p["Paint"].grid(
                [[canopy(a, sweep(a) + 0.064 * u, 0.01) for u in us] for a in stations],
                Y,
            )
            p["Trim"].tube(
                [canopy(a, sweep(a) + 0.064, 0.011) for a in stations], 0.011, AQUA, 6
            )
            p["Paint"].tube(
                [canopy(-0.38 - 0.397 * u * u, u, 0.005) for u in span[12:]],
                0.031,
                WHITE,
                8,
            )
            p["Paint"].tube(
                [canopy(0.849 - 0.401 * u * u, u, 0.007) for u in span[12:]],
                0.025,
                WHITE,
                7,
            )

    def flanks(self, p):
        trim = p["Trim"]
        with p.pair():
            # return the corner of the chin and diffuser around the body.
            for front, edge in [
                (
                    True,
                    [
                        (1.742, 0.178, 0.191),
                        (1.889, 0.163, 0.226),
                        (2.059, 0.157, 0.281),
                        (2.176, 0.159, 0.298),
                        (2.21, 0.151, 0.305),
                    ],
                ),
                (
                    False,
                    [
                        (-2.183, 0.238, 0.48),
                        (-2.094, 0.228, 0.495),
                        (-1.920, 0.192, 0.481),
                        (-1.77, 0.301, 0.311),
                    ],
                ),
            ]:

                def point(section, t, front=front):
                    z, y, h = section
                    f = clamp(1 - abs(z - self.ends[front]) / 0.14)
                    if front:
                        lip = 0.013 + 0.028 * sin(pi * t)
                    else:
                        lip = -0.015 - 0.039 * sin(pi * t)
                    return self.flank(z, mix(y, h, t), 0.021 * (1 - f)) + lip * f * Z

                trim.grid(
                    [
                        [point(row, t) for t in samples(0, 1, 4)]
                        for row in refine(edge, 3)
                    ],
                    X,
                    PEARL,
                )
                trim.tube([point(row, 1) for row in refine(edge, 3)], 0.011, AQUA, 5)
            # the two currents split ahead of the intakes and rejoin at the fore wheel.
            paths = refine(
                [
                    (-0.866, 0.215, 0.662),
                    (-0.64, 0.218, 0.51),
                    (-0.397, 0.184, 0.39),
                    (-0.194, 0.172, 0.341),
                    (0.068, 0.172, 0.313),
                    (0.438, 0.202, 0.343),
                    (0.685, 0.226, 0.423),
                    (0.861, 0.214, 0.548),
                ],
                3,
            )
            for start, end, col in [(0, 0.68, PEARL), (0.68, 1, AQUA)]:
                trim.grid(
                    [
                        [
                            self.flank(z, mix(low, high, t), 0.033)
                            for t in samples(start, end, 3)
                        ]
                        for z, low, high in paths
                    ],
                    X,
                    col,
                )
            for i in range(3):
                z0 = -0.746 + i * 0.154
                line = samples(0, 1, 8)

                def gill(t, u, z0=z0, i=i):
                    z = z0 + t * (0.183 - 0.03 * i) + 0.058 * (sin(pi * t) ** 0.64) * u
                    return self.flank(z, 0.686 - 0.048 * i - 0.26 * t, 0.048)

                trim.grid([[gill(t, u) for u in (-1, 1)] for t in line], X, NAVY)
                trim.tube([gill(t, -1) + 0.004 * X for t in line], 0.011, SURF, 5)
            for z, y, r in [
                (0.277, 0.518, 0.05),
                (0.463, 0.592, 0.032),
                (0.502, 0.477, 0.021),
                (0.663, 0.553, 0.018),
                (0.31, 0.651, 0.018),
                (0.12, 0.438, 0.031),
                (-0.026, 0.406, 0.018),
            ]:
                freckle(
                    trim,
                    lambda a, b, z=z, y=y, r=r: self.flank(
                        z + a * r * 1.06, y + b * r, 0.026
                    ),
                    X,
                )

    def fins(self, p):
        # flared tail and swept canards share a cambered section. the outer
        # edge of each foil turns white where it would break the surface.
        fluke = [
            (0, 0.799, -1.94, -1.788),
            (0.231, 0.899, -2.078, -1.528),
            (0.451, 0.958, -2.031, -1.34),
            (0.615, 0.975, -1.99, -1.295),
            (0.746, 1.007, -2.023, -1.391),
            (0.895, 1.13, -2.131, -1.674),
            (0.992, 1.253, -2.207, -1.982),
            (1.019, 1.297, -2.204, -2.154),
        ]
        vane = [
            (0.686, 0.789, 0.096, 0.829),
            (0.822, 0.824, 0.081, 0.742),
            (0.906, 0.839, 0.121, 0.557),
            (0.986, 0.885, 0.071, 0.409),
            (1.05, 0.958, -0.057, 0.193),
            (1.073, 0.975, -0.105, -0.045),
        ]
        with p.pair():
            for stations in [fluke, vane]:
                curve = refine(stations, 2)

                def foil(x, y, a, b, u, side):
                    thickness = (b - a) * 0.134
                    return V(
                        (
                            x,
                            y + 0.042 * u + thickness * side * sin(pi * u) ** 0.64,
                            mix(a, b, u),
                        )
                    )

                for a, b, part, col in [
                    (0, 0.12, p["Trim"], PEARL),
                    (0.12, 0.69, p["Trim"], AQUA),
                    (0.69, 0.85, p["Trim"], BLUE),
                    (0.85, 1, p["Paint"], WHITE),
                ]:
                    us = samples(a, b, 2)
                    part.grid([[foil(*r, u, 1) for u in us] for r in curve], Y, col)
                p["Trim"].grid(
                    [[foil(*r, u, -1) for u in samples(0, 1, 5)] for r in curve],
                    -Y,
                    PEARL,
                )
                p["Trim"].tube(
                    [foil(*r, 0, 1) for r in curve], 0.012, SURF, 6, caps=True
                )
                for row, normal in [(curve[-1], X), (curve[0], -X)]:
                    if row[0] == 0:
                        continue
                    edge = [foil(*row, u, 1) for u in samples(0, 1, 8)]
                    edge += [foil(*row, u, -1) for u in samples(1, 0, 5)[1:-1]]
                    p["Trim"].polygon(edge, normal, PEARL)
            p["Paint"].loft(
                [
                    (-1.972, 0.05, 0.781, 0.916, 0.247),
                    (-1.766, 0.149, 0.764, 0.933, 0.277),
                    (-1.407, 0.173, 0.771, 0.939, 0.356),
                    (-1.214, 0.028, 0.778, 0.904, 0.491),
                ],
                sides=12,
            )

    def tail(self, p):
        trim = p["Trim"]

        def back(u, y, d):
            return self.face(False, u, y, d)

        span = samples(-1, 1, 30)
        trim.grid(
            [
                [back(u, y + 0.091 * u * u, d) for u in span]
                for y, d in [
                    (0.389, 0.014),
                    (0.282, 0.054),
                    (0.201, 0.035),
                    (0.147, 0.017),
                ]
            ],
            -Z,
            PEARL,
        )
        with p.pair():
            trim.tube(
                [back(u, 0.389 + 0.091 * u * u, 0.017) for u in samples(0.25, 1, 12)],
                0.013,
                AQUA,
                6,
            )
        trim.grid(
            [
                [back(u, y + 0.04 * u * u, d) for u in span]
                for y, d in [(0.236, 0.058), (0.154, 0.062), (0.114, -0.055)]
            ],
            -Z,
            NAVY,
        )
        trim.box((0, 0.464, -2.198), (0.392, 0.205, 0.041), DARK)
        with p.pair():
            # red feathers follow the planform of the flukes.
            arc = refine(
                [
                    (0, 0.639, 0.02),
                    (0.276, 0.622, 0.024),
                    (0.465, 0.61, 0.038),
                    (0.692, 0.621, 0.061),
                    (0.897, 0.688, 0.043),
                    (0.996, 0.727, 0.007),
                ],
                3,
            )
            for part, h, scale, colour in [
                (trim, 0.026, 1.52, DARK),
                (p["Brakelight"], 0.039, 0.76, WHITE),
            ]:
                part.grid(
                    [
                        [back(u, y + f * r * scale, h) for f in (-1, 1)]
                        for u, y, r in arc
                    ],
                    -Z,
                    colour,
                )
            for i in range(3):
                u = 0.568 + i * 0.1
                freckle(
                    trim,
                    lambda a, b, i=i, u=u: back(
                        u + a * 0.035, 0.491 + 0.022 * i + 0.018 * b, 0.031
                    ),
                    -Z,
                )
            # deep scalloped cooling jets in the rear diffuser.
            c = back(0.643, 0.311, 0.082)

            def jet(r, z):
                return [
                    c + V((r * 1.33 * cos(a), r * sin(a), z + 0.033 * cos(a)))
                    for a in samples(0, tau, 16)[:-1]
                ]

            p["Metal"].grid(
                [jet(0.1, 0.059), jet(0.104, 0), jet(0.089, -0.01)],
                wrap=True,
                flip=True,
                colour=PEARL,
            )
            trim.grid(
                [jet(0.089, -0.01), jet(0.076, 0.009)],
                wrap=True,
                flip=True,
                colour=AQUA,
            )
            trim.polygon(jet(0.076, 0.009), -Z, DARK)


def build(parts, spec, mobile):
    car = Ray(spec, mobile)
    car.panels(parts)
    car.bubble(parts)
    car.nose(parts)
    car.flanks(parts)
    car.fins(parts)
    car.tail(parts)
