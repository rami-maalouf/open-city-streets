"""the quarter behind kassir sweets, measured by hand: sidon-quarter.json becomes houses, ground, trees, cars and walls.

every place in the file is in metres from its origin, south and west like all others of the game. a house has its outline
on the ground, its floors, the tone of its render, and for each wall what a picture shows on it: b for a balcony from one
part of the wall to another, w for a column of windows, s for the light of a staircase and n for a bare wall. a wall
without a word was in no picture, and the game gives it a front of its own.

sidon-fronts.json has what the pictures of the street show, by the name of the house: colours, cloths, shutters and the
boards of the shops. all of it goes to the game as it is, except the floors, the ground floor and the words of the walls,
which take the place of what the picture from above led to."""

import json
from itertools import pairwise
from math import cos, dist, pi, sin
from random import Random

import shapely as geo

import town
from town import ROOT

FILE, FRONTS = ROOT / "sidon-quarter.json", ROOT / "sidon-fronts.json"
# outlines of the map that the measured houses replace.
WAYS = {861318551, 861318549, 861318550, 1391761241, 1391804491, 935782987, 834737529, 1549704775, 935782986, 935782988, 861318557, 1333252653, 834737541, 834737540, 935782989, 935782990, 935782985, 834737538, 834737539, 935783002, 935783005, 935783004, 834737537, 1549115337, 1549115338, 1549115339}
# the block with the shop, and the block that a pin of the map asked for.
SHOP_HOUSE, PINNED, SHOP_WIDE = "33", "41", 10.7
GROUND, STOREY, BRIM, ROOM = 4.0, 3.2, 1.0, 3.4
# the tones of the ground in the order of the paint box of the town, see kinds.coat in scene/beirut/deck/sidon.js.
TONES = {"asphalt": 0, "road": 0, "slab": 1, "white": 2, "terra": 3, "sand": 4, "line": 5, "grey": 6, "pink": 7, "soil": 8, "grass": 9, "blue": 10, "concrete": 11, "cobble": 12, "grove": 8}
# how wide the asphalt of a street really is, to each side of its middle.
REACH = {"Mouharram": 5.4, "Seray": 4.3, None: 3.5}
FRAME = [(228, 852), (228, 592), (300, 572), (470, 572), (494, 600), (503, 640), (503, 852)]


def load():
    data, fronts = json.loads(FILE.read_text()), json.loads(FRONTS.read_text())["houses"]
    x0, z0 = data["origin"]
    if strange := fronts.keys() - {house["name"] for house in data["houses"]}:
        raise SystemExit(f"a front without a house: {strange}")
    move = lambda ring: [(x + x0, z + z0) for x, z in ring]
    for house in data["houses"]:
        front = fronts.get(house["name"], {})
        house["walls"] = house.get("walls", {}) | front.pop("walls", {})
        if "metres" in front:
            house.pop("floors", None)
        house |= {key: front.pop(key) for key in ("floors", "ground", "metres") if key in front} | {"front": front}
        house["ring"] = move(house["ring"])
        house["fittings"] = [(kind, move(ring)) for kind, ring in house.get("fittings", [])]
    data["ground"], data["over"] = ([(kind, move(ring)) for kind, ring in data[key]] for key in ("ground", "over"))
    data["walls"] = [(move(line), high) for line, high in data["walls"]]
    for key in ("trees", "cars", "lorries", "shrubs"):
        data[key] = [[row[0] + x0, row[1] + z0, *row[2:]] for row in data[key]]
    data["lines"] = [[a + x0, b + z0, c + x0, d + z0] for a, b, c, d in data["lines"]]
    data["frame"] = geo.Polygon(move(FRAME))
    return data


def top_of(house):
    """from the ground to the edge of its roof."""
    if "metres" in house:
        return house["metres"]
    n = house["floors"]
    return (house.get("ground", GROUND) + house["front"].get("storey", STOREY) * (n - 1) if n > 1 else ROOM) + BRIM


