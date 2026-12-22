"""Fern, a little forest ranger carrying a tree of her own."""

from math import cos, pi, sin, tau

from cars import Model
from geometry import BLACK, WHITE, V, X, Y, Z, mix, samples

spec = Model(
    "highland",
    "fern.glb",
    (-1.314, 1.335),
    (0.807, 0.807),
    (0.283, 0.283),
    0.395,
    (0, 0.443, -2.181),
    (0.008, 0.234, 0.184),
)

IVORY = 0xFFF1C5
MINT = 0xB6E6A4
GOLD = 0xFFAC20
ORANGE = 0xE76C11
MOSS = 0x195237
PINE = 0x113134
RUBBER = 0x20252B
LEAF = 0x81CD28
LIME = 0xD1F869


def oval(part, centre, radii, colour=WHITE, n=12):
    part.ellipsoid(centre, radii, colour, sides=n, steps=max(4, n // 3))


def capsule(part, centre, radii, colour, n=16):
    x, y, z = centre
    w, h, d = radii
    part.loft(
        [
            (z + d * dz, w * q, y - h * q, y + h * q, x)
            for dz, q in [
                (-1, 0.87),
                (-0.60, 1),
                (0.60, 1),
                (1, 0.87),
            ]
        ],
        colour,
        sides=n,
        power=0.46,
    )


def ring(cx, y, cz, w, d, r, n=4):
    return [
        (cx + i * (w - r) + r * cos(a), y, cz + j * (d - r) + r * sin(a))
        for k, (i, j) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)])
        for a in samples(k * pi / 2, (k + 1) * pi / 2, n)
    ]


def canopy(part, sections, colour=WHITE):
    rows = [ring(0, y, z, w, d, r) for y, z, w, d, r in sections]
    part.grid(rows, colour=colour, wrap=True, flip=True)
    part.polygon(rows[0], -Y, colour)
    part.polygon(rows[-1], Y, colour)


