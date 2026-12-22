"""Pip runs the bee post, a bubble courier with two glass fins."""

from math import cos, pi, sin, tau

from cars import Model
from coachwork import Profile, Shell, clamp
from geometry import WHITE, V, X, Y, Z, mix, samples, signed

spec = Model(
    "avenue",
    "pip.glb",
    (-1.244, 1.222),
    (0.793, 0.789),
    (0.235, 0.223),
    0.339,
    (0, 0.508, -2.042),
    (1, 0.59, 0.022),
)

INK = 0x271D25
BRASS = 0xD99439
CHROME = 0xECDCC6
PAPER = 0xFFF7D5
WAX = 0xD63625
HONEY = 0xF88419
profile = Profile(
    [
        (-2.016, 0.762, 0.811, 0.918),
        (-1.863, 0.876, 0.909, 1.040),
        (-1.650, 0.938, 0.959, 1.110),
        (-1.245, 0.971, 0.986, 1.132),
        (-0.854, 0.946, 0.954, 1.107),
        (-0.242, 0.904, 0.932, 1.078),
        (0.427, 0.909, 0.932, 1.067),
        (0.884, 0.946, 0.949, 1.043),
        (1.205, 0.966, 0.961, 1.037),
        (1.555, 0.950, 0.928, 1.006),
        (1.833, 0.888, 0.857, 0.931),
        (2.002, 0.777, 0.763, 0.854),
    ],
    sill=0.199,
    bow=(0.195, 0.195),
    cowl=(-1.789, 1.23, 0.836),
    roof=(-1.263, 0.579, 0.634),
    height=1.706,
    arch=0.384,
    power=1,
)


def circle(c, r, n=20):
    return [c + r * (X * cos(a) + Y * sin(a)) for a in samples(0, tau, n)[:-1]]


def bezel(surface, c, sections, tint, rear=False):
    sign = -1 if rear else 1
    surface.grid(
        [circle(c + sign * d * Z, r) for r, d in sections],
        colour=tint,
        wrap=True,
        flip=rear,
    )


