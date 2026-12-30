import { getBounds, NodeIO } from "@gltf-transform/core";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { applyMaterials, materials } from "./materials.mjs";

const repo = join(import.meta.dir, "../..");
const raw = join(repo, "target/landmarks");
const output = join(import.meta.dir, "toronto");
const reference = await Bun.file(join(import.meta.dir, "footprints.geojson")).json();
const sites = {
  "cn-tower": {
    files: ["scene/cn_tower.py", "deck/cn-tower.js"],
    anchor: "Tower axis at ground level",
    mapped: "Tripod aligned with the six outer corners of the OSM footprint. The model has its own axis and 553.33 m profile.",
    modeled: "Tripod, observation decks, entrance canopy, mast, beacons and daytime finishes.",
  },
  "union-station": {
    files: ["scene/union_station.py", "deck/union-station.js"],
    anchor: "Centroid of the mapped building at ground level",
    mapped: "OSM building outline, simplified and clipped for street clearance.",
    modeled: "Heights, Great Hall exterior, portico, windows, doors, lettering and banners. No interior or tracks.",
  },
  "first-canadian-place": {
    files: ["scene/skyline.py", "deck/skyline.js"],
    anchor: "Centroid of the mapped building at ground level",
    mapped: "OSM tower outline and 292 m roof, plus penthouse way 289330446 up to 298 m.",
    modeled: "Window courses, lobby, signs and three antennas. The tallest antenna reaches 355 m.",
  },
};

await Bun.$`uv run scene/build.py --landmarks`.cwd(repo).quiet();
const io = new NodeIO();
const models = [];
for (const [slug, site] of Object.entries(sites)) {
  const { way, anchor, rotation } = await Bun.file(join(raw, slug + ".json")).json();
  const matches = reference.features.filter(f => f.properties.osmRecord.startsWith("w" + way + "@"));
  if (matches.length !== 1) throw Error("Expected one Overture building for OSM way " + way);
  const [feature] = matches;
  const doc = await io.read(join(raw, slug + ".glb"));
  const scene = doc.getRoot().listScenes()[0].setName(feature.properties.name);
  const { min, max } = getBounds(scene);
  const metadata = {
    name: scene.getName(),
    anchor: { ...anchor, crs: "EPSG:4326", point: site.anchor, altitude: null },
    axes: { x: "east", y: "up", z: "south", units: "metres" },
    bakedRotationFromGameDegreesCCW: rotation,
    boundsMetres: { min, max },
    sources: {
      repository: "https://github.com/rami-maalouf/open-city-streets",
      files: ["scene/toronto.json", ...site.files, "deck/surfaces.js"],
      osm: "https://www.openstreetmap.org/way/" + way,
      overture: {
        theme: "buildings", type: "building", id: feature.id,
        release: reference.release, osmRecord: feature.properties.osmRecord,
      },
    },
    mapped: site.mapped,
    modeled: site.modeled,
    license: {
      model: null,
      status: "Local evaluation only. No standalone model license selected.",
      mapData: reference.license,
      mapLicenseUrl: reference.licenseUrl,
      attribution: reference.attribution,
      notices: "https://github.com/rami-maalouf/open-city-streets/blob/main/NOTICES.md",
    },
  };
  scene.setExtras(metadata);
  models.push({ slug, doc, metadata });
}

const names = models.flatMap(({ doc }) => doc.getRoot().listMaterials().map(m => m.getName()));
const styles = await materials([...new Set(names)]);
for (const { slug, doc, metadata } of models) {
  await applyMaterials(doc, styles);
  const bytes = await io.writeBinary(doc);
  const model = slug + ".glb";
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  await Bun.write(join(output, model), bytes);
  await Bun.write(join(output, slug + ".json"), JSON.stringify({ model, sha256, ...metadata }, null, 2) + "\n");
  console.log(model, bytes.length, "bytes", metadata.boundsMetres, metadata.anchor);
}
