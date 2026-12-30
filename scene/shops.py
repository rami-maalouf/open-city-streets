"""keep the shops of a street apart: no two neighbours with one name, one trade or one colour.

a building throws dice for its shops. so its shops change when the dice get another seed.
deck/facade-parts.js throws the same dice.
"""

import json
import math
from collections import defaultdict

# metres between two shops with one name, and between two of the same trade or colour.
apart, beside = 110, 16
tries = 200


def dice(bay, storey, seed):
    h = bay + 64 + (storey + 8 << 8) + (seed << 16) & 0xFFFFFFFF
    h = (h ^ h >> 16) * 0x7FEB352D & 0xFFFFFFFF
    h = (h ^ h >> 15) * 0x846CA68B & 0xFFFFFFFF
    return h ^ h >> 16


def units(street, count):
    """the first bay and the width of every shop, as in bays() of deck/facade-parts.js."""
    if count == 1:
        yield 0, 1
    door = count // 2 if count % 2 else count
    for start, many in ((0, door), (door + 1, count - door - 1)):
        i = 0
        while i < many:
            wide = 1 if street["single"] or i + 1 >= many else 2
            yield start + i, wide
            i += wide


def module(row, wide, die):
    return row["wide" if wide == 2 else "narrow"][int((die & 255) / 255 * 3.99)]


def called(row, die):
    first, many = row["names"]
    return first + (die >> 8 & 255) % many


class Shops:
    """the shops that stand so far. book is the list that scene/modules/sheet.py writes for the city."""

    def __init__(self, book):
        self.book = json.loads(book.read_text())
        self.cells = defaultdict(list)

    def around(self, at):
        """the shops near a place, each with its distance."""
        i, j = (int(n // apart) for n in at)
        for shop in (s for a in (i - 1, i, i + 1) for b in (j - 1, j, j + 1) for s in self.cells[a, b]):
            if (far := math.dist(at, shop[0])) < apart:
                yield far, shop

    def sells(self, module):
        return self.book["modules"][module].get("room") == "shop"

    def shop(self, row, wide, at, die):
        """what these dice put here: a place, a name, a trade and a colour. none for a stair or a hall."""
        if not self.sells(module(row, wide, die)):
            return None
        turn = die >> 8 & 255
        name = called(row, die)
        return at, name, self.book["trades"][name], int(turn / 255 * len(self.book["boards"]))

    def seed(self, walls, first):
        """the best seed for a building with these fronts: both ends, the street, the bays, and the code of the wall."""
        fronts = []
        for a, b, street, count, code in walls:
            row = self.book["streets"][street]
            if any(map(self.sells, row["wide"] + row["narrow"])):
                for bay, wide in units(row, count):
                    at = tuple(a[k] + (b[k] - a[k]) * (bay + wide / 2) / count for k in (0, 1))
                    fronts.append((row, bay, wide, code, at, list(self.around(at))))
        best = (math.inf, first, [])
        # the first try is the seed that the building has.
        for turn in range(tries if fronts else 0):
            seed, mine, price = first + turn * 181 & 511, [], 0
            for row, bay, wide, code, at, others in fronts:
                if shop := self.shop(row, wide, at, dice(bay, -1, seed ^ code >> 6)):
                    price += sum(clash(shop, other, far) for far, other in others)
                    price += sum(clash(shop, other, math.dist(at, other[0])) for other in mine)
                    mine.append(shop)
            best = min(best, (price, seed, mine), key=lambda b: b[0])
            if price < 0.05:
                break
        for shop in best[2]:
            self.cells[tuple(int(n // apart) for n in shop[0])].append(shop)
        return best[1]

    def open(self, walls, seed):
        """the shops of a building with this seed: both ends at the street, the number of the name, and the bay."""
        for a, b, street, count, code in walls:
            row = self.book["streets"][street]
            for bay, wide in units(row, count):
                die = dice(bay, -1, seed ^ code >> 6)
                if self.sells(which := module(row, wide, die)):
                    ends = (tuple(a[k] + (b[k] - a[k]) * at / count for k in (0, 1)) for at in (bay, bay + wide))
                    yield *ends, called(row, die), self.book["modules"][which]


def clash(one, other, far):
    """how much two shops look alike to somebody who sees both."""
    price = 10 * (1 - far / apart) ** 3 if one[1] == other[1] and far < apart else 0
    return price + (1.5 * (one[2] == other[2]) + 0.5 * (one[3] == other[3]) if far < beside else 0)
