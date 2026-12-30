# /// script
# requires-python = "==3.13.*"
# dependencies = []
# ///
"""keep the real trees of new york, san francisco and calgary, with their species, for the builds of their maps.

usage: uv run scene/editions/street_trees.py <folder with a folder of .csv lists for each city>

each tree.csv has the columns lat, lon, kind, detail, size and source: the latin name and the trunk in centimetres. it joins
the list of the city with the trees of openstreetmap that the list does not know. the result is a trees.json beside the
facts of each city, like the one that scene/trees.py makes for toronto:
{ "kinds": [name, ...], "trees": [[south, east, kind, height], ...] }
in metres. the kinds are those of deck/species.js. an empty name means that nobody wrote the species down, and the page
then chooses one from the streets of the city. beirut and dubai have no such list.
sources and licences are in NOTICES.md.
"""

import csv
import json
import math
import random
import re
import sys
from pathlib import Path

SCENE = Path(__file__).resolve().parents[1]
NORTH = 111100
# the metres in a degree of longitude, and how tall a tree of the city grows beside one of toronto with the same trunk: the
# wind of the ocean and the winters of the prairie keep it lower.
CITIES = {"nyc": (84440, 0.95), "sf": (88080, 0.76), "calgary": (70100, 0.85)}
# what we draw for a genus. a name with a species or a sort goes before the genus alone.
KINDS = {
    "calleryPear": "Pyrus Malus Crataegus Syringa Amelanchier Cornus Cercis Prunus Sorbus Maackia Lagerstroemia Chionanthus Ilex "
    "Eriobotrya Cotoneaster Photinia Rhaphiolepis Citrus Chitalpa Ceanothus Rhamnus Hippophae Elaeagnus Acer_palmatum Acer_ginnala Acer_tataricum "
    "Magnolia Styrax Parrotia",
    "plum": "Prunus_cerasifera Prunus_virginiana Prunus_x Prunus_padus Malus_royalty Fagus_sylvatica_purpurea",
    "silverMaple": "Acer_rubrum Acer_saccharinum Acer_x Acer_freemanii Acer_negundo",
    "norwayMaple": "Acer Liquidambar",
    "honeyLocust": "Gleditsia Gymnocladus Styphnolobium Sophora Robinia Cladrastis Koelreuteria Albizia",
    "londonPlane": "Platanus Liriodendron Catalpa Paulownia",
    "oak": "Quercus Fagus Castanea Aesculus Nyssa",
    "linden": "Tilia Morus Cercidiphyllum Eucommia",
    "elm": "Ulmus Zelkova Celtis Carpinus Ostrya Corylus",
    "ash": "Fraxinus Juglans Carya Ailanthus Phellodendron Pistacia Toona",
    "ginkgo": "Ginkgo",
    "pine": "Pinus Larix Cedrus",
    "spruce": "Picea Abies Pseudotsuga Tsuga Thuja Juniperus Taxus Metasequoia Taxodium Sequoia Sequoiadendron Araucaria Calocedrus",
    "aspen": "Populus_tremuloides Betula",
    "poplar": "Populus Salix Alnus",
    "montereyCypress": "Cupressus Hesperocyparis Cupressocyparis",
    "eucalyptus": "Eucalyptus Corymbia Acacia Agonis Lyonothamnus Geijera Schinus Callistemon Melaleuca Leptospermum",
    "brisbaneBox": "Lophostemon Tristaniopsis Tristania Metrosideros Pittosporum Arbutus Maytenus Ceratonia Olea Ligustrum Laurus Magnolia_grandiflora Myoporum "
    "Lagunaria Syzygium Afrocarpus Podocarpus Cinnamomum Hymenosporum Cupaniopsis Elaeocarpus Dodonaea Persea",
    "ficus": "Ficus",
    "jacaranda": "Jacaranda",
    "canaryPalm": "Phoenix_canariensis Arecaceae",
    "datePalm": "Phoenix",
    "fanPalm": "Washingtonia Trachycarpus Syagrus Brahea Chamaerops Cordyline",
}
kinds = ["", *KINDS]
drawn = {name.replace("_", " ").lower(): kind for kind, names in KINDS.items() for name in names.split()}
# openstreetmap often knows no more than the kind of leaf.
LEAVES = {"palm": dict.fromkeys(CITIES, "canaryPalm"), "needleleaved": {"nyc": "pine", "sf": "montereyCypress", "calgary": "spruce"}}
# the highest that a small one grows, and the metres of a palm, whose trunk says nothing about its height.
LOW = {"calleryPear": 7, "plum": 6.5, "brisbaneBox": 10, "jacaranda": 9, "ficus": 11}
PALMS = {"canaryPalm": (10.5, 14), "datePalm": (7, 11), "fanPalm": (12, 19)}


def kind_of(name, city):
    leaf = re.search(r"leaf_type=(\w+)", name)
    if leaf:
        return LEAVES.get(leaf[1], {}).get(city, "")
    words = name.replace("'", "").lower().split()
    return next((drawn[" ".join(words[:n])] for n in (3, 2, 1) if " ".join(words[:n]) in drawn), "")


def height_of(row, kind, grown, rng):
    """metres for a trunk in centimetres. scene/trees.py has the curve from the trees that toronto has measured."""
    if known := re.search(r"height=(\d+(?:\.\d+)?)", row["detail"]):
        return min(30, float(known[1]))
    if kind in PALMS:
        return rng.uniform(*PALMS[kind])
    # a trunk of nothing or of three metres is a mistake in the list.
    trunk = float(row["size"] or 0)
    tall = 3 + 21 * (1 - math.exp(-min(trunk, 150) / 48)) if trunk else rng.uniform(7, 10)
    return min(LOW.get(kind, 30), tall * grown)


def main(lists):
    for city, (east, grown) in CITIES.items():
        survey = json.loads((SCENE / city / ("midtown" if city == "nyc" else city)).with_suffix(".json").read_text())
        (lat, lon), (x0, y0, x1, y1), rng, trees = survey["origin"], survey["bounds"], random.Random(52), {}
        with (lists / city / "tree.csv").open(encoding="utf-8") as rows:
            for row in csv.DictReader(rows):
                x, y = round((lat - float(row["lat"])) * NORTH, 1), round((float(row["lon"]) - lon) * east, 1)
                if x0 < x < x1 and y0 < y < y1:
                    kind = kind_of(row["detail"], city)
                    trees[x, y] = [x, y, kinds.index(kind), round(height_of(row, kind, grown, rng), 1)]
        # neighbours stay together, so a change of the lists is a small change of the file.
        kept = sorted(trees.values(), key=lambda t: (t[0] // 512, t[1] // 512, t[0], t[1]))
        text = ",\n".join(",".join(json.dumps(t, separators=(",", ":")) for t in kept[i : i + 12]) for i in range(0, len(kept), 12))
        target = SCENE / city / "trees.json"
        target.write_text(f'{{"kinds":{json.dumps(kinds, separators=(",", ":"))},"trees":[\n{text}\n]}}\n')
        count = {k or "unknown": n for i, k in enumerate(kinds) if (n := sum(t[2] == i for t in kept))}
        print(city, len(kept), "trees,", count, target.stat().st_size // 1000, "kB")


main(Path(sys.argv[1]))