def shell(p):
    paint, trim, metal = p["Paint"], p["Trim"], p["Metal"]
    trim.box((0, 0.633, 0), (1.246, 0.614, 3.99), BLACK)
    paint.loft(
        [
            (-2.081, 0.697, 0.435, 0.992),
            (-2.054, 0.791, 0.376, 1.016),
            (-1.992, 0.858, 0.34, 1.035),
            (-1.919, 0.898, 0.335, 1.044),
            (-1.865, 0.9, 0.335, 1.045),
        ],
        power=0.255,
        sides=32,
    )
    paint.loft(
        [
            (1.89, 0.9, 0.335, 1.045),
            (1.948, 0.898, 0.335, 1.04),
            (2.047, 0.859, 0.345, 1.027),
            (2.129, 0.79, 0.41, 1.012),
            (2.144, 0.68, 0.43, 0.988),
        ],
        power=0.285,
        sides=32,
    )
    with p.pair():
        sill = [(-1.89, 0.338)]
        for z in spec.axles:

            def arch(x, radius, z=z):
                return [
                    (x, 0.366 + radius * sin(a), z + radius * cos(a))
                    for a in samples(pi, 0, 18)
                ]

            sill.extend([(q[2], q[1]) for q in arch(0.9, 0.449)])
            trim.grid(
                [
                    arch(x, r)
                    for x, r in [
                        (0.619, 0.447),
                        (0.959, 0.447),
                        (0.975, 0.459),
                        (0.975, 0.484),
                        (0.969, 0.506),
                        (0.938, 0.518),
                        (0.874, 0.527),
                    ]
                ],
                X,
                RUBBER,
            )
            trim.grid([arch(0.976, 0.474), arch(0.976, 0.487)], X, IVORY)
        sill.append((1.91, 0.338))
        paint.grid(
            [[(0.891, y, z) for z, y in sill]]
            + [
                [(x, y, z) for z, _ in sill]
                for x, y in [
                    (0.91, 0.883),
                    (0.892, 0.975),
                    (0.848, 1.024),
                    (0.75, 1.046),
                    (0, 1.047),
                ]
            ],
            X + Y,
        )
        trim.box((0.89, 0.361, 0.01), (0.169, 0.087, 1.782), PINE)
        metal.box((0.975, 0.371, 0.01), (0.014, 0.027, 1.712), IVORY)
        # a curving amber horizon crossing both doors.
        for h, w, colour in [(0.561, 0.029, GOLD), (0.51, 0.018, IVORY)]:
            trim.grid(
                [
                    [
                        (0.895 + (y - 0.366) * 0.037, y, z)
                        for y in [h + 0.08 * z * z, h + w + 0.08 * z * z]
                    ]
                    for z in samples(-0.806, 0.808, 10)
                ],
                X,
                colour,
            )
        # a small ranger patch shows the sun rising behind the ridge.
        sign = V((0.911, 0.719, 0.391))
        trim.tube([sign, sign + 0.007 * X], 0.145, IVORY, 22, caps=True)
        trim.tube([sign + 0.007 * X, sign + 0.011 * X], 0.127, PINE, 22, caps=True)
        trim.tube(
            [
                sign + 0.01 * X + 0.052 * Y + 0.041 * Z,
                sign + 0.014 * X + 0.052 * Y + 0.041 * Z,
            ],
            0.047,
            GOLD,
            14,
            caps=True,
        )
        for x, h, z, tint in [
            (0.016, 0.114, 0.049, MINT),
            (0.019, 0.15, -0.015, LEAF),
            (0.022, 0.088, -0.061, 0x3A936A),
        ]:
            base = sign + x * X - 0.055 * Y + z * Z
            trim.polygon([base - 0.046 * Z, base + h * Y, base + 0.046 * Z], X, tint)
        for z in [-0.717, -0.022, 0.738]:
            trim.tube(
                [
                    (0.899, 0.442, z),
                    (0.909, 0.855, z),
                    (0.905, 0.919, z),
                    (0.887, 0.995, z),
                ],
                0.006,
                PINE,
                4,
            )
        for z in (-0.567, 0.127):
            trim.tube(
                [(0.91, 0.901, z - 0.073), (0.91, 0.901, z + 0.073)],
                0.022,
                PINE,
                8,
                caps=True,
            )
            trim.tube(
                [(0.925, 0.905, z - 0.068), (0.925, 0.905, z + 0.068)],
                0.012,
                IVORY,
                6,
                caps=True,
            )
        trim.tube([(0.834, 1.133, 0.692), (0.957, 1.143, 0.717)], 0.027, PINE)
        capsule(trim, (0.958, 1.199, 0.74), (0.114, 0.073, 0.075), IVORY, 12)
        capsule(metal, (0.958, 1.199, 0.686), (0.106, 0.062, 0.025), 0x80929B, 12)
    # bow-shaped glazing tapers to a pale canopy.
    canopy(
        trim,
        [(1.003, -0.401, 0.855, 1.563, 0.297), (1.065, -0.404, 0.854, 1.559, 0.315)],
        PINE,
    )
    canopy(
        p["Glass"],
        [
            (1.053, -0.405, 0.854, 1.555, 0.31),
            (1.314, -0.426, 0.844, 1.464, 0.317),
            (1.554, -0.452, 0.791, 1.359, 0.327),
            (1.66, -0.461, 0.75, 1.297, 0.328),
        ],
        0x345165,
    )
    canopy(
        paint,
        [
            (1.609, -0.466, 0.769, 1.334, 0.335),
            (1.664, -0.466, 0.772, 1.343, 0.333),
            (1.716, -0.466, 0.728, 1.309, 0.335),
            (1.735, -0.466, 0.676, 1.254, 0.328),
        ],
    )
    canopy(
        trim,
        [
            (1.652, -0.452, 0.794, 1.39, 0.329),
            (1.677, -0.452, 0.798, 1.393, 0.336),
            (1.751, -0.464, 0.729, 1.329, 0.336),
            (1.78, -0.464, 0.647, 1.206, 0.34),
        ],
        IVORY,
    )
    with p.pair():
        for z0, z1, half in [
            (-1.705, -1.503, 0.047),
            (-0.708, -0.707, 0.028),
            (-0.02, -0.02, 0.04),
            (0.874, 0.57, 0.045),
        ]:
            trim.grid(
                [
                    [(x, y, mix(z0, z1, t) + u) for u in (-half, half)]
                    for t, y, x in [
                        (0, 1.036, 0.856),
                        (0.43, 1.314, 0.847),
                        (0.856, 1.554, 0.794),
                        (1, 1.643, 0.769),
                    ]
                ],
                X,
                PINE,
            )
        # two rows of headrests inside the wrap-around windows.
        for z in (-1.162, -0.099):
            capsule(p["Cockpit"], (0.407, 1.122, z), (0.263, 0.208, 0.099), PINE, 8)
            capsule(
                p["Cockpit"],
                (0.407, 1.336, z - 0.029),
                (0.187, 0.108, 0.084),
                0x8C5B37,
                8,
            )
    capsule(p["Cockpit"], (0, 1.08, 0.822), (0.732, 0.069, 0.156), BLACK)
    trim.tube([(0.39, 1.042, -1.976), (-0.17, 1.17, -1.944)], 0.016, BLACK)


