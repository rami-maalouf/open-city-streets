"""911 GT3, 992.1. The fixed rear wing and its two mounts share a switchable part."""

from bisect import bisect_left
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
    "vector",
    "porsche-911-gt3.glb",
    (-1.217, 1.24),
    (0.7765, 0.8005),
    (0.315, 0.255),
    0.355,
    (0, 0.457, -2.285),
    (0.73, 0.019, 0.038),
)

# the sections describe the top of the wing at its outer edge and at the
# centre of the nose or engine cover. all heights are measured from the road.
BODY = Profile(
    [
        (-2.254, 0.787, 0.739, 0.779),
        (-2.183, 0.852, 0.756, 0.811),
        (-2.052, 0.901, 0.773, 0.838),
        (-1.821, 0.922, 0.778, 0.859),
        (-1.544, 0.932, 0.791, 0.870),
        (-1.248, 0.936, 0.798, 0.864),
        (-0.976, 0.931, 0.775, 0.840),
        (-0.613, 0.888, 0.734, 0.814),
        (-0.277, 0.859, 0.711, 0.802),
        (0.238, 0.856, 0.703, 0.788),
        (0.640, 0.878, 0.709, 0.780),
        (0.932, 0.915, 0.738, 0.760),
        (1.214, 0.926, 0.759, 0.732),
        (1.427, 0.926, 0.752, 0.709),
        (1.621, 0.911, 0.714, 0.684),
        (1.827, 0.886, 0.658, 0.649),
        (1.977, 0.868, 0.602, 0.596),
        (2.113, 0.860, 0.532, 0.535),
        (2.206, 0.841, 0.479, 0.486),
        (2.248, 0.817, 0.433, 0.447),
    ],
    0.151,
    (0.145, 0.166),
    (-1.718, 0.908, 0.745),
    (-0.557, 0.147, 0.592),
    1.279,
    0.379,
    1.0,
)

# the rear screen runs tangent to the roof and is considerably shallower
# than the windscreen. z, height, half width to the roof rail, corner sweep.
ROOF = [
    (-1.718, 0.859, 0.538, 0.132),
    (-1.641, 0.906, 0.544, 0.114),
    (-1.330, 1.026, 0.551, 0.092),
    (-0.963, 1.156, 0.562, 0.075),
    (-0.674, 1.235, 0.574, 0.057),
    (-0.557, 1.257, 0.580, 0.044),
    (-0.282, 1.279, 0.595, 0.008),
    (-0.005, 1.271, 0.597, -0.035),
    (0.147, 1.237, 0.601, -0.065),
    (0.279, 1.173, 0.609, -0.094),
    (0.602, 0.969, 0.651, -0.122),
    (0.843, 0.821, 0.694, -0.150),
    (0.908, 0.747, 0.709, -0.168),
]


LAMP = V((0.653, 0.634, 1.971))
AXIS = V((0.164, 0.668, 0.733)).normalized()
ACROSS = Y.cross(AXIS).normalized()
UP = AXIS.cross(ACROSS)


