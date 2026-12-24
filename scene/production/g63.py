"""2019 Mercedes-AMG G 63. Dimensions follow the G-Class brochure, page 53."""

from dataclasses import replace
from math import cos, pi, sin, tau

from cars import Model
from coachwork import Shell
from geometry import BLACK, CARBON, STEEL, WHITE, V, X, Y, Z, mix, samples
from lettering import lettering

spec = Model(
    "highland",
    "amg-g63.glb",
    (-1.445, 1.445),
    (0.827, 0.827),
    (0.275, 0.275),
    0.3915,
    (0, 0.566, -2.293),
    (0.79, 0.84, 0.89),
)

CHROME = 0xD9DEE3
OBSIDIAN = 0x101318


def rounded(width, height, radius, n):
    for quadrant, (sx, sy) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)]):
        if n == 0:
            yield sx * width / 2, sy * height / 2
            continue
        for a in samples(quadrant * pi / 2, (quadrant + 1) * pi / 2, n):
            yield (
                sx * (width / 2 - radius) + radius * cos(a),
                sy * (height / 2 - radius) + radius * sin(a),
            )


def panel(part, centre, w, h, radius, colour, depth=0, axis=Z, n=3):
    right = Y.cross(axis)
    face = [V(centre) + right * x + Y * y for x, y in rounded(w, h, radius, n)]
    if depth:
        part.grid(
            [[v - axis * depth for v in face], face],
            colour=colour,
            wrap=True,
            smooth=False,
        )
    part.polygon(face, axis, colour)


def circle(centre, radius, n):
    return [
        V(centre) + radius * (cos(a) * X + sin(a) * Y) for a in samples(0, tau, n)[:-1]
    ]


def ring(part, centre, outer, inner, colour, n, rear=False):
    part.grid(
        [circle(centre, outer, n), circle(centre, inner, n)],
        colour=colour,
        wrap=True,
        flip=rear,
    )


