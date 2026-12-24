import { expect, test } from "bun:test";
import { readdir } from "node:fs/promises";
import { join } from "node:path";

const root = join(import.meta.dir, "..");

// the size of a picture, from the first bytes of its file.
async function sizeOf(file) {
  const data = new DataView(await Bun.file(join(root, file)).arrayBuffer()), kind = data.getUint32(12);
  if (data.getUint16(0) === 0xffd8) {
    for (let at = 2; ; at += 2 + data.getUint16(at + 2))
      if ([0xc0, 0xc1, 0xc2].includes(data.getUint8(at + 1))) return [data.getUint16(at + 7), data.getUint16(at + 5)];
  }
  const three = (at) => (data.getUint8(at) | (data.getUint16(at + 1, true) << 8)) + 1;
  if (kind === 0x56503858) return [three(24), three(27)]; // vp8x
  if (kind === 0x56503820) return [data.getUint16(26, true) & 16383, data.getUint16(28, true) & 16383]; // vp8
  const bits = data.getUint32(21, true); // vp8l
  return [(bits & 16383) + 1, ((bits >> 14) & 16383) + 1];
}

test("the copy that opens the game is half as wide as the full photograph", async () => {
  const pairs = [], half = "deck/materials/mobile/";
  for (const name of await readdir(join(root, half))) pairs.push(["deck/materials/" + name, half + name]);
  for (const { dir } of [{ dir: "deck/" }, ...(await readdir(join(root, "scene"))).map((city) => ({ dir: `scene/${city}/deck/` }))])
    if (await Bun.file(join(root, dir, "facade-form.webp")).exists()) pairs.push([dir + "facade-form.webp", dir + "facade-form-half.webp"]);
  expect(pairs.length).toBeGreaterThan(19);
  for (const [full, copy] of pairs) {
    const [width, height] = await sizeOf(full);
    expect([copy, ...(await sizeOf(copy))]).toEqual([copy, width / 2, height / 2]);
  }
});