class Courier(Shell):
    def __init__(self, model, mobile):
        super().__init__(model, mobile)
        self.shape = profile
        self.ends = (profile.sections[0][0], profile.sections[-1][0])

    def panels(self, parts):
        super().panels(parts)
        # tuck the standard undertray up inside the tapered front and tail.
        for point in parts["Trim"].points:
            if abs(point.z) > 1.8 and point.y < profile.sill:
                point.y += 0.08
                point.z *= 0.91

    def depth(self, z, u):
        distance = abs(z - self.ends[z > 0])
        fillet = 1 - min(distance / 0.64, 1)
        return z - (1 if z > 0 else -1) * profile.bow[z > 0] * fillet**2 * abs(u) ** 3.7

    def hood(self, z, u):
        w, belt, h = self.section(z)
        # shoulder turns down into the lower panel with a pronounced rolled edge.
        crown = (1 - abs(u) ** 3.4) ** 0.53
        return V((w * u, mix(belt, h, crown), self.depth(z, u)))

    def flank(self, z, y, off=0):
        w, belt, _ = self.section(z)
        t = clamp((belt - y) / (belt - profile.sill))
        flare = max(0, 1 - min(abs(z - z0) for z0 in self.spec.axles) / 0.71)
        return V(
            (
                w + 0.022 * sin(t * pi * 1.5) - t**6 * (0.083 - 0.052 * flare) + off,
                y,
                self.depth(z, 1),
            )
        )

    def face(self, front, u, y, lift=0):
        z = self.ends[front]
        x = self.flank(z, y).x * u
        t = clamp((self.section(z)[1] - y) / 0.57)
        d = 0.026 * sin(pi * t * 1.2) - 0.062 * t**6
        if not front:
            d *= 1 - clamp((0.4 - abs(u)) * 6)
        return V(
            (x, y, self.depth(z, u) + (1 if front else -1) * (lift + d * (1 - u * u)))
        )

    def dome(self, a, t, off=0):
        # one continuous wraparound windscreen, with the flatter rear for mail.
        x = signed(cos(a), 0.59)
        z = signed(sin(a), 0.59)
        z0 = mix(*profile.cowl[:2], (z + 1) * 0.5)
        z1 = mix(*profile.roof[:2], (z + 1) * 0.5)
        belt = self.hood(z0, x * profile.cowl[2] / self.section(z0)[0])
        w = mix(profile.cowl[2], profile.roof[2], t**1.75) + off
        y = mix(belt.y - 0.056, profile.height - 0.08 - 0.047 * z * z, t) + 0.029 * sin(
            pi * t
        )
        return V((x * w, y, mix(z0, z1, t**1.45) + z * off))

    def cabin(self, p):
        paint, glass, trim = p["Paint"], p["Glass"], p["Trim"]
        sections = [
            (-pi / 2, -0.837, glass, 0x253F52),
            (-0.837, -0.5, paint, WHITE),
            (-0.5, -0.194, glass, 0x253F52),
            (-0.194, -0.133, trim, INK),
            (-0.133, 0.737, glass, 0x253F52),
            (0.737, 0.815, paint, WHITE),
            (0.815, pi / 2, glass, 0x253F52),
        ]
        with p.pair():
            az = []
            for a, b, part, tint in sections:
                angles = samples(a, b, max(2, round((b - a) * 8)))
                az += angles[:-1]
                vertical = [0.151, 0.304, 0.48, 0.66, 0.799, 0.913]
                normal = cos((a + b) / 2) * X + sin((a + b) / 2) * Z
                part.grid(
                    [[self.dome(u, t) for u in angles] for t in vertical], normal, tint
                )
                if part == paint:
                    for u in [a, b]:
                        trim.tube(
                            [self.dome(u, t, 0.002) for t in vertical], 0.011, INK, 5
                        )
            az.append(pi / 2)
            for part, heights, tint in [
                (paint, [0, 0.12], WHITE),
                (trim, [0.12, 0.151], INK),
                (trim, [0.913, 0.947], INK),
                (paint, [0.947, 1], WHITE),
            ]:
                part.grid([[self.dome(u, t) for u in az] for t in heights], X, tint)
            p["Metal"].tube([self.dome(u, 0.126, 0.005) for u in az], 0.014, CHROME, 5)
            # the crown uses the same arc stations as the glass.
            rows = []
            for scale in [1, 0.91, 0.776, 0.6, 0.39, 0.18, 0]:
                row = []
                for a in az:
                    v = self.dome(a, 1)
                    row.append(
                        (
                            v.x * scale,
                            profile.height
                            - (profile.height - v.y) * (1 - (1 - scale**3) ** 0.54),
                            mix(-0.342, v.z, scale),
                        )
                    )
                rows.append(row)
            paint.grid(rows, flip=True)
        # warm upholstery under the bubble and a dark luggage compartment.
        cockpit = p["Cockpit"]
        cockpit.box((0, 1.042, -0.055), (1.3, 0.04, 1.82), INK)
        with p.pair():
            cockpit.loft(
                [
                    (-0.58, 0.216, 1.025, 1.415, 0.365),
                    (-0.504, 0.229, 1.024, 1.432, 0.365),
                    (-0.357, 0.209, 1.03, 1.39, 0.365),
                ],
                0x90542D,
                sides=12,
                power=0.46,
            )
            cockpit.ellipsoid(
                (0.366, 1.453, -0.488),
                (0.169, 0.102, 0.082),
                0xD68C47,
                sides=12,
                steps=7,
            )
        cockpit.box((0, 1.089, -1.11), (1.33, 0.158, 0.835), INK)

    def facework(self, p):
        paint, trim, metal = p["Paint"], p["Trim"], p["Metal"]
        eye = p["Eyes"]
        with p.pair():
            # nacelles and lamp rings stay in place while the lenses blink.
            c = V((0.436, 0.886, 1.962))
            paint.loft(
                [
                    (z, w, 0.875 - h, 0.875 + h, 0.436)
                    for z, w, h in [
                        (1.189, 0.166, 0.118),
                        (1.435, 0.236, 0.198),
                        (1.71, 0.266, 0.25),
                        (1.865, 0.278, 0.272),
                        (1.963, 0.267, 0.265),
                        (2.026, 0.244, 0.245),
                    ]
                ],
                sides=20,
            )
            bezel(
                trim,
                c,
                [(0.254, 0.05), (0.249, 0.08), (0.224, 0.089), (0.21, 0.085)],
                INK,
            )
            bezel(metal, c, [(0.246, 0.081), (0.241, 0.091), (0.234, 0.091)], CHROME)
            bezel(p["Headlight"], c, [(0.233, 0.092), (0.215, 0.094)], PAPER)
            trim.polygon(circle(c + 0.087 * Z, 0.222), Z, INK)
            # the warm sclera and iris share one domed surface with one glint pass.
            layers = [
                (0.207, 0.089, 0xFFF9E7),
                (0.198, 0.113, 0xFFF9E7),
                (0.169, 0.132, 0xFFF9E7),
                (0.161, 0.132, 0x221624),
                (0.15, 0.137, 0x231628),
                (0.144, 0.145, 0xAC5628),
                (0.12, 0.155, 0x753A22),
                (0.114, 0.158, 0x130E1E),
                (0.085, 0.166, 0x130F1D),
                (0.044, 0.174, 0x151121),
                (0.001, 0.177, 0x151124),
            ]
            eye.grid(
                [
                    [
                        c
                        + V(
                            (r * cos(a) - 0.022 * clamp((0.21 - r) * 19), r * sin(a), z)
                        )
                        for a in samples(0, tau, 20)[:-1]
                    ]
                    for r, z, _ in layers
                ],
                wrap=True,
                colour=lambda i, j: layers[i][2],
            )
            trim.tube(
                [
                    c + 0.284 * (cos(a) * X + sin(a) * Y) - 0.045 * Z
                    for a in samples(1.20, 1.96, 9)
                ],
                0.018,
                INK,
                7,
                caps=True,
            )
            for x, y, r in [
                (0.72, 0.614, 0.038),
                (0.631, 0.578, 0.018),
                (0.80, 0.548, 0.024),
            ]:
                trim.ellipsoid(
                    self.face(True, x, y, 0.011),
                    (r, r, 0.019),
                    HONEY,
                    sides=10,
                    steps=4,
                )
        for side in [-1, 1]:
            q = V((0.414 * side, 0.886, 2.056))
            for dx, dy, dz, r in [
                (-0.047, 0.065, 0.074, 0.039),
                (0.061, -0.014, 0.076, 0.016),
            ]:
                eye.ellipsoid(
                    q + V((dx, dy, dz)), (r, r, 0.015), WHITE, sides=10, steps=4
                )

        def smile(u, t, d=0.018):
            top = 0.549 + 0.085 * u * u
            return self.face(True, u * 0.482, top - 0.144 * (1 - u * u) ** 1.02 * t, d)

        strip = samples(-1, 1, 16)
        trim.grid([[smile(u, t) for t in [0, 0.5, 1]] for u in strip], Z, INK)
        trim.tube([smile(u, 0) for u in strip], 0.013, INK, 5)
        for u in [-1, 1]:
            trim.ellipsoid(smile(u, 0), (0.025, 0.024, 0.019), INK, sides=10, steps=4)
        trim.grid(
            [
                [smile(0.58 * u, t, 0.026) for t in [0.54 + 0.46 * u * u, 0.999]]
                for u in samples(-1, 1, 14)
            ],
            Z,
            0xDC483C,
        )
        # rolled front apron and two polished quarter bumpers.
        with p.pair():
            arc = samples(0.491, 0.966, 8)
            trim.tube(
                [self.face(True, u, 0.39, 0.011) for u in arc],
                (0.064, 0.055),
                INK,
                8,
                caps=True,
            )
            metal.tube(
                [self.face(True, u, 0.407, 0.054) for u in arc],
                (0.031, 0.029),
                CHROME,
                8,
                caps=True,
            )
        trim.tube(
            [self.face(True, u, 0.284, 0.02) for u in strip],
            (0.038, 0.064),
            INK,
            8,
            caps=True,
        )

    def post(self, p):
        trim, metal = p["Trim"], p["Metal"]
        with p.pair():
            # two diagonal bee bands follow the shoulder, and clear the wheel arch.
            for lo, hi in [(-1.597, -1.374), (-1.215, -0.985)]:
                rows = []
                for t in samples(0, 1, 5):
                    row = []
                    for z0 in samples(lo, hi, 3):
                        z = z0 - 0.325 * t
                        y = max(
                            0.223, 0.348 + (max(0, 0.429**2 - (z + 1.244) ** 2)) ** 0.5
                        )
                        row.append(self.flank(z, mix(self.section(z)[1], y, t), 0.006))
                    rows.append(row)
                trim.grid(rows, X, INK)
                trim.grid(
                    [
                        [
                            self.hood(z, u)
                            + V((0.006 * u, 0.007 * min(1, 20 * (1 - u)), 0))
                            for u in [0.68, 0.818, 0.916, 0.975, 0.99, 1]
                        ]
                        for z in samples(lo, hi, 3)
                    ],
                    Y,
                    INK,
                )
            trim.tube(
                [
                    self.flank(z, y, 0.006)
                    for z, y in [
                        (-0.584, 0.941),
                        (-0.537, 0.838),
                        (-0.508, 0.707),
                        (-0.486, 0.465),
                        (-0.456, 0.353),
                        (-0.397, 0.319),
                        (-0.26, 0.312),
                        (0.141, 0.312),
                        (0.495, 0.312),
                        (0.57, 0.354),
                        (0.616, 0.475),
                        (0.65, 0.754),
                        (0.65, 0.947),
                    ]
                ],
                0.005,
                INK,
                5,
            )
            metal.tube(
                [self.flank(z, 0.879, 0.019) for z in [-0.429, -0.39, -0.267]],
                0.019,
                CHROME,
                7,
                caps=True,
            )

            # the courier's wax-sealed envelope with three swept speed lines.
            def stamp(u, v, d=0.011):
                return self.flank(0.057 + u, 0.622 + v + 0.093 * u, d)

            edge = [(-0.253, -0.147), (0.253, -0.147), (0.253, 0.147), (-0.253, 0.147)]
            trim.polygon([stamp(u, v) for u, v in edge], X, PAPER)
            for verts in [
                edge + [edge[0]],
                [(-0.253, 0.147), (0, -0.023), (0.253, 0.147)],
                [(-0.253, -0.147), (-0.065, 0.025)],
                [(0.253, -0.147), (0.065, 0.025)],
            ]:
                trim.tube([stamp(u, v, 0.016) for u, v in verts], 0.011, INK, 5)
            trim.ellipsoid(
                stamp(0, 0, 0.029), (0.015, 0.052, 0.052), WAX, sides=10, steps=4
            )
            for i in range(3):
                y = 0.104 - i * 0.087
                trim.tube(
                    [stamp(u, y) for u in [-0.315, -0.464 - i * 0.034]],
                    0.015,
                    INK,
                    5,
                    caps=True,
                )
            # oval chocolate mirrors and bakelite feelers.
            trim.tube(
                [(0.803, 1.029, 0.665), (0.92, 1.09, 0.622), (0.962, 1.129, 0.566)],
                0.025,
                INK,
            )
            trim.ellipsoid(
                (0.976, 1.15, 0.568), (0.117, 0.081, 0.073), INK, sides=10, steps=4
            )
            metal.ellipsoid(
                (0.976, 1.15, 0.514), (0.104, 0.066, 0.029), 0xB8CBD5, sides=10, steps=4
            )
            root = V((0.34, 1.572, 0.372))
            feeler = [
                root + V((0.061 * t + 0.17 * t * t, 0.362 * t, 0.275 * t))
                for t in samples(0, 1, 10)
            ]
            trim.tube(feeler, 0.021, INK, 8)
            trim.ellipsoid(feeler[-1], (0.069, 0.074, 0.073), INK, sides=12, steps=7)
            metal.ellipsoid(
                root + 0.087 * Y + 0.052 * Z,
                (0.074, 0.041, 0.074),
                BRASS,
                sides=10,
                steps=4,
            )

    def fins(self, p):
        # a pair of jewel-like winglets above the canopy, suspended on short brass pivots.
        with p.pair():
            hinge = V((0.29, 1.70, -0.194))
            p["Metal"].ellipsoid(hinge, (0.094, 0.061, 0.092), BRASS, sides=12, steps=6)
            long = V((0.434, 0.228, -1.142))
            span = V((0.92, 0.25, 0.4))
            normal = span.cross(long).normalized()

            def section(u, t):
                r = 0.224 * (0.47 + 0.53 * u) * (1 - (2 * u - 1) ** 2) ** 0.51
                return hinge + long * u + span * t * r + normal * (1 - t * t) * 0.11 * r

            rows = [
                [section(0.5 + 0.5 * sin(a), t) for t in [-1, 0, 1]]
                for a in samples(-pi / 2, pi / 2, 12)
            ]
            p["Glass"].grid(rows, Y, 0x80E9E9)
            p["Glass"].grid(rows, -Y, 0xA4EAEA)
            for side in [0, -1]:
                p["Metal"].tube([row[side] for row in rows], 0.015, CHROME, 5)
            p["Metal"].tube([row[1] for row in rows], 0.009, CHROME, 4)

    def tail(self, p):
        metal, trim = p["Metal"], p["Trim"]
        trim.box((0, 0.508, -2.022), (0.412, 0.214, 0.034), INK)
        trim.tube(
            [self.face(False, u, 0.331, 0.038) for u in samples(-1, 1, 16)],
            (0.06, 0.079),
            INK,
            8,
            caps=True,
        )
        metal.tube(
            [self.face(False, u, 0.349, 0.107) for u in samples(-1, 1, 16)],
            (0.023, 0.028),
            CHROME,
            7,
            caps=True,
        )
        with p.pair():
            c = self.face(False, 0.778, 0.688, 0.05)
            trim.ellipsoid(c + Z * 0.076, (0.152, 0.162, 0.157), INK, sides=10, steps=4)
            bezel(
                metal,
                c,
                [(0.145, 0.005), (0.134, 0.065), (0.121, 0.073), (0.114, 0.073)],
                CHROME,
                True,
            )
            bezel(
                p["Brakelight"],
                c,
                [(0.119, 0.072), (0.112, 0.087), (0.081, 0.094)],
                WAX,
                True,
            )
            trim.ellipsoid(
                c - 0.085 * Z, (0.083, 0.083, 0.031), 0x700C15, sides=10, steps=4
            )
            for i in range(3):
                trim.tube(
                    [
                        self.face(False, u, 0.746 - i * 0.05, 0.014)
                        for u in [0.115, 0.51 - i * 0.066]
                    ],
                    0.015,
                    INK,
                    5,
                    caps=True,
                )
        # fluted ruby badge on the tail repeats the wax seal on the doors.
        metal.ellipsoid(
            (0, 0.7, -2.024), (0.113, 0.113, 0.032), CHROME, sides=10, steps=4
        )
        trim.ellipsoid((0, 0.7, -2.04), (0.093, 0.093, 0.027), WAX, sides=14, steps=5)
        badge = V((0, 0.7, -2.069))
        metal.polygon(
            [
                badge + x * X + y * Y
                for x, y in [
                    (-0.058, 0.032),
                    (-0.058, -0.032),
                    (0.058, -0.032),
                    (0.058, 0.032),
                ]
            ],
            -Z,
            PAPER,
        )
        trim.tube(
            [
                badge + x * X + y * Y - Z * 0.002
                for x, y in [(-0.057, 0.032), (0, -0.003), (0.057, 0.032)]
            ],
            0.005,
            WAX,
            5,
        )


def build(parts, spec, mobile):
    shell = Courier(spec, mobile)
    shell.panels(parts)
    shell.cabin(parts)
    shell.facework(parts)
    shell.post(parts)
    shell.tail(parts)
    shell.fins(parts)