class GClass(Shell):
    def canopy(self, s, t, u, offset=0):
        return V((0.862 * u, 1.149 + 0.62 * t, mix(-2.127, 0.828, s)))

    def body(self, p):
        paint, trim, metal = p["Paint"], p["Trim"], p["Metal"]
        trim.box((0, 0.615, 0), (1.298, 0.64, 4.18), BLACK)
        # keep the wheel cutouts, wheel wells and painted flares on the same contour.
        arch = [
            (-0.568, 0.37),
            (-0.392, 0.708),
            (-0.349, 0.778),
            (-0.298, 0.821),
            (-0.23, 0.847),
            (-0.14, 0.856),
            (0, 0.858),
        ]
        if self.traffic:
            arch = [arch[i] for i in (0, 1, 3, 6)]
        arch += [(-z, y) for z, y in reversed(arch[:-1])]
        with p.pair():
            sill = [(-2.143, 0.37)]
            for z in self.spec.axles:
                sill.extend((z + dz, y) for dz, y in arch)

                def lip(x, d, z=z):
                    return [
                        (x, y + (1 - abs(u) * 1.7) * d, z + u * (1 + 1.54 * d))
                        for u, y in arch
                    ]

                trim.grid([lip(0.625, 0), lip(0.975, 0)], -Y, BLACK)
                profile = (
                    [lip(0.975, 0), lip(0.992, 0.038), lip(0.88, 0.084)]
                    if self.traffic
                    else [
                        lip(0.967, 0),
                        lip(0.986, 0.009),
                        lip(0.992, 0.025),
                        lip(0.989, 0.061),
                        lip(0.977, 0.075),
                        lip(0.957, 0.079),
                        lip(0.908, 0.081),
                        lip(0.88, 0.09),
                    ]
                )
                paint.grid(profile, X)
                if not self.traffic:
                    trim.grid([lip(0.878, 0.088), lip(0.89, 0.093)], X, BLACK)
                    trim.grid([lip(0.958, -0.014), lip(0.973, 0.001)], X, BLACK)
            sill.append((2.165, 0.37))
            paint.grid(
                [[(0.88, y, z) for z, y in sill], [(0.886, 0.98, z) for z, _ in sill]],
                X,
            )
            paint.grid(
                [
                    [(0.886, 0.98, z) for z in (-2.143, 0.881, 2.165)],
                    [(0.88, 1.056, z) for z in (-2.143, 0.881, 2.165)],
                ],
                X,
            )
            paint.grid(
                [
                    [(0.88, 1.056, z) for z in (-2.143, 0.881)],
                    [(0.88, 1.171, z) for z in (-2.143, 0.881)],
                    [(0.876, 1.19, z) for z in (-2.143, 0.881)],
                ],
                X,
            )
            trim.box((0.902, 0.369, 0), (0.165, 0.072, 1.741), BLACK)
            metal.box((0.987, 0.369, 0), (0.012, 0.029, 1.71), CHROME)
            # rubber mouldings stop short of the handles.
            for z0, z1 in [
                (-2.14, -1.127),
                (-0.923, -0.263),
                (-0.059, 0.686),
                (0.747, 2.075),
            ]:
                trim.box(
                    (0.889, 1.005, (z0 + z1) / 2), (0.023, 0.052, z1 - z0), OBSIDIAN
                )
                if not self.traffic:
                    metal.box(
                        (0.901, 1.011, (z0 + z1) / 2),
                        (0.004, 0.012, z1 - z0 - 0.018),
                        0x81838B,
                    )
            for z in (-1.025, -0.16):
                panel(
                    trim,
                    (0.929, 1.008, z),
                    0.183,
                    0.033,
                    0.014,
                    CARBON,
                    0.047,
                    X,
                    0 if self.traffic else 3,
                )
                if not self.traffic:
                    panel(trim, (0.916, 1.005, z), 0.076, 0.046, 0.012, BLACK, 0.037, X)
                    panel(
                        metal,
                        (0.931, 1.007, z - 0.068),
                        0.015,
                        0.015,
                        0.007,
                        CHROME,
                        axis=X,
                    )
            if self.traffic:
                for z in (-0.26, 0.71):
                    panel(trim, (0.89, 0.799, z), 0.009, 0.759, 0, BLACK, axis=X, n=0)
                for z in (-0.727, -0.551):
                    metal.tube(
                        [(0.746, 0.304, z), (0.995, 0.304, z)],
                        (0.044, 0.081),
                        CHROME,
                        6,
                    )
                    panel(
                        trim, (0.996, 0.304, z), 0.134, 0.069, 0.03, BLACK, axis=X, n=1
                    )
            else:
                for z in (-0.263, 0.712):
                    for y in (0.68, 1.099):
                        panel(
                            paint, (0.9, y, z), 0.058, 0.042, 0.006, WHITE, 0.025, X, 1
                        )
                        paint.tube(
                            [(0.905, y - 0.042, z), (0.905, y + 0.042, z)],
                            0.012,
                            WHITE,
                            8,
                            caps=True,
                        )
                for z in (-0.26, 0.71):
                    trim.tube(
                        [(0.884, 0.414, z), (0.888, 0.953, z), (0.884, 1.177, z)],
                        0.005,
                        BLACK,
                        5,
                    )
                trim.tube(
                    [
                        (0.885, 1.177, -1.122),
                        (0.889, 0.953, -1.122),
                        (0.882, 0.412, -0.768),
                        (0.882, 0.41, 0.709),
                    ],
                    0.005,
                    BLACK,
                    5,
                )
                paint.grid(
                    [
                        [(x, y, z) for z in (-0.946, 0.946)]
                        for x, y in (
                            (0.883, 0.722),
                            (0.891, 0.747),
                            (0.891, 0.751),
                            (0.883, 0.756),
                        )
                    ],
                    X,
                )
                for i in range(4):
                    trim.box(
                        (0.906 + i * 0.019, 0.409, 0), (0.008, 0.012, 1.693), 0x373D44
                    )
                for z in (-0.727, -0.551):
                    metal.tube(
                        [(0.66, 0.304, z), (0.995, 0.304, z)],
                        (0.045, 0.081),
                        CHROME,
                        16,
                    )
                    trim.tube(
                        [(0.967, 0.304, z), (0.996, 0.304, z)],
                        (0.036, 0.07),
                        BLACK,
                        16,
                        caps=True,
                    )

    def window(self, p, position, width, normal, pad_x, pad_y, tint):
        # each pane, rubber lip and painted pillar follows the same sloping plane.
        n = self.count(5, 2, 1)

        def border(dx, dy, r, depth):
            return [
                position(0.5 + x / width, 0.5 + y / 0.665) + normal * depth
                for x, y in rounded(width - 2 * dx, 0.665 - 2 * dy, r, n)
            ]

        outline = border(0, 0, 0.0001, 0)
        outer = border(pad_x, pad_y, 0.075, 0)
        inset = border(pad_x + 0.027, pad_y + 0.027, 0.054, -0.007)
        p["Paint"].grid([outline, outer], colour=WHITE, wrap=True)
        if self.traffic:
            p["Trim"].grid([outer, inset], colour=BLACK, wrap=True)
        else:
            lip = border(pad_x + 0.007, pad_y + 0.007, 0.069, 0.009)
            inner = border(pad_x + 0.021, pad_y + 0.021, 0.057, 0.007)
            p["Trim"].grid([outer, lip, inner, inset], colour=BLACK, wrap=True)
        p["Glass"].polygon(inset, normal, tint)

    def cabin(self, p):
        paint, trim, metal = p["Paint"], p["Trim"], p["Metal"]
        rear, front = (-2.143, -2.036), (0.881, 0.478)

        def side(z, t):
            return V((mix(0.876, 0.779, t), mix(1.19, 1.855, t), z))

        with p.pair():
            for a, b, tint in [
                (rear, (-1.126, -1.115), 0x182536),
                ((-1.126, -1.115), (-0.259, -0.257), 0x213243),
                ((-0.259, -0.257), front, 0x2E4052),
            ]:

                def glass(u, t, a=a, b=b):
                    return side(mix(mix(*b, t), mix(*a, t), u), t)

                self.window(p, glass, b[0] - a[0], X, 0.073, 0.074, tint)
                if not self.traffic:
                    trim.tube(
                        [side(mix(*a, t), t) + 0.003 * X for t in (0, 1)],
                        0.005,
                        BLACK,
                        5,
                    )
            trim.tube(
                [(0.839, 1.298, 0.536), (1.002, 1.35, 0.52)],
                0.036,
                BLACK,
                self.count(8, 6, 4),
            )
            if self.traffic:
                paint.loft(
                    [
                        (0.46, 0.101, 1.33, 1.46, 0.992),
                        (0.573, 0.085, 1.34, 1.447, 0.992),
                    ],
                    power=0.36,
                    sides=8,
                )
                panel(
                    trim, (0.992, 1.392, 0.457), 0.19, 0.112, 0.025, BLACK, axis=-Z, n=1
                )
            else:
                paint.loft(
                    [
                        (0.452, 0.101, 1.338, 1.466, 0.992),
                        (0.506, 0.101, 1.339, 1.466, 0.992),
                        (0.574, 0.076, 1.35, 1.451, 0.986),
                        (0.602, 0.034, 1.37, 1.43, 0.977),
                    ],
                    power=0.57,
                    sides=self.count(20, 12, 0),
                )
                panel(
                    trim, (0.992, 1.402, 0.447), 0.205, 0.133, 0.041, BLACK, 0.015, -Z
                )
                panel(
                    metal, (0.992, 1.402, 0.444), 0.184, 0.106, 0.036, 0x9AACBD, axis=-Z
                )
                trim.tube(
                    [
                        (1.092, 1.384, 0.456),
                        (1.09, 1.384, 0.526),
                        (1.043, 1.384, 0.584),
                        (0.99, 1.384, 0.601),
                    ],
                    0.009,
                    BLACK,
                    6,
                )
                metal.tube(
                    [
                        (1.092, 1.388, 0.504),
                        (1.079, 1.388, 0.556),
                        (1.042, 1.388, 0.585),
                        (0.982, 1.388, 0.603),
                    ],
                    0.005,
                    CHROME,
                    6,
                )

        def screen(u, t):
            return side(mix(*front, t), t) - X * (2 * (1 - u) * mix(0.876, 0.779, t))

        def back(u, t):
            return side(mix(*rear, t), t) - X * (2 * u * mix(0.876, 0.779, t))

        self.window(p, screen, 1.75, Z, 0.092, 0.061, 0x374759)
        self.window(p, back, 1.75, -Z, 0.331, 0.08, 0x1E2D3C)
        if not self.traffic:
            for x in (0.514, -0.188):
                trim.tube(
                    [
                        (x, 1.202, 0.889),
                        (x - 0.113, 1.285, 0.835),
                        (x - 0.338, 1.319, 0.814),
                    ],
                    0.012,
                    CARBON,
                    6,
                )
                trim.tube(
                    [(x + 0.028, 1.273, 0.843), (x - 0.563, 1.332, 0.803)],
                    0.009,
                    BLACK,
                    6,
                )
            trim.tube([(-0.39, 1.29, -2.14), (0.246, 1.317, -2.133)], 0.011, BLACK, 7)
            with p.pair():
                trim.tube(
                    [(0.575, 1.19, -2.145), (0.553, 1.838, -2.045)], 0.005, BLACK, 5
                )

        # the rolled rain gutter sits under the separate stamped roof.
        def roof(x, y, z0, z1, r):
            return [
                (u, y, (z0 + z1) / 2 - v)
                for u, v in rounded(2 * x, z1 - z0, r, self.count(5, 3, 1))
            ]

        trim.grid(
            [
                roof(0.783, 1.835, -2.055, 0.496, 0.009),
                roof(0.807, 1.85, -2.062, 0.498, 0.029),
                roof(0.809, 1.862, -2.062, 0.498, 0.029),
            ],
            colour=BLACK,
            wrap=True,
        )
        roof_rows = [
            roof(0.811, 1.861, -2.063, 0.502, 0.029),
            roof(0.766, 1.916, -2.017, 0.455, 0.105),
            roof(0.666, 1.95, -1.913, 0.323, 0.164),
        ]
        if not self.traffic:
            roof_rows.insert(1, roof(0.796, 1.894, -2.047, 0.481, 0.075))
            roof_rows.append(roof(0.577, 1.957, -1.83, 0.225, 0.174))
        paint.grid(roof_rows, wrap=True)
        paint.polygon(roof_rows[-1], Y)
        if not self.traffic:
            for x in (-0.56, -0.36, -0.17, 0.0, 0.17, 0.36, 0.56):
                paint.loft(
                    [
                        (-1.823, 0.006, 1.946, 1.959, x),
                        (-1.776, 0.021, 1.942, 1.969, x),
                        (-0.454, 0.021, 1.942, 1.969, x),
                        (-0.393, 0.006, 1.946, 1.959, x),
                    ],
                    sides=self.count(10, 6, 0),
                    power=0.62,
                )
            trim.polygon(roof(0.492, 1.96, -0.302, 0.238, 0.036), Y, BLACK)
            metal.polygon(roof(0.472, 1.963, -0.284, 0.22, 0.029), Y, 0x202937)
            # the upright screen needs the column further aft and a deep dash.
            self.cockpit(p)
            for part in (p["Cockpit"], p["Driver"]):
                for point in part.points:
                    point.z -= 0.104
            p["Cockpit"].loft(
                [
                    (0.435, 0.743, 1.214, 1.418),
                    (0.564, 0.768, 1.211, 1.446),
                    (0.698, 0.775, 1.217, 1.412),
                    (0.785, 0.782, 1.209, 1.271),
                ],
                0x292D37,
                sides=self.count(24, 12, 0),
                power=0.31,
            )
            panel(
                p["Cockpit"],
                (0.192, 1.414, 0.442),
                0.776,
                0.157,
                0.019,
                OBSIDIAN,
                0.13,
                -Z,
                n=2,
            )

    def star(self, p, x, y, z, r, rear=False):
        metal = p["Metal"]
        direction = -Z if rear else Z
        c = V((x, y, z))
        n = self.count(52, 28, 16)
        ring(metal, c, r, r * 0.898, CHROME, n, rear)
        if not self.traffic:
            metal.grid(
                [circle(c - direction * 0.009, r, n), circle(c, r, n)],
                wrap=True,
                flip=rear,
                colour=STEEL,
            )
            ring(metal, c + 0.001 * direction, r * 0.957, r * 0.923, WHITE, n, rear)
        for a in [0, tau / 3, -tau / 3]:
            tip = c + (cos(a) * Y + sin(a) * X) * r * 0.96
            crease = c + direction * r * 0.083
            left = c - r * 0.142 * (cos(a + pi / 6) * X - sin(a + pi / 6) * Y)
            right = c + r * 0.142 * (cos(a - pi / 6) * X - sin(a - pi / 6) * Y)
            metal.polygon([left, crease, tip], direction, STEEL)
            metal.polygon([right, crease, tip], direction, WHITE)

    def nose(self, p):
        paint, trim, metal = p["Paint"], p["Trim"], p["Metal"]
        n = self.count(5, 3, 1)
        # the fender tops stay level while the raised bonnet tapers toward the grille.
        paint.box((0, 0.991, 1.502), (1.758, 0.13, 1.33))
        paint.box((0, 0.802, 2.135), (1.758, 0.405, 0.064))
        paint.box((0, 1.112, 0.874), (1.752, 0.156, 0.014))
        bonnet = [
            (0.878, 0.871, 1.187),
            (0.95, 0.808, 1.181),
            (1.977, 0.504, 1.146),
            (2.134, 0.463, 1.128),
            (2.189, 0.433, 1.083),
        ]
        with p.pair():
            rows = []
            for z, w, h in bonnet:
                rows.append(
                    [
                        (x * w, h - d, z)
                        for x, d in (
                            (0, 0),
                            (0.665, 0.006),
                            (0.767, 0.021),
                            (0.934, 0.022),
                            (0.98, 0.037),
                            (1, 0.059),
                        )
                    ]
                    + [(w, 1.048, z)]
                )
            paint.grid(rows, Y)
            trim.tube(
                [(w, 1.06, z) for z, w, h in bonnet], 0.009, BLACK, self.count(6, 5, 3)
            )
            paint.loft(
                [
                    (2.163, 0.215, 0.691, 1.062, 0.661),
                    (2.2, 0.21, 0.699, 1.056, 0.659),
                    (2.215, 0.19, 0.709, 1.048, 0.654),
                ],
                sides=self.count(24, 16, 8),
                power=0.2,
            )
            # separate clear turn signals sit on top of both front wings.
            trim.box((0.711, 1.065, 1.91), (0.128, 0.023, 0.173), BLACK)
            if self.traffic:
                metal.box((0.711, 1.093, 1.91), (0.104, 0.042, 0.141), 0xD1AD79)
            else:
                metal.loft(
                    [
                        (1.831, 0.055, 1.074, 1.094, 0.711),
                        (1.867, 0.057, 1.074, 1.12, 0.711),
                        (1.958, 0.054, 1.074, 1.123, 0.711),
                        (1.99, 0.048, 1.074, 1.102, 0.711),
                    ],
                    0xBDD0D8,
                    sides=self.count(16, 8, 0),
                    power=0.44,
                )
                metal.box((0.711, 1.091, 1.991), (0.077, 0.012, 0.003), 0xFF9F44)
            lamp = V((0.641, 0.906, 2.216))
            sides = self.count(52, 28, 16)
            trim.polygon(circle(lamp, 0.143, sides), Z, BLACK)
            ring(p["Headlight"], lamp + 0.01 * Z, 0.114, 0.099, WHITE, sides)
            p["Headlight"].polygon(circle(lamp + Z * 0.022, 0.044, sides), Z)
            if not self.traffic:
                ring(metal, lamp + 0.006 * Z, 0.136, 0.128, 0x535866, sides)
                ring(metal, lamp + 0.01 * Z, 0.097, 0.089, STEEL, sides)
                ring(metal, lamp + 0.018 * Z, 0.064, 0.046, CHROME, sides)
                for h in (-0.069, 0.069):
                    metal.box(lamp + Y * h + Z * 0.012, (0.127, 0.014, 0.006), STEEL)
                    for x in (-0.041, -0.014, 0.014, 0.041):
                        p["Headlight"].box(
                            lamp + Y * h + Z * 0.016 + X * x, (0.019, 0.009, 0.005)
                        )
        panel(paint, (0, 0.904, 2.192), 0.971, 0.404, 0.058, WHITE, 0.051, n=n)
        panel(trim, (0, 0.907, 2.204), 0.928, 0.356, 0.055, BLACK, 0.024, n=n)
        panel(trim, (0, 0.907, 2.211), 0.875, 0.32, 0.039, 0x050609, n=n)
        with p.pair():
            for i in range(7):
                x = 0.061 * (i + 0.79)
                if i < 2:
                    h = 0.04 if not i else 0.081
                    centers = [0.907 - 0.151 + h / 2, 0.907 + 0.151 - h / 2]
                else:
                    h = 0.302 if i < 6 else 0.274
                    centers = [0.907]
                for y in centers:
                    if self.mobile:
                        panel(metal, (x, y, 2.217), 0.013, h, 0, STEEL, n=0)
                    else:
                        metal.loft(
                            [
                                (2.212, 0.008, y - h / 2, y + h / 2, x),
                                (2.228, 0.004, y - h / 2, y + h / 2, x),
                            ],
                            0xB7BFC7,
                            sides=8,
                            power=0.24,
                        )
        trim.polygon(circle((0, 0.907, 2.232), 0.131, self.count(52, 28, 16)), Z, BLACK)
        self.star(p, 0, 0.907, 2.24, 0.122)
        if not self.traffic:
            for y in samples(0.781, 1.026, 6):
                trim.box((0, y, 2.214), (0.808, 0.005, 0.004), CARBON)
            self.star(p, 0, 1.102, 2.194, 0.023)
            trim.box((0, 1.182, 1.005), (0.673, 0.019, 0.116), OBSIDIAN)
            for x in samples(-0.32, 0.32, 21):
                trim.box((x, 1.193, 1.005), (0.012, 0.004, 0.091), 0x373B41)

        # sculpt the bumper independently of the upright radiator.
        paint.loft(
            [
                (2.014, 0.912, 0.386, 0.676),
                (2.192, 0.95, 0.368, 0.69),
                (2.29, 0.905, 0.379, 0.684),
                (2.322, 0.859, 0.412, 0.653),
            ],
            sides=self.count(36, 24, 16),
            power=0.23,
        )
        panel(trim, (0, 0.558, 2.325), 0.775, 0.191, 0.028, BLACK, 0.019, n=n)
        with p.pair():
            panel(trim, (0.676, 0.539, 2.325), 0.344, 0.202, 0.059, BLACK, 0.071, n=n)
            panel(
                metal, (0.676, 0.55, 2.329), 0.337, 0.031, 0.007, 0x68707C, n=min(n, 2)
            )
            if not self.traffic:
                panel(
                    trim, (0.444, 0.574, 2.325), 0.083, 0.178, 0.009, CARBON, 0.01, n=1
                )
                for y in samples(0.469, 0.611, 6):
                    w = 0.152 - 1.9 * (y - 0.538) ** 2
                    panel(trim, (0.676, y, 2.327), 2 * w, 0.005, 0, 0x292E38, n=0)
                    panel(trim, (0.186, y, 2.327), 0.372, 0.005, 0, 0x252A31, n=0)
        trim.box((0, 0.405, 2.27), (0.982, 0.038, 0.109), OBSIDIAN)
        if not self.traffic:
            panel(trim, (0, 0.62, 2.346), 0.43, 0.111, 0.012, CARBON, 0.019)
            for i in range(4):
                x = -0.187 + i * 0.018
                metal.polygon(
                    [
                        (x, 0.593, 2.349),
                        (x + 0.012, 0.593, 2.349),
                        (x + 0.036, 0.647, 2.349),
                        (x + 0.024, 0.647, 2.349),
                    ],
                    Z,
                    CHROME,
                )
            lettering(
                metal,
                "AMG",
                (0.045, 0.62, 2.349),
                0.263,
                0.054,
                front=True,
                italic=0.239,
            )

    def tail(self, p):
        paint, trim, metal = p["Paint"], p["Trim"], p["Metal"]
        n = self.count(5, 3, 1)
        paint.grid(
            [
                [(-w, y, -2.143), (w, y, -2.143)]
                for y, w in (
                    (0.48, 0.881),
                    (0.98, 0.886),
                    (1.056, 0.88),
                    (1.171, 0.88),
                    (1.19, 0.876),
                )
            ],
            -Z,
        )
        paint.loft(
            [
                (-2.284, 0.841, 0.421, 0.64),
                (-2.252, 0.909, 0.386, 0.661),
                (-2.137, 0.951, 0.377, 0.654),
                (-2.045, 0.926, 0.39, 0.646),
            ],
            sides=self.count(36, 24, 16),
            power=0.229,
        )
        panel(trim, (0, 0.56, -2.289), 0.462, 0.181, 0.025, BLACK, 0.012, -Z, n)
        if self.traffic:
            panel(trim, (0, 0.563, -2.293), 0.327, 0.157, 0, 0xBDBEBA, axis=-Z, n=0)
            panel(
                trim, (-0.433, 0.966, -2.162), 0.174, 0.053, 0.017, BLACK, 0.02, -Z, n
            )
            panel(trim, (0, 1.79, -2.076), 0.456, 0.024, 0, 0x8B0A17, axis=-Z, n=0)
        trim.box((0, 0.653, -2.186), (1.223, 0.019, 0.169), OBSIDIAN)
        with p.pair():
            light = V((0.706, 0.739, -2.179))
            panel(trim, light, 0.285, 0.126, 0.029, BLACK, 0.048, -Z, n)
            panel(trim, light - 0.008 * Z, 0.258, 0.099, 0.022, 0x821220, axis=-Z, n=n)

            # open-ended led strip wrapping around the outboard end of the lens.
            def lens(w, h, r):
                points = list(rounded(w, h, r, n))
                return [
                    light + X * x + Y * y - Z * 0.011
                    for x, y in [(-0.113, -h / 2), (-0.061, -h / 2)]
                    + points[-(n + 1) :]
                    + points[: n + 1]
                    + [(-0.061, h / 2), (-0.113, h / 2)]
                ]

            p["Brakelight"].grid(
                [lens(0.249, 0.089, 0.023), lens(0.217, 0.059, 0.012)],
                colour=0xFF1927,
                flip=True,
            )
            if not self.traffic:
                metal.box((0.705, 0.739, -2.19), (0.182, 0.019, 0.007), 0xADB3C1)
                trim.box((0.687, 0.576, -2.288), (0.197, 0.023, 0.011), 0xAE0B14)
                panel(
                    trim,
                    (0.413, 0.551, -2.297),
                    0.092,
                    0.167,
                    0.009,
                    OBSIDIAN,
                    0.027,
                    -Z,
                    n,
                )
                trim.box((0.574, 0.923, -2.151), (0.008, 0.536, 0.016), BLACK)
        if not self.traffic:
            trim.box((0, 1.791, -2.061), (0.503, 0.039, 0.021), OBSIDIAN)
            p["Brakelight"].box((0, 1.792, -2.075), (0.448, 0.019, 0.011), 0xBF0C17)
            for y in (0.845, 1.314):
                panel(
                    paint, (0.578, y, -2.179), 0.086, 0.071, 0.014, WHITE, 0.077, -Z, n
                )
                trim.tube(
                    [(0.585, y - 0.045, -2.188), (0.585, y + 0.045, -2.188)],
                    0.013,
                    CARBON,
                    8,
                    caps=True,
                )
            panel(
                trim, (-0.439, 0.965, -2.16), 0.19, 0.083, 0.022, CARBON, 0.025, -Z, n
            )
            panel(
                trim, (-0.439, 0.968, -2.19), 0.179, 0.032, 0.012, BLACK, 0.041, -Z, n
            )
            lettering(metal, "AMG", (0.686, 0.934, -2.151), 0.164, 0.029, italic=0.282)
            lettering(metal, "G 63", (-0.701, 0.934, -2.151), 0.151, 0.031)
            for i in range(4):
                x = 0.784 + i * 0.013
                metal.polygon(
                    [
                        (x, 0.919, -2.151),
                        (x + 0.008, 0.919, -2.151),
                        (x, 0.949, -2.151),
                        (x - 0.008, 0.949, -2.151),
                    ],
                    -Z,
                    CHROME,
                )
        # the spare sits left of centre to clear the latch on the side-hinged gate.
        x, y = 0.148, 1.138
        trim.box((x, y, -2.166), (0.343, 0.242, 0.104), BLACK)
        sides = self.count(72, 40, 24)
        sections = [(-2.534, 0.343), (-2.492, 0.396), (-2.232, 0.396), (-2.16, 0.347)]
        if not self.traffic:
            sections = [
                (-2.535, 0.33),
                (-2.526, 0.365),
                (-2.503, 0.387),
                (-2.473, 0.399),
                (-2.249, 0.399),
                (-2.217, 0.394),
                (-2.181, 0.373),
                (-2.153, 0.344),
            ]
        metal.loft(
            [(z, r, y - r, y + r, x) for z, r in sections], 0x555C66, sides=sides
        )
        trim.polygon(circle((x, y, -2.536), 0.344, sides), -Z, OBSIDIAN)
        if not self.traffic:
            ring(metal, (x, y, -2.537), 0.352, 0.339, 0x2E3138, sides, True)
            ring(metal, (x, y, -2.538), 0.338, 0.336, 0x9099A3, sides, True)
            for dy in (-0.059, 0.059):
                trim.box((x - 0.166, y + dy, -2.539), (0.321, 0.006, 0.004), 0x363B41)
        self.star(p, x, y, -2.544, 0.063, True)


def build(parts, spec, mobile, traffic=False):
    shell = GClass(spec, mobile, traffic)
    shell.shape = replace(shell.shape, height=1.91)
    shell.body(parts)
    shell.cabin(parts)
    shell.nose(parts)
    shell.tail(parts)