def face(p):
    paint, trim, eyes = p["Paint"], p["Trim"], p["Eyes"]
    capsule(trim, (0, 0.707, 2.113), (0.842, 0.227, 0.102), IVORY, 28)
    capsule(trim, (0, 0.411, 2.099), (0.839, 0.119, 0.117), PINE)
    capsule(p["Metal"], (0, 0.342, 2.123), (0.48, 0.072, 0.098), 0x9EA99B)
    for x in [-0.279, -0.093, 0.093, 0.279]:
        capsule(trim, (x, 0.352, 2.219), (0.045, 0.022, 0.008), PINE, 12)

    # sculpt the grin and a thin lower lip into the front valance.
    def smile(x, h=0.0, z=2.227):
        return (x, 0.716 + 0.119 * (x / 0.439) ** 2 + h, z)

    span = samples(-0.439, 0.439, 24)
    trim.grid(
        [[smile(x, -0.088 * (1 - (x / 0.439) ** 2)), smile(x)] for x in span], Z, BLACK
    )
    trim.grid(
        [
            [
                smile(x, -0.086 * (1 - (x / 0.439) ** 2), 2.229),
                smile(x, -0.054 - 0.101 * x * x, 2.229),
            ]
            for x in samples(-0.201, 0.201, 10)
        ],
        Z,
        0xF97D6A,
    )
    trim.tube([smile(x) for x in span], 0.017, BLACK, 7)
    with p.pair():
        oval(trim, smile(0.438), (0.02, 0.021, 0.016), BLACK, 8)
        oval(trim, (0.598, 0.796, 2.206), (0.091, 0.026, 0.014), 0xFF9377)
        # frog's eyes sit in painted nacelles, clear of the windshield.
        oval(paint, (0.555, 1.06, 1.889), (0.308, 0.322, 0.354), n=22)
        # one bowl behind each eye makes a continuous rim when the lids close.
        trim.loft(
            [
                (2.003, 0.224, 0.887, 1.329, 0.555),
                (2.111, 0.246, 0.862, 1.354, 0.555),
                (2.171, 0.241, 0.867, 1.349, 0.555),
                (2.193, 0.221, 0.887, 1.329, 0.555),
            ],
            PINE,
            sides=24,
        )
        # concentric sections share a silhouette and the iris looks slightly inwards.
        eyes.loft(
            [
                (2.173, 0.211, 0.896, 1.32, 0.555),
                (2.207, 0.216, 0.892, 1.324, 0.555),
                (2.245, 0.194, 0.914, 1.302, 0.555),
                (2.27, 0.138, 0.988, 1.264, 0.525),
            ],
            0xFFFFF4,
            sides=24,
        )
        eyes.loft(
            [
                (2.268, 0.14, 0.984, 1.268, 0.525),
                (2.276, 0.133, 0.991, 1.261, 0.525),
                (2.285, 0.112, 1.015, 1.239, 0.525),
            ],
            0x148878,
            sides=24,
        )
        eyes.loft(
            [
                (2.283, 0.119, 1.003, 1.249, 0.525),
                (2.297, 0.09, 1.031, 1.221, 0.525),
                (2.303, 0.05, 1.076, 1.176, 0.525),
            ],
            0x071620,
            sides=24,
        )
        oval(eyes, (0.478, 1.181, 2.30), (0.042, 0.042, 0.013), WHITE, 10)
        oval(eyes, (0.58, 1.083, 2.299), (0.017, 0.017, 0.007), 0xB6F8D4, 8)
        # paired lower lamps and twin brass recovery loops.
        oval(trim, (0.625, 0.631, 2.21), (0.118, 0.092, 0.042), PINE)
        oval(p["Headlight"], (0.625, 0.631, 2.239), (0.092, 0.068, 0.024), n=12)
        trim.tube(
            [
                (0.614 + 0.074 * cos(a), 0.409 + 0.063 * sin(a), 2.209)
                for a in samples(0, tau, 14)
            ],
            0.017,
            GOLD,
            7,
        )
        oval(trim, (0.084, 0.923, 2.188), (0.024, 0.018, 0.025), PINE, 8)


