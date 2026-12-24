"""Production wheel sizes, finishes and centre caps for the shared rig."""

from math import hypot, tau

from geometry import X, samples
from wheels import make_wheel, radial, turn


def wheel(parts, spec, axle, mobile):
    make_wheel(parts, spec, axle, mobile)
    # size the alloys inside the original rolling radius. taper to zero at the tyre shoulder.
    if spec.name == "highland":
        for part in parts.values():
            for p in part.points:
                r = hypot(p.y, p.z)
                scale = 1 + 0.155 * min(1, max(0, (spec.radius - 0.044 - r) / 0.105))
                p.y *= scale
                p.z *= scale

    rim = parts["Rim"]
    x = spec.widths[axle] / 2 + 0.005
    if spec.name == "vector":
        # single centre lock, with a recessed face and hexagonal shoulder.
        turn(
            rim,
            [(x - 0.01, 0.062), (x + 0.002, 0.054), (x + 0.002, 0.031)],
            0x232830,
            20,
        )
        turn(
            rim,
            [(x, 0.041), (x + 0.009, 0.038), (x + 0.009, 0.027)],
            0x717681,
            6,
            smooth=False,
        )
        turn(rim, [(x + 0.01, 0.027), (x + 0.01, 0.001)], 0x13181E, 16)
        return

    # dark pockets under the machined edges of the split spokes.
    for i, colour in enumerate(rim.colours):
        if colour == 0xB9BEC5:
            rim.colours[i] = 0x494F5A
        elif colour == 0xD0D6DF:
            rim.colours[i] = 0x949BA7 if spec.name == "avenue" else 0x626973
    if spec.name == "avenue":
        parts["Calliper"].colours[:] = [0x264CA3] * len(parts["Calliper"].points)
        for i in range(4):
            angles = samples(i * tau / 4, (i + 1) * tau / 4, 4)
            rim.polygon(
                [(x, 0, 0), *(radial(x, 0.021, a) for a in angles)],
                X,
                0xEDF3FA if i % 2 else 0x1673BA,
            )
    else:
        turn(rim, [(x, 0.026), (x, 0.023)], 0xD7E1E9, 20)
        for a in samples(0, tau, 3)[:-1]:
            rim.polygon(
                [
                    radial(x, 0.008, a - 0.5),
                    radial(x, 0.025, a),
                    radial(x, 0.008, a + 0.5),
                    (x, 0, 0),
                ],
                X,
                0xE2E9F1,
            )
