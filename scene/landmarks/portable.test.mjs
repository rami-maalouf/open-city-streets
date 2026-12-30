import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { join } from "node:path";

const folder = join(import.meta.dir, "toronto");
const footprints = await Bun.file(join(import.meta.dir, "footprints.geojson")).json();

for (const [slug, textures] of Object.entries({
  "cn-tower": ["glazing", "mast"],
  "union-station": ["entryglass", "union"],
  "first-canadian-place": ["firstCanadian", "officeSigns"],
})) {
  test(slug + " carries its own images, placement, sources and rights", async () => {
    const { model, sha256, ...metadata } = await Bun.file(join(folder, slug + ".json")).json();
    expect(model).toBe(slug + ".glb");
    const bytes = Buffer.from(await Bun.file(join(folder, model)).arrayBuffer());
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(sha256);
    expect(bytes.toString("ascii", 0, 4)).toBe("glTF");
    expect(bytes.readUInt32LE(8)).toBe(bytes.length);
    const gltf = JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)));
    expect(gltf.asset.version).toBe("2.0");
    expect(gltf.extensionsRequired ?? []).toEqual([]);
    expect(gltf.scenes[gltf.scene ?? 0].extras).toEqual(metadata);
    expect(gltf.buffers).toHaveLength(1);
    expect(gltf.buffers[0].uri).toBeUndefined();
    for (const image of gltf.images) {
      expect(image.uri).toBeUndefined();
      expect(gltf.bufferViews[image.bufferView].byteLength).toBeGreaterThan(0);
    }
    for (const name of textures) {
      const material = gltf.materials.find(m => m.name === name);
      const { index } = material.pbrMetallicRoughness.baseColorTexture;
      expect(gltf.images[gltf.textures[index].source].name).toBe(name);
    }
    const { overture, osm } = metadata.sources;
    const feature = footprints.features.find(f => f.id === overture.id);
    expect(feature.properties.name).toBe(metadata.name);
    expect(overture.release).toBe(footprints.release);
    expect(overture.osmRecord).toBe(feature.properties.osmRecord);
    expect(osm).toBe("https://www.openstreetmap.org/way/" + overture.osmRecord.slice(1).split("@")[0]);
    expect(metadata.license.mapData).toBe(footprints.license);
    expect(metadata.license.attribution).toBe(footprints.attribution);
    expect(metadata.license.model).toBeNull();
    expect(metadata.modeled).toBeTruthy();
    expect(metadata.mapped).toBeTruthy();
  });
}