def tail(p):
    trim = p["Trim"]
    capsule(trim, (0, 0.449, -2.07), (0.874, 0.143, 0.102), PINE)
    capsule(trim, (0, 0.451, -2.167), (0.208, 0.103, 0.012), BLACK)
    with p.pair():
        capsule(trim, (0.589, 0.444, -2.166), (0.074, 0.02, 0.011), ORANGE, 12)
        capsule(trim, (0.656, 0.799, -2.058), (0.146, 0.207, 0.068), IVORY)
        capsule(trim, (0.656, 0.799, -2.112), (0.123, 0.181, 0.03), PINE)
        for y in (0.738, 0.879):
            oval(p["Brakelight"], (0.656, y, -2.137), (0.085, 0.057, 0.026), n=12)
        capsule(trim, (0.655, 0.987, -2.076), (0.072, 0.016, 0.031), GOLD, 12)
    # rear-mounted spare with a daisy in relief.
    y = 0.97

    def hoop(z, r):
        return [(r * cos(a), y + r * sin(a), z) for a in samples(0, tau, 32)[:-1]]

    trim.grid(
        [
            hoop(z, r)
            for z, r in [
                (-2.073, 0.343),
                (-2.094, 0.364),
                (-2.263, 0.364),
                (-2.289, 0.346),
                (-2.301, 0.256),
            ]
        ],
        colour=RUBBER,
        wrap=True,
        flip=True,
    )
    for i in range(22):
        a = i * tau / 22
        trim.tube(
            [
                (0.361 * cos(t), y + 0.361 * sin(t), z)
                for t, z in [(a, -2.092), (a + 0.037, -2.213), (a, -2.275)]
            ],
            (0.01, 0.016),
            0x33373B,
            4,
        )
    trim.tube([(0, y, -2.309), (0, y, -2.039)], 0.277, MOSS, 28, caps=True)
    trim.grid(
        [hoop(-2.314, 0.269), hoop(-2.314, 0.252)], colour=GOLD, wrap=True, flip=True
    )
    for a in samples(0, tau, 8)[:-1]:
        u = cos(a) * X + sin(a) * Y
        v = Z.cross(u)
        c = V((0, y, -2.31)) + 0.143 * u
        trim.grid(
            [
                [
                    c + 0.092 * cos(t) * u + 0.055 * sin(t) * v + z * Z
                    for t in samples(0, tau, 12)[:-1]
                ]
                for z in (0, -0.023)
            ],
            colour=IVORY,
            wrap=True,
            flip=True,
        )
        trim.polygon(
            [
                c + 0.092 * cos(t) * u + 0.055 * sin(t) * v - 0.023 * Z
                for t in samples(0, tau, 12)[:-1]
            ],
            -Z,
            IVORY,
        )
    oval(trim, (0, y, -2.33), (0.094, 0.094, 0.048), GOLD, 16)
    capsule(
        p["Brakelight"], (0, 1.628, -1.826), (0.194, 0.015, 0.012), n=12, colour=WHITE
    )


def garden(p):
    trim = p["Trim"]
    # rails, nursery crate and a rich soil bed.
    with p.pair():
        for z in [-1.17, 0.212]:
            trim.box((0.555, 1.789, z), (0.129, 0.067, 0.158), PINE)
        trim.tube(
            [(0.55, 1.81, -1.301), (0.55, 1.824, 0.31)], 0.026, MOSS, 7, caps=True
        )
    canopy(
        trim,
        [
            (1.774, -0.477, 0.318, 0.312, 0.157),
            (1.853, -0.477, 0.385, 0.345, 0.163),
            (1.886, -0.477, 0.397, 0.356, 0.168),
        ],
        0xB65D26,
    )
    canopy(
        trim,
        [(1.879, -0.477, 0.406, 0.366, 0.178), (1.913, -0.477, 0.405, 0.365, 0.178)],
        GOLD,
    )
    canopy(
        trim,
        [(1.916, -0.477, 0.361, 0.32, 0.147), (1.935, -0.477, 0.33, 0.296, 0.129)],
        MOSS,
    )
    origin = V((0, 2.033, -0.477))
    trim.tube([(0, 1.89, -0.47), origin], 0.045, LEAF, 10)
    # curled blades with a folded midrib catching the sun from both sides.
    for side, dy, dz, tint in [(-1, 0.067, 0.159, LEAF), (1, 0.16, -0.148, 0x60BC37)]:

        def blade(t, q, side=side, dy=dy, dz=dz):
            w = sin(pi * t) ** 0.787
            return origin + V(
                (
                    side * 0.655 * t,
                    dy * t + w * (0.118 - 0.118 * abs(q) - 0.085 * q),
                    dz * t + 0.207 * w * q,
                )
            )

        span = samples(0, 1, 11)
        trim.grid(
            [[blade(t, q) for q in [-1, -0.67, -0.08, 0, 0.08, 0.67, 1]] for t in span],
            Y,
            lambda i, j, tint=tint: LIME if j == 3 else tint,
        )
        trim.tube([blade(t, 0) for t in span], 0.012, LIME, 5)
        for t in (0.32, 0.55):
            for q in (-1, 1):
                trim.tube(
                    [blade(t + u * 0.17, q * u) + 0.004 * Y for u in (0, 0.4, 0.71)],
                    0.005,
                    LIME,
                    4,
                )


def build(parts, spec, mobile):
    shell(parts)
    face(parts)
    tail(parts)
    garden(parts)
