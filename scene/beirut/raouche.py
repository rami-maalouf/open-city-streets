"""the pigeon rocks of raouche: a block with a gate and a fin beside it, in the open sea.

the survey gives the line where they leave the water. everything above it is carved here
from a solid: beds of hard and soft limestone, cracks from top to bottom, a notch that
the waves cut, and a gate that opens to whoever comes up the corniche.
"""

import math

import numpy as np
from shapely import Polygon, affinity, contains_xy, distance, points

# metres above the water. the gate goes through this place beside the middle of the block, in
# this direction from south to east, half as wide as this, up to its arch.
BLOCK = {"high": 41, "gate": ((-3.6, 0), 1.22), "wide": 4.3, "arch": 15.5}
FIN = {"high": 34, "lean": (-0.13, -0.1)}
STUMP = {"high": 5}
# the size of one facet.
ACROSS, UP = 2, 1.12


def noise(seed):
    # smooth waves in a few directions. they repeat nowhere on a rock.
    rng = np.random.default_rng(seed)
    ways = rng.normal(size=(9, 3))
    ways /= np.linalg.norm(ways, axis=1, keepdims=True)
    turns = rng.uniform(0, math.tau, 9)

    def at(x, y, z, size):
        total = 0
        for (a, b, c), turn in zip(ways, turns):
            total = total + np.sin((a * x + b * y + c * z) * (4.4 / size) + turn)
        return total / 4.5

    return at


def beds(high, seed):
    # how far each bed stands out. soft ones lie back behind the hard ones above and below.
    rng = np.random.default_rng(seed)
    edges, depth = [-4.0], []
    while edges[-1] < high + 6:
        hard = len(depth) % 2
        edges.append(
            edges[-1] + (rng.uniform(1.5, 3.4) if hard else rng.uniform(0.6, 1.3))
        )
        depth.append(rng.uniform(0.1, 0.65) if hard else rng.uniform(-0.75, -0.2))
    return lambda z: np.asarray(depth)[
        np.clip(np.searchsorted(edges, z) - 1, 0, len(depth) - 1)
    ]


def solid(shape, high, seed, lean=(0, 0), gate=None, wide=0, arch=0):
    x0, y0, x1, y1 = shape.buffer(6 + high * max(map(abs, lean))).bounds
    xs, ys = np.arange(x0, x1, ACROSS), np.arange(y0, y1, ACROSS)
    zs = np.arange(-2.2, high + 4, UP)
    x, y, z = np.meshgrid(xs, ys, zs, indexing="ij")
    t = np.clip(z / high, 0, 1.2)
    # the walls lean, so look for the line of the survey below each point.
    u, v = x - lean[0] * z, y - lean[1] * z
    far = distance(points(u, v), shape.exterior)
    inside = np.where(contains_xy(shape, u, v), far, -far)
    room = far[contains_xy(shape, u, v)].max()
    rough, crack, bed = noise(seed), noise(seed + 1), beds(high, seed)
    # a foot in the water, steep walls, and a flat head with a round edge.
    back = 0.2 * room * np.clip(t / 0.35, 0, 1) ** 0.8 + 0.14 * room * t
    back += 0.95 * room * np.clip((t - 0.8) / 0.24, 0, 1) ** 3.4
    # the waves have cut a notch, and the ledge below it is hardly wet.
    back += 1.9 * np.exp(-(((z - 1.5) / 1.1) ** 2)) - 0.9 * np.exp(
        -(((z + 0.4) / 0.7) ** 2)
    )
    body = inside - back + 1.7 * rough(x, y, z * 0.7, 15) + 0.55 * rough(x, y, z, 5)
    body += bed(z + 0.9 * rough(x, y, z, 24)) * (0.75 + 0.5 * rough(y, x, z, 9))
    body -= 1.5 * np.clip(1 - np.abs(crack(x, y, z * 0.12, 11)) * 5, 0, 1)
    if gate:
        (ax, ay), way = gate
        along = (x - ax) * math.cos(way) + (y - ay) * math.sin(way)
        side = (x - ax) * math.sin(way) - (y - ay) * math.cos(way)
        # towards the land the block ends in a low prow.
        slope = 0.42 * (high - 2.3 * np.clip(along - 9, 0, None) - z)
        body = np.minimum(
            body, slope + 1.2 * rough(x, y, z, 7) + bed(z + rough(x, y, z, 20))
        )
        # a pointed window: the beds in its roof have broken off one after the other. it
        # widens to both sides, so you look through it for a while as you drive past.
        room = wide + 0.09 * np.abs(along)
        roof = arch * (1 - np.abs(side / room) ** 1.7) - z
        body = np.minimum(
            body, -np.minimum(room - np.abs(side), roof) - 0.5 * rough(x, y, z, 6)
        )
    return xs, ys, zs, body