class NineEleven(Shell):
    def __init__(self, model, mobile):
        super().__init__(model, mobile)
        self.shape = BODY
        self.ends = (BODY.sections[0][0], BODY.sections[-1][0])

    def hood(self, z, u):
        w, y, h = self.section(z)
        f = abs(u)
        front = clamp((z - 0.49) / 0.64) * clamp((2.26 - z) / 0.24)
        rear = clamp((-z - 0.41) / 0.62) * clamp((z + 2.26) / 0.41)
        # the bonnet falls between two high, round lamp nacelles.
        outer = clamp((f - 0.41 * front) / (0.81 - 0.41 * front))
        crest = y + 0.061 + 0.043 * front + 0.024 * rear
        crown = mix(h, crest, outer * outer * (3 - 2 * outer))
        crown -= 0.018 * front * min(1, (f / 0.5) ** 2) * (1 - outer)
        crown += (
            0.058
            * clamp(1 - ((z - 1.748) / 0.36) ** 2) ** 2
            * clamp(1 - ((f - 0.740) / 0.26) ** 2) ** 2
        )
        crown -= (crest - y) * clamp((f - 0.81) / 0.19) ** 2.45
        depth = self.depth(z, u)
        if z > 1.63:
            # seat the reflector rims in the wings. fall away from the lens
            # plane on the inside, and blend out to the free surface beyond it.
            delta = V((w * f, crown, depth)) - LAMP
            r2 = (delta.dot(ACROSS) / 0.145) ** 2 + (delta.dot(UP) / 0.190) ** 2
            crown -= (
                max(0, delta.dot(AXIS) - 0.015) * clamp((2.04 - r2) / 0.93) / AXIS.y
            )
        return V((w * u, crown, depth))

    def flank(self, z, y, off=0):
        w, belt, _ = self.section(z)
        t = clamp((belt - y) / (belt - BODY.sill))
        door = clamp((0.964 - abs(z)) / 0.44)
        x = (
            w
            + 0.008 * sin(pi * clamp(t / 0.63))
            - 0.045 * clamp((abs(z) - 1.833) / 0.406) * t**2
        )
        x -= door * 0.036 * sin(pi * clamp((t - 0.17) / 0.71)) ** 1.5
        x -= (0.019 + 0.016 * door) * t**4
        return V((x + off, y, self.depth(z, 1)))

    def face(self, front, u, y, lift=0):
        pt = super().face(front, u, y, lift)
        if not front:
            curve = spline(
                [
                    (0.151, -0.054),
                    (0.29, 0.015),
                    (0.33, 0.027),
                    (0.425, -0.001),
                    (0.534, 0.004),
                    (0.585, 0.035),
                    (0.651, 0.009),
                    (0.74, 0),
                ],
                y,
            )[0]
            pt.z -= curve * (1 - u**4)
        return pt

    def skin(self, z, x, lift=0):
        # track the sampled paint surface even on the lower resolution mobile
        # mesh, so panel seams do not disappear under a rapidly curving bonnet.
        u = x / self.section(z)[0]
        j = min(len(self.u) - 1, max(1, bisect_left(self.u, u)))
        a, b = self.u[j - 1], self.u[j]
        return mix(self.hood(z, a), self.hood(z, b), (u - a) / (b - a)) + Y * lift

    def roof(self, z, u):
        h, width, sweep = spline(ROOF, z)
        return V((u * width, h - 0.062 * u**2 - 0.015 * u**8, z + sweep * u**2))

    def canopy(self, s, t, u, offset=0):
        # the cockpit and wipers use the same glass surface as the roof.
        z = mix(mix(*BODY.cowl[:2], s), mix(*BODY.roof[:2], s), t)
        point = self.roof(z, u)
        if 0 < s < 1:
            point.y = mix(self.skin(z, point.x).y, point.y, t)
        return point + offset * Y

    def side(self, z, t):
        rail = self.roof(z, 1)
        base = self.skin(rail.z, 0.748 - 0.034 * clamp(-z - 0.54), -0.019)
        return mix(base, rail, t) + X * (0.020 * sin(pi * t))

    def glasshouse(self, p):
        paint, trim, glass, metal = p["Paint"], p["Trim"], p["Glass"], p["Metal"]
        tint = 0x1A2432
        us = samples(-1, 1, 12 if self.mobile else 20)
        # leave a folded painted margin around each screen.
        panels = [
            (-1.718, -1.643, paint, WHITE),
            (-1.643, -1.620, trim, BLACK),
            (-1.620, -0.624, glass, tint),
            (-0.624, -0.592, trim, BLACK),
            (-0.592, 0.146, paint, WHITE),
            (0.146, 0.180, trim, BLACK),
            (0.180, 0.816, glass, tint),
            (0.816, 0.908, trim, BLACK),
        ]
        stations = []
        for a, b, part, colour in panels:
            zs = samples(a, b, max(1, round((b - a) * (10 if self.mobile else 19))))
            stations.extend(zs[:-1])
            part.grid([[self.roof(z, u) for u in us] for z in zs], Y, colour)
        stations.append(0.908)
        with p.pair():
            # a swept, pinched quarter light terminating in a broad c-pillar.
            outline = [
                (-1.718, 0, 0),
                (-1.304, 0, 0),
                (-1.285, 0.46, 0.46),
                (-1.240, 0.328, 0.603),
                (-1.091, 0.193, 0.734),
                (-0.762, 0.118, 0.849),
                (-0.393, 0.082, 0.896),
                (0.072, 0.084, 0.902),
                (0.440, 0.115, 0.820),
                (0.662, 0.197, 0.650),
                (0.748, 0.387, 0.387),
                (0.764, 0.0, 0.0),
                (0.908, 0.0, 0.0),
            ]
            divider = (-0.380, -0.334)
            zs = sorted(set(stations + [z for z, *_ in outline] + list(divider)))
            for a, b, part in [
                (-1.718, -1.285, paint),
                (-1.285, divider[0], glass),
                (*divider, trim),
                (divider[1], 0.748, glass),
                (0.748, 0.908, paint),
            ]:
                along = [z for z in zs if a <= z <= b]
                if part == paint:
                    paint.grid(
                        [[self.side(z, t) for t in (0, 0.5, 1)] for z in along], X
                    )
                    continue
                rows = []
                for z in along:
                    low, high = spline(outline, z)
                    delta = min(0.034, (high - low) / 4)
                    tiers = [
                        0,
                        low,
                        low + delta,
                        (low + high) / 2,
                        high - delta,
                        high,
                        1,
                    ]
                    rows.append([self.side(z, t) for t in tiers])
                for i, surface in enumerate((paint, trim, part, part, trim, paint)):
                    colour = (
                        WHITE
                        if surface == paint
                        else BLACK
                        if surface == trim
                        else tint
                    )
                    surface.grid([row[i : i + 2] for row in rows], X, colour)
                for index in (1, -2):
                    metal.tube([row[index] for row in rows], 0.006, STEEL, 5)
        if not self.mobile:
            for a, b in [(-0.947, -0.073), (-0.029, 0.877)]:
                trim.tube(
                    [
                        self.roof(0.776 - 0.024 * t, mix(a, b, t)) + Y * 0.009
                        for t in samples(0, 1, 10)
                    ],
                    0.008,
                    BLACK,
                    5,
                )
                trim.tube(
                    [
                        self.roof(0.831, b - 0.075),
                        self.roof(0.768, (a + b) / 2) + Y * 0.015,
                    ],
                    0.009,
                    CARBON,
                    5,
                )

    def doors(self, p):
        trim, paint, metal = p["Trim"], p["Paint"], p["Metal"]
        with p.pair():
            edges = [
                (0.213, -0.404, 0.734),
                (0.226, -0.481, 0.786),
                (0.329, -0.592, 0.804),
                (0.512, -0.655, 0.820),
                (0.655, -0.666, 0.808),
                (0.714, -0.641, 0.775),
            ]
            rows = refine(edges, 2 if self.mobile else 4)
            for i in [1, 2]:
                edge = [self.flank(row[i], row[0], 0.002) for row in rows]
                ref = edge[-1].z
                edge.extend(
                    self.skin(ref, x, 0.002) for x in samples(edge[-1].x, 0.739, 6)
                )
                trim.tube(edge, 0.003, BLACK, 4)
            trim.tube(
                [self.flank(z, 0.213, 0.002) for z in samples(-0.404, 0.734, 11)],
                0.003,
                BLACK,
                4,
            )
            trim.box((0.708, 0.142, 0.018), (0.251, 0.021, 1.625), BLACK)
            handle = self.flank(-0.482, 0.632, 0.002)
            trim.ellipsoid(handle, (0.007, 0.026, 0.108), BLACK, sides=12, steps=6)
            paint.ellipsoid(
                handle + Y * 0.009, (0.012, 0.018, 0.102), sides=12, steps=6
            )
            trim.tube(
                [(0.773, 0.746, 0.504), (0.857, 0.855, 0.495), (0.923, 0.871, 0.492)],
                (0.022, 0.038),
                CARBON,
                8,
            )
            sections = [
                (0.410, 0.090, 0.861, 0.959, 0.930),
                (0.439, 0.108, 0.850, 0.966, 0.928),
                (0.495, 0.105, 0.862, 0.968, 0.928),
                (0.547, 0.078, 0.878, 0.955, 0.923),
                (0.565, 0.027, 0.902, 0.937, 0.917),
            ]
            paint.loft(sections, power=0.78, sides=14)
            trim.loft(
                [(0.403, 0.091, 0.860, 0.958, 0.930), sections[0]],
                BLACK,
                power=0.65,
                sides=14,
            )
            metal.loft(
                [
                    (0.401, 0.081, 0.866, 0.951, 0.930),
                    (0.404, 0.082, 0.866, 0.951, 0.930),
                ],
                STEEL,
                power=0.65,
                sides=14,
            )

    def band(self, part, front, keys, colour, lift):
        rows = [
            [self.face(front, u, y, lift) for y in samples(a, b, 3)]
            for u, a, b in refine(keys, 3 if self.mobile else 4)
        ]
        part.grid(rows, Z if front else -Z, colour)
        return rows

    def headlamp(self, p):
        # an inclined ovoid bucket, polished bezel, two stacked projectors and
        # four isolated light guides. the painted outer annulus returns to the wing.
        paint, trim, metal = p["Paint"], p["Trim"], p["Metal"]
        centre, axis, across, upright = LAMP, AXIS, ACROSS, UP
        angles = samples(0, tau, 20 if self.mobile else 36)[:-1]

        def ring(scale, depth):
            return [
                centre
                + axis * depth
                + scale * (across * (0.145 * cos(a)) + upright * (0.190 * sin(a)))
                for a in angles
            ]

        rim = []
        for i, v in enumerate(ring(1.245, 0)):
            v.z -= 0.106 * max(0, sin(angles[i])) ** 2
            z = v.z
            for _ in range(3):
                z = min(self.ends[1], z + v.z - self.skin(z, v.x).z)
            rim.append(self.skin(z, v.x, -0.008))
        paint.grid(
            [rim, ring(1.09, 0.025), ring(1.04, 0.035), ring(0.992, 0.043)], wrap=True
        )
        trim.grid(
            [ring(1.0, 0.045), ring(0.89, 0.045), ring(0.74, 0.033), ring(0, 0.029)],
            colour=BLACK,
            wrap=True,
        )
        metal.grid(
            [ring(0.960, 0.047), ring(0.924, 0.048), ring(0.889, 0.041)],
            colour=0xA4ACB5,
            wrap=True,
        )
        for dy in (-0.067, 0.064):
            c = centre + axis * 0.042 + upright * dy
            circles = [
                [
                    c + axis * d + r * (across * cos(a) + upright * sin(a))
                    for a in angles[::2]
                ]
                for r, d in [
                    (0.056, 0),
                    (0.049, 0.009),
                    (0.044, 0.015),
                    (0.029, 0.017),
                    (0, 0.022),
                ]
            ]
            metal.grid(circles[:3], colour=STEEL, wrap=True)
            metal.grid(circles[2:], colour=0x32465B, wrap=True)
        for dx in (-0.082, 0.082):
            for dy in (-0.076, 0.076):
                c = centre + across * dx + upright * dy + axis * 0.049
                for part, w, h, d in [
                    (metal, 0.029, 0.016, 0),
                    (p["Headlight"], 0.019, 0.008, 0.003),
                ]:
                    part.polygon(
                        [
                            c + axis * d + across * (w * x) + upright * (h * y)
                            for x, y in [(-1, -0.5), (0.8, -1), (1, 0.6), (-0.8, 1)]
                        ],
                        axis,
                    )

    def nose(self, p):
        trim, paint, metal = p["Trim"], p["Paint"], p["Metal"]
        with p.pair():
            self.headlamp(p)
            lid = [
                (0.94, 0.524),
                (1.318, 0.503),
                (1.70, 0.461),
                (1.905, 0.426),
                (2.08, 0.375),
                (2.126, 0.337),
            ]
            seam = [self.skin(z, x, 0.004) for z, x in refine(lid, 6)]
            seam.extend(self.skin(2.126, x, 0.004) for x in samples(0.33, 0, 5))
            trim.tube(seam, 0.003, BLACK, 4)

            # twin nostrils in the luggage lid, raised along their trailing edges.
            vent = [
                (1.799, 0.143, 0.389, 0.004),
                (1.97, 0.126, 0.36, 0.018),
                (2.065, 0.107, 0.339, 0.037),
            ]
            rows = [
                [self.skin(z, x, y) for x in samples(a, b, 4)]
                for z, a, b, y in refine(vent, 3)
            ]
            paint.grid(rows, Y)
            bottom = [self.skin(2.084, x, 0.004) for x in samples(0.107, 0.339, 4)]
            trim.grid([rows[-1], bottom], Z, BLACK)
            for i in (0, -1):
                paint.grid(
                    [[row[i], row[i] - Y * 0.044] for row in rows], X if i else -X
                )

            # bumper openings follow the plan curvature of the front valance.
            middle = [
                (0, 0.147, 0.343),
                (0.509, 0.155, 0.342),
                (0.609, 0.165, 0.337),
                (0.650, 0.177, 0.303),
                (0.677, 0.197, 0.216),
            ]
            intake = self.band(trim, True, middle, BLACK, 0.014)
            trim.tube([row[-1] for row in intake], 0.010, 0x303238, 5)
            if not self.mobile:
                for u in samples(0.014, 0.606, 17):
                    a, b = spline(middle, u)
                    trim.tube(
                        [self.face(True, u, y, 0.017) for y in samples(a, b, 3)],
                        0.004,
                        CARBON,
                        4,
                    )
            outer = [
                (0.634, 0.374, 0.405),
                (0.758, 0.368, 0.416),
                (0.825, 0.315, 0.426),
                (0.869, 0.151, 0.426),
                (0.952, 0.153, 0.402),
                (0.97, 0.156, 0.229),
            ]
            duct = self.band(trim, True, outer, BLACK, 0.017)
            trim.tube([row[-1] for row in duct], 0.009, CARBON, 6)
            trim.tube(
                [
                    self.flank(z, y, 0.002)
                    for z, y in refine(
                        [
                            (1.612, 0.493),
                            (1.715, 0.492),
                            (1.896, 0.468),
                            (2.117, 0.433),
                        ],
                        3,
                    )
                ],
                0.002,
                BLACK,
                4,
            )
            cheek = [
                (0.656, 0.315, 0.337),
                (0.764, 0.237, 0.338),
                (0.830, 0.165, 0.318),
                (0.863, 0.152, 0.176),
            ]
            paint.grid(
                [
                    [
                        self.face(
                            True,
                            u,
                            mix(a, b, t),
                            0.028 * sin(pi * t) * sin((u - 0.656) / 0.207 * pi) + 0.004,
                        )
                        for t in samples(0, 1, 6)
                    ]
                    for u, a, b in refine(cheek, 3)
                ],
                Z,
            )
            self.band(
                p["Headlight"],
                True,
                [
                    (0.683, 0.389, 0.393),
                    (0.765, 0.382, 0.398),
                    (0.861, 0.387, 0.399),
                    (0.896, 0.390, 0.393),
                ],
                WHITE,
                0.025,
            )
            lip = [self.face(True, u, BODY.sill, 0.042) for u in samples(0, 1, 18)]
            lip.extend(
                self.flank(z, BODY.sill, 0.016) for z in samples(2.214, 1.658, 9)
            )
            trim.tube([v - Y * 0.015 for v in lip], (0.026, 0.051), CARBON, 7)
            trim.grid([lip, [v - V((v.x * 0.23, 0.033, 0.19)) for v in lip]], Y, BLACK)

        # an enamel crest in the narrow strip of paint between the ducts.
        for size, dy, colour in [(0.032, 0.010, 0xDBA644), (0.023, 0.013, 0x6D1E12)]:
            metal.polygon(
                [
                    self.skin(2.058 + a * size, b * size, dy)
                    for a, b in [
                        (-1.1, -1),
                        (-1.4, 0),
                        (-1.1, 1),
                        (0.5, 0.73),
                        (1.4, 0),
                        (0.5, -0.73),
                    ]
                ],
                Y,
                colour,
            )

    def tail(self, p):
        trim, metal, red = p["Trim"], p["Metal"], p["Brakelight"]
        with p.pair():
            housing = [
                (0, 0.653, 0.736),
                (0.384, 0.652, 0.736),
                (0.566, 0.648, 0.731),
                (0.670, 0.617, 0.727),
                (0.857, 0.609, 0.722),
                (0.935, 0.628, 0.715),
                (0.978, 0.690, 0.705),
            ]
            self.band(trim, False, housing, BLACK, 0.008)
            beam = [
                (0, 0.706, 0.721),
                (0.414, 0.705, 0.720),
                (0.740, 0.689, 0.706),
                (0.920, 0.679, 0.701),
                (0.998, 0.688, 0.696),
            ]
            self.band(
                metal,
                False,
                [(u, lo - 0.013, hi + 0.009) for u, lo, hi in beam],
                0x741521,
                0.012,
            )
            self.band(red, False, beam, WHITE, 0.015)
            self.band(
                red,
                False,
                [
                    (0.568, 0.689, 0.692),
                    (0.74, 0.670, 0.684),
                    (0.910, 0.652, 0.676),
                    (0.946, 0.667, 0.674),
                ],
                WHITE,
                0.016,
            )
            self.band(
                metal,
                False,
                [(0.653, 0.640, 0.653), (0.829, 0.629, 0.645), (0.915, 0.642, 0.656)],
                STEEL,
                0.015,
            )
            # wrap the outboard lamp and reflector lenses onto the haunches.
            edge = [
                (-2.254, 0.644, 0.713),
                (-2.129, 0.638, 0.711),
                (-2.009, 0.662, 0.714),
                (-1.894, 0.707, 0.712),
            ]
            trim.grid(
                [
                    [self.flank(z, y, 0.005) for y in (a, b)]
                    for z, a, b in refine(edge, 3)
                ],
                X,
                BLACK,
            )
            corner = self.band(
                trim, False, [(0.911, 0.638, 0.704), (1, 0.644, 0.713)], BLACK, 0.009
            )
            trim.grid(
                [
                    corner[-1],
                    [
                        self.flank(self.ends[0], y, 0.005)
                        for y in samples(0.644, 0.713, 3)
                    ],
                ],
                X,
                BLACK,
            )
            lens = [(-2.254, 0.006), (-2.103, 0.009), (-1.958, 0.002)]
            metal.grid(
                [
                    [self.flank(z, 0.690 + d, 0.009) for d in (-r, r)]
                    for z, r in refine(lens, 3)
                ],
                X,
                0x861326,
            )
            # a shadow line under the raised upper bumper, then the lower reflectors.
            self.band(
                trim,
                False,
                [
                    (0, 0.564, 0.578),
                    (0.622, 0.557, 0.571),
                    (0.836, 0.527, 0.554),
                    (0.92, 0.411, 0.523),
                    (0.966, 0.387, 0.418),
                ],
                CARBON,
                0.007,
            )
            self.band(
                trim,
                False,
                [
                    (0.682, 0.383, 0.387),
                    (0.783, 0.339, 0.388),
                    (0.956, 0.342, 0.398),
                    (0.975, 0.364, 0.389),
                ],
                BLACK,
                0.010,
            )
            self.band(
                metal,
                False,
                [(0.731, 0.376, 0.379), (0.791, 0.350, 0.381), (0.950, 0.354, 0.383)],
                0xBE1421,
                0.019,
            )
            diffuser = [
                (0, 0.131, 0.313),
                (0.27, 0.122, 0.304),
                (0.636, 0.109, 0.293),
                (0.72, 0.114, 0.279),
                (0.797, 0.128, 0.171),
                (1.0, 0.143, 0.149),
            ]
            apron = self.band(trim, False, diffuser, CARBON, 0.021)
            trim.tube([row[-1] for row in apron], 0.011, 0x3B3D44, 6)
            trim.grid([[v[0], v[0] + 0.384 * Z] for v in apron], -Y, BLACK)
            for u in (0.236, 0.414, 0.586, 0.729):
                v = self.face(False, u, 0.179, 0.024)
                tab = [
                    v + V((0, y, z))
                    for y, z in [
                        (-0.079, -0.006),
                        (-0.021, -0.019),
                        (0.080, 0),
                        (-0.066, 0.315),
                    ]
                ]
                trim.solid(tab, [q + 0.011 * X for q in tab], 0x292D35)
            blade = [
                (-2.254, 0.14, 0.20),
                (-2.155, 0.137, 0.225),
                (-1.973, 0.136, 0.226),
                (-1.782, 0.140, 0.178),
                (-1.635, 0.144, 0.151),
            ]
            trim.grid(
                [
                    [self.flank(z, y, 0.009) for y in (a, b)]
                    for z, a, b in refine(blade, 2)
                ],
                X,
                CARBON,
            )
            undertray = [self.flank(z, a, 0.009) for z, a, b in refine(blade, 2)]
            trim.grid([undertray, [(0.601, v.y, v.z) for v in undertray]], -Y, BLACK)
            # twin centre pipes with rolled lips and dark real bores.
            c = V((0.073, 0.209, -2.304))
            angles = samples(0, tau, 16 if self.mobile else 28)[:-1]
            rings = [
                [c + V((r * cos(a), r * sin(a), z)) for a in angles]
                for z, r in [
                    (0.092, 0.063),
                    (0, 0.063),
                    (-0.002, 0.058),
                    (0.009, 0.053),
                    (0.027, 0.052),
                ]
            ]
            metal.grid(rings[:4], wrap=True, flip=True, colour=STEEL)
            trim.grid(rings[3:], wrap=True, flip=True, colour=BLACK)
            trim.polygon(rings[4], -Z, BLACK)
        lettering(metal, "PORSCHE", (0, 0.676, -2.282), 0.631, 0.023)
        trim.box((0, 0.457, -2.267), (0.375, 0.196, 0.028), BLACK)

    def engine_cover(self, p):
        trim, metal, red = p["Trim"], p["Metal"], p["Brakelight"]
        with p.pair():

            def grille(z, x, y=0.016):
                return self.skin(z + 0.058 * (x / 0.52) ** 6, x, y)

            rows = [
                [grille(z, x) for x in samples(0, w, 12)]
                for z, w in [
                    (-2.052, 0.486),
                    (-2.028, 0.515),
                    (-1.886, 0.529),
                    (-1.688, 0.543),
                    (-1.632, 0.533),
                ]
            ]
            trim.grid(rows, Y, BLACK)
            count = 11 if self.mobile else 16
            for x in samples(0.038, 0.488, count - 1):
                spine = [
                    grille(z, x, 0.018)
                    for z in samples(-1.938 if x < 0.125 else -2.031, -1.677, 4)
                ]
                trim.tube(spine, (0.014, 0.006), 0x353941, 5)
            red.tube(
                [grille(z, 0.014, 0.026) for z in samples(-1.928, -1.704, 4)],
                0.007,
                WHITE,
                6,
            )
            cut = [(-2.216, 0.678), (-2.061, 0.594), (-1.936, 0.569), (-1.617, 0.562)]
            trim.tube(
                [self.skin(z, x, 0.002) for z, x in refine(cut, 3)], 0.003, BLACK, 5
            )
        trim.loft(
            [
                (-2.052, 0.103, 0.820, 0.846),
                (-1.966, 0.118, 0.831, 0.892),
                (-1.936, 0.122, 0.841, 0.892),
            ],
            CARBON,
            power=0.37,
            sides=12,
        )
        lettering(
            metal, "GT3", (0, 0.878, -2.007), 0.123, 0.022, italic=0.50, slope=1.87
        )

    def wing(self, part):
        # the stays hook over the top surface, keeping the underside clear.
        w = 0.014
        for x in (-0.392, 0.392):
            profile = [
                (0.836, -1.985, -1.865),
                (0.969, -1.945, -1.871),
                (1.062, -1.951, -1.893),
                (1.114, -1.986, -1.929),
                (1.127, -2.116, -1.956),
                (1.143, -2.094, -2.058),
            ]
            neck = [
                [(x - w, y, a), (x + w, y, a), (x + w, y, b), (x - w, y, b)]
                for y, a, b in refine(profile, 3)
            ]
            part.grid(neck, wrap=True, flip=True, colour=CARBON)
            part.polygon(neck[-1], Y, CARBON)
            part.box((x, 1.103, -2.084), (0.036, 0.064, 0.073), CARBON)
        outline = [
            (-2.262, 1.147),
            (-2.218, 1.125),
            (-2.112, 1.097),
            (-2.011, 1.091),
            (-1.994, 1.076),
            (-2.023, 1.061),
            (-2.133, 1.057),
            (-2.218, 1.093),
            (-2.264, 1.134),
        ]
        foil = [
            [(x, y + 0.034 * x * x, z + 0.042 * x * x) for z, y in outline]
            for x in samples(-0.874, 0.874, 14)
        ]
        part.grid(foil, wrap=True, colour=0x242932)
        for end, dx in [(foil[0], -0.009), (foil[-1], 0.009)]:
            tab = [(x, 1.127 + 1.53 * (y - 1.123), z) for x, y, z in end]
            part.solid(tab, [V(pt) + X * dx for pt in tab], CARBON)


def build(parts, spec, mobile, traffic=False):
    car = NineEleven(spec, mobile)
    car.panels(parts)
    car.glasshouse(parts)
    car.cockpit(parts)
    car.doors(parts)
    car.nose(parts)
    car.tail(parts)
    car.engine_cover(parts)
    car.wing(parts["Wing"])
