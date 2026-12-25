"""the look of each building: the table of its city, what the survey knows about it, and a seed."""

import colorsys
import json
import random
import tomllib
from pathlib import Path

# the finishes of a wall, in the order of the layers of the detail map. see scene/modules/coats.py.
coats = "render", "concrete", "ashlar", "brick", "siding", "metal"
crowns = "flat", "hip", "gable"


def reflect(code):
    """a colour of the table as 5, 6 and 5 bits. the square root keeps the dark ones apart."""
    red, green, blue = (int(code[i : i + 2], 16) / 255 for i in (0, 2, 4))
    # the table is written in display colours, the wall sends back linear light.
    linear = (c / 12.92 if c < 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in (red, green, blue))
    r, g, b = (c**0.5 for c in linear)
    return round(r * 31) << 11 | round(g * 63) << 5 | round(b * 31)


def cold(colour):
    """blue and green are the colours of glass. as a wall only a small house has them."""
    hue, _, strong = colorsys.rgb_to_hls(*(int(colour[i : i + 2], 16) / 255 for i in (0, 2, 4)))
    return 0.2 < hue < 0.75 and strong > 0.1


class Styles:
    def __init__(self, folder):
        self.table = tomllib.loads((folder / "styles.toml").read_text())
        # many towers and sheds look the same all over the world: a style may begin as one of toronto's.
        pattern = tomllib.loads((Path(__file__).parent / "styles.toml").read_text())["style"]
        self.table["style"] = {name: pattern.get(style.pop("like", None), {}) | style for name, style in self.table["style"].items()}
        facts = folder / "facts.json"
        self.facts = json.loads(facts.read_text()) if facts.exists() else {"districts": [], "buildings": {}}
        self.names = list(self.table["style"])
        self.streets = list(self.table["streets"])
        self.areas, self.other = {}, None
        for area, places in self.table["districts"].items():
            if places == "*":
                self.other = area
            self.areas |= dict.fromkeys((p.strip() for p in places.split(",")), area)

    def __getitem__(self, name):
        return self.table["style"][name]

    def fact(self, key, high):
        """the district, floors, year, ground floor, state, use, material and colour of a building."""
        row = [*self.facts["buildings"].get(str(key), [])]
        row += ["", 0, 0, "", "", "", "", ""][len(row) :]
        if row[0] != "":
            row[0] = self.facts["districts"][row[0]]
        blue = row[7] and cold(row[7])
        # the map often gives a tower the colour of its glass, and no word for it.
        if row[6] == "glass" or not row[6] and blue and high > 22:
            # no wall wears the colour of glass, and an old year belongs to the house that stood there before.
            row[2], row[6], row[7] = row[2] if row[2] > 1950 else 0, "glass", "" if blue else row[7]
        return row

    def choose(self, key, high, shops=None):
        """a style, and what stands at the foot of its street fronts.

        shops says whether the map knows a shop here. without such a map the district decides.
        """
        place, floors, year, ground, state, use, made, _ = self.fact(key, high)
        pick = random.Random(key)
        mix = dict(self.table["mix"][self.areas.get(place, self.other)])
        share, market = mix.pop("shops"), mix.pop("street", "shops")
        floors = floors or max(1, round(high / 3.2))
        # some houses are known by sight.
        if known := self.table.get("known", {}).get(str(key)):
            mix = {known: 1}
        # a church or a building site has a style of its own, wherever it stands.
        elif special := [n for n in self.names if {state, use} & set(self[n].get("only", ()))]:
            mix = dict.fromkeys(special, 1)

        def stray(name):
            style = self[name]
            low, top = style["floors"]
            first, last = style.get("years", (0, 9999))
            aged = max(first - year, year - last, 0) / 8 if year else 0
            wrong = 2.5 * (use not in style.get("use", (use,)) and use != "") + 2 * (made not in style.get("made", (made,)) and made != "")
            return max(low - floors, floors - top, 0) + aged + wrong

        # the nearest styles stay when nothing in the district fits the building.
        near = min(map(stray, mix))
        fit = [n for n in mix if stray(n) <= near]
        name = pick.choices(fit, [mix[n] for n in fit])[0]
        style = self[name]
        chance = pick.random()
        if shops is None:
            shops = ground == "shops" or not ground and chance < share
        return name, style.get("shops", market) if shops else style.get("street", "home"), pick
