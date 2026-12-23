"""derive local crowd weights from the latest available toronto intersection surveys."""

import csv
import io
import json
import sys
from pathlib import Path
from urllib.request import urlopen

from area import BOUNDS

resource = "https://ckan0.cf.opendata.inter.prod-toronto.ca/datastore/dump/6afa3b1f-f6a5-4235-8bd6-7568411c19f4"
source = (
    Path(sys.argv[1]).read_bytes()
    if len(sys.argv) > 1
    else urlopen(resource, timeout=60).read()
)
north, west, south, east = BOUNDS
sites = []
for row in csv.DictReader(io.StringIO(source.decode("utf-8-sig"))):
    if not all(
        row[key]
        for key in ["latitude", "longitude", "total_pedestrian", "latest_count_date"]
    ):
        continue
    x = round((43.6407061 - float(row["latitude"])) * 111100)
    z = round((-79.3915229 - float(row["longitude"])) * 80500)
    if not (north <= x <= south and west <= -z <= east):
        continue
    hours = {"8R": 8, "8S": 8, "14": 14}[row["count_duration"]]
    year = int(row["latest_count_date"][:4])
    # ignore obsolete counts. the rate is per observed hour, not a daily projection.
    if year >= 2010:
        sites.append([x, z, round(int(row["total_pedestrian"]) / hours), year])
if len(sites) < 200:
    raise ValueError("unexpected intersection coverage")
data = {
    "source": "Contains information licensed under the Open Government Licence - Toronto.",
    "url": "https://open.toronto.ca/dataset/traffic-volumes-at-intersections-for-all-modes/",
    "sites": sorted(sites),
}
Path(__file__).resolve().parents[1].joinpath("deck/activity.json").write_text(
    json.dumps(data, separators=(",", ":")) + "\n"
)
print(len(sites), "intersections", min(s[3] for s in sites), max(s[3] for s in sites))
