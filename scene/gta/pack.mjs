// the two entrances face into campus from sterling street and ring road.
// the bremner start stays in its original lane in the downtown survey.
import { join } from "node:path";
import { packSurvey } from "../editions/region-survey.mjs";
import { through } from "../../deck/gta/through.js";

const cache = process.argv[2] ?? "target/gta";
const read = (name) => Bun.file(join(cache, name + ".json")).json();
const [network, buildings, campuses, centres, water, bridges, roadside, coast] = await Promise.all(
  ["network", "buildings", "campuses", "centres", "water", "bridges", "roadside", "coast"].map(read),
);
const rises = bridges.map(([r, points, heights]) => {
  network.roads[r][4] = points;
  return [r, heights];
});
// these four roads have their own collision decks in the district. no
// intermediate vertex is a junction with the surface streets below them.
const throughRoads = [];
for (const { name, points } of through) {
  const r = network.roads.length;
  throughRoads.push(r);
  network.roads.push([name, 10.7, 1, 1, points.flatMap(([x, z]) => [x, z])]);
  rises.push([r, points.map(([, , y]) => Math.round((y - 0.12) * 100))]);
}
const [mac, uw, toronto] = network.places.map(([name]) => name);
const { far } = Bun.TOML.parse(await Bun.file(join(import.meta.dir, "../styles.toml")).text());
// the chase camera in portrait can look towards the entrance until the
// driver moves. keep the wheels pointing down the lane on every screen.
const entrance = (start, campus) => [...start, 0, { facade: campus.gate.slice(0, 2) }];
const bytes = packSurvey({
  ...network,
  throughRoads,
  buildings,
  campuses,
  centres,
  fronts: Object.fromEntries(far.map(({ style }, i) => [style, i])),
  water,
  coast,
  roadside,
  rises,
  step: 128,
  arterialWidth: 12,
  title: "Greater Toronto & beyond",
  credit: "© OpenStreetMap contributors · Copernicus DEM",
  shortcuts: [
    [mac, "McMaster"],
    [uw, "Waterloo"],
    [toronto, "Toronto"],
  ],
  overviewLabels: { [mac]: "McMaster", [uw]: "Waterloo", [toronto]: "Toronto" },
  placeNotes: {
    [mac]: [
      "Hamilton · Sterling Street",
      "Drive past the maroon sign and get out at the crossing. The campus paths lead to Mills Library and the arch at University Hall.",
    ],
    [uw]: [
      "Waterloo · Ring Road",
      "Start beside South Campus Hall. Walk into the ring to find Dana Porter Library, or stay on the road to loop around campus.",
    ],
    [toronto]: [
      "Toronto · Bremner Boulevard",
      "Return to the CN Tower on Bremner Boulevard. The waterfront is a short walk south, past the railway tracks.",
    ],
  },
  placeViews: { [mac]: campuses[0].grid, [uw]: campuses[1].grid, [toronto]: [-2460, -2270, 1080, 1670] },
  driveStarts: {
    [mac]: entrance([42027.5, 42226.5, 3.1126], campuses[0]),
    [uw]: entrance([19094.3, 92388.4, -2.7083], campuses[1]),
    [toronto]: [21.745, -268.604, -0.47884],
  },
});
const file = join(import.meta.dir, "../../deck/gta/region.bin");
console.log(await Bun.write(file, Bun.gzipSync(bytes, { level: 9 })), "bytes in the road survey");