def skin(xs, ys, zs, body):
    # surface nets: one corner in every cell that the surface crosses, one facet for every
    # edge of the grid that it cuts.
    full = body > 0
    total, count = (
        np.zeros([n - 1 for n in body.shape] + [3]),
        np.zeros([n - 1 for n in body.shape]),
    )
    grid = np.stack(np.meshgrid(xs, ys, zs, indexing="ij"), -1)
    corner = lambda a: tuple(slice(k, n - 1 + k) for k, n in zip(a, body.shape))
    for axis in range(3):
        for i in (0, 1):
            for j in (0, 1):
                a = [i, j]
                a.insert(axis, 0)
                b = a.copy()
                b[axis] = 1
                a, b = corner(a), corner(b)
                cut = full[a] != full[b]
                part = np.where(cut, body[a] / np.where(cut, body[a] - body[b], 1), 0)[
                    ..., None
                ]
                total += np.where(
                    cut[..., None], grid[a] + (grid[b] - grid[a]) * part, 0
                )
                count += cut
    spots = total / np.maximum(count, 1)[..., None]
    for axis in range(3):
        one = [slice(1, -1)] * 3
        one[axis] = slice(0, -1)
        two = one.copy()
        two[axis] = slice(1, None)
        cut = full[tuple(one)] != full[tuple(two)]
        for where in np.argwhere(cut):
            i = where + 1
            i[axis] -= 1
            p, q = [k for k in range(3) if k != axis]
            loop = []
            for dp, dq in ((0, 0), (1, 0), (1, 1), (0, 1)):
                cell = i.copy()
                cell[p] -= dp
                cell[q] -= dq
                loop.append(spots[tuple(cell)])
            if full[tuple(i)] == (axis == 1):
                loop.reverse()
            yield loop


def rock(b, centre, shape, seed, high, **form):
    patch = noise(seed + 2)
    for loop in skin(*solid(shape, high, seed, **form)):
        middle = sum(loop) / 4
        n = np.cross(loop[2] - loop[0], loop[3] - loop[1])
        up = n[2] / max(np.linalg.norm(n), 1e-6)
        # shrubs cover the head and hang a little way down the walls.
        green = up + 0.35 * patch(*middle, 9) > 0.62 and middle[2] > 0.6 * high
        green |= middle[2] > 0.7 * high and patch(*middle * (1, 1, 0.7), 13) > 0.62
        corners = [
            centre + b.up * p[2] + b.radial(0) * p[0] + b.radial(math.pi / 2) * p[1]
            for p in loop
        ]
        if green:
            b.quad("hedge", *corners, 5)
            continue
        # one picture of the beds goes from the foot to the head. see signs.js.
        along = int(abs(n[0]) > abs(n[1]))
        b.quad("beds", *corners, uv=[(p[along] / 32, p[2] / 48 + 0.0625) for p in loop])


def build(b, sea):
    islands = [Polygon(ring) for ring in sea.interiors]
    for number, island in enumerate(sorted(islands, key=lambda p: -p.area)):
        x, y = island.centroid.coords[0]
        shape = affinity.translate(island, -x, -y).buffer(1.5).buffer(-1.5)
        # the sea goes on below the notch. surf stands around the foot.
        b.surface("lake", island.buffer(2), 0.025, 3.5)
        form = BLOCK if island.area > 1500 else FIN if island.area > 200 else STUMP
        rock(b, b.point((x, y)), shape, 40 + number, **form)