def tiles(shape, least=2, size=128):
    """a shape as pieces without holes, none larger than a square of the town."""
    parts = lambda s, area: [p for p in geo.get_parts(geo.make_valid(s)) if p.geom_type == "Polygon" and p.area > area]
    out = []
    x0, z0, x1, z1 = shape.bounds
    for i in range(int(x0 // size), int(x1 // size) + 1):
        for j in range(int(z0 // size), int(z1 // size) + 1):
            todo = parts(shape.intersection(geo.box(i * size, j * size, (i + 1) * size, (j + 1) * size)), least)
            while todo:
                part = todo.pop()
                if not part.interiors:
                    out.append(part)
                    continue
                x = geo.Polygon(part.interiors[0]).centroid.x
                a, b, c, d = part.bounds
                todo += parts(part.intersection(geo.box(a - 1, b - 1, x, d + 1)), least / 3) + parts(part.intersection(geo.box(x, b - 1, c + 1, d + 1)), least / 3)
    return out


def build(roads, others, edges):
    """`others` are the outlines of the map that stay, and `edges` makes walls for the wheels from a ring."""
    data = load()
    frame, flat = data["frame"], lambda points, digits=2: [round(float(v), digits) for p in points for v in p]
    near = [r for r in roads if r[2] >= 0 and geo.LineString(r[-1]).intersects(frame.buffer(20))]
    # nothing touches the asphalt that the game draws.
    streets = geo.union_all([geo.LineString(r[-1]).buffer(r[1] / 2 + 0.7) for r in near])
    middle = geo.union_all([geo.LineString(r[-1]) for r in near])
    shapes = {h["name"]: geo.Polygon(h["ring"]) for h in data["houses"]}
    solid = geo.union_all([*shapes.values(), *others])
    # a road that the map of the game does not have.
    middle_too = middle.union(geo.union_all([geo.Polygon(ring) for kind, ring in data["ground"] if kind == "road"]))
    houses, walls = [], []
    for house in data["houses"]:
        ring, shape = house["ring"], shapes[house["name"]]
        if not shape.is_valid or shape.intersection(streets).area > 0.05:
            raise SystemExit(f"house {house['name']} stands on a street: {shape.intersection(streets).area:.1f} m2")
        others_here = geo.union_all([s for name, s in shapes.items() if name != house["name"] and s.distance(shape) < 14] or [geo.Polygon()])
        shops, turned = "", 1 if shape.exterior.is_ccw else -1
        for a, b in pairwise([*ring, ring[0]]):
            long = dist(a, b)
            out = ((b[1] - a[1]) / long * turned, -(b[0] - a[0]) / long * turned)
            m = geo.Point((a[0] + b[0]) / 2 + out[0] * 0.3, (a[1] + b[1]) / 2 + out[1] * 0.3)
            sight = geo.LineString([m, (m.x + out[0] * 16, m.y + out[1] * 16)])
            # a wall is a front when it looks at a street and no house stands between them.
            shops += str(int(sight.intersects(middle_too) and not sight.intersects(others_here)))
        fronts = [house.get("walls", {}).get(str(k), "") for k in range(len(ring))]
        # a balcony ends before the asphalt.
        rooms = [round(min(1.45, max(0.4, streets.distance(geo.LineString([a, b])) + 0.4)), 2) for a, b in pairwise([*ring, ring[0]])]
        row = {"name": house["name"], "tone": house["tone"], "roof": TONES[house.get("roof", "white")], "ring": flat(ring), "shops": shops, "walls": fronts, "rooms": rooms}
        row |= {key: house[key] for key in ("floors", "metres", "form", "ground") if key in house}
        row |= {"front": house["front"]} if house["front"] else {}
        row["fittings"] = [[kind, flat(r)] for kind, r in house["fittings"]]
        houses.append(row)
        high = round(top_of(house), 1)
        walls += edges(ring, high)
        core = shape.buffer(-0.8, join_style="mitre")
        for part in geo.get_parts(core):
            walls += [[*(round(float(v), 1) for v in box[:4]), high, round(float(box[4]), 4)] for box in town.boxes(part)] if part.area > 6 else []

    # the ground: each kind of it covers what came before, and the measured houses and the asphalt of the game are left out.
    # past the end of a street that leads nowhere there is ground again.
    ends, bare = [(geo.LineString(r[-1]), r[1] / 2 + 0.7) for r in near], geo.Polygon()
    for k, (line, reach) in enumerate(ends):
        for tip in (geo.Point(line.coords[0]), geo.Point(line.coords[-1])):
            if all(j == k or other.distance(tip) > 1 for j, (other, _) in enumerate(ends)):
                bare = bare.union(tip.buffer(reach + 0.1).difference(line.buffer(reach, cap_style="flat")))
    # it goes on under the houses of the map, whose boxes are a little smaller than their outlines.
    free = streets.difference(bare).union(geo.union_all([*shapes.values()]).buffer(0.02))
    asphalt = geo.union_all([geo.LineString(r[-1]).buffer(next((w for name, w in REACH.items() if name and name in (r[0] or "")), REACH[None])) for r in near])
    layers = [("slab", frame), ("asphalt", asphalt), *((kind, geo.make_valid(geo.Polygon(ring))) for kind, ring in data["ground"])]
    ground, above = [], free
    for kind, shape in reversed(layers):
        for part in tiles(shape.intersection(frame).difference(above), 0.3):
            ground.append([TONES[kind], flat(part.simplify(0.05).exterior.coords[:-1])])
        above = above.union(shape)
    over = [[TONES[kind], flat(part.exterior.coords[:-1])] for kind, ring in data["over"] for part in tiles(geo.Polygon(ring).difference(free))]
    lines = [[round(v, 1) for v in line] for line in data["lines"] if not geo.LineString([line[:2], line[2:]]).intersects(free)]

    for line, high in data["walls"]:
        clear = geo.LineString(line).difference(streets.union(solid.buffer(-0.1)))
        for part in geo.get_parts(clear):
            if part.geom_type == "LineString" and part.length > 0.6:
                walls += edges(list(part.coords), high, 0.25)[: len(part.coords) - 1]
                data.setdefault("fences", []).append([high, flat(part.coords)])

    # cars stand where the picture shows them, at most two steps aside, since the street of the game lies a little beside
    # the real one. what drove in the middle of a street is left to the traffic.
    cars, taken = [], []
    barrier = geo.union_all([geo.LineString(line) for line, _ in data["walls"]]).buffer(0.15)
    busy = geo.union_all([streets.buffer(-0.35), solid, barrier])
    geo.prepare(busy)
    steps = [(0, 0), *((r * cos(k * pi / 8), r * sin(k * pi / 8)) for r in (0.5, 1, 1.5, 2, 2.6) for k in range(16))]
    for x, z, turn, colour in data["cars"]:
        if middle.distance(geo.Point(x, z)) < 1.7:
            continue
        for a, b in steps:
            plan = town.plan(x + a, z + b, 4.6, 1.9, turn)
            if frame.contains(plan) and not busy.intersects(plan) and not any(plan.intersects(o) for o in taken):
                taken.append(plan)
                cars.append([round(x + a, 1), round(z + b, 1), turn, "wsbrgny".index(colour)])
                walls.append([round(x + a, 1), round(z + b, 1), 4.4, 1.8, 1.4, turn])
                break
    lorries = []
    for x, z, turn, long in data["lorries"]:
        lorries.append([round(x, 1), round(z, 1), turn, long])
        walls.append([round(x, 1), round(z, 1), long, 2.4, 3, turn])

    trees = []
    roots = []
    geo.prepare(solid)

    def plant(x, z, kind, high, room, apart=0):
        spot = geo.Point(x, z)
        if streets.distance(spot) < 0.35 or solid.distance(spot) < room or any(dist((x, z), r) < apart for r in roots):
            return
        roots.append((x, z))
        trees.append([round(x, 1), round(z, 1), kind, round(high, 1)])

    for x, z, kind, high in data["trees"]:
        plant(x, z, kind, high, 0.6)
    for x, z in data["shrubs"]:
        plant(x, z, "ficus", 1.7, 0.6)
    # the picture shows one closed roof of leaves over the old garden, so its stems stand by rule.
    random = Random(41)
    for kind, ring in data["ground"]:
        if kind != "grove":
            continue
        shape = geo.Polygon(ring).buffer(-1)
        a, b, c, d = shape.bounds
        for _ in range(14000):
            x, z = random.uniform(a, c), random.uniform(b, d)
            if shape.contains(geo.Point(x, z)):
                plant(x, z, random.choice(["ficus"] * 9 + ["honeyLocust", "umbrellaPine"]), random.uniform(6.5, 11), 2.2, 3.3)
    print(len(houses), "measured houses,", len(ground), "pieces of ground,", len(cars), "of", len(data["cars"]), "cars,", len(trees), "trees")
    return {"houses": houses, "ground": ground + over, "over": len(over), "lines": lines, "fences": data["fences"], "cars": cars, "lorries": lorries, "frame": flat(frame.exterior.coords[:-1])}, trees, walls


def shop_wall():
    """the wall of the shop on the long side of its block towards the garden: from the roastery next door to the clothes shop."""
    (a, b), _, (c, d) = next(h["ring"] for h in load()["houses"] if h["name"] == SHOP_HOUSE)[5:8]
    s = 1 - SHOP_WIDE / dist((a, b), (c, d))
    return (a + (c - a) * s, b + (d - b) * s), (c, d)
