import { expect, setDefaultTimeout, test } from "bun:test";
import { carriageways } from "../deck/carriageways.js";
import { cityFiles, lampsOf } from "../deck/cell-file.js";
import { cellOf } from "../deck/cells.js";
import { kinds, lampField, row, spans, streetLamps, tints } from "../deck/lamps.js";
import { Scene } from "../deck/three.js";
import index from "../deck/city/index.json";
import toronto from "../deck/district.json";
import { deckLamps, lampLocations } from "./pack/lamps.mjs";

// the first test opens every cell of the city, and other work may fill the disk.
setDefaultTimeout(60000);

// the lamps of a field on a renderer that only counts the windows it draws.
function night(cells) {
  const drawn = [], scene = new Scene(), field = lampField();
  let target = null;
  for (const [x, z, rows] of cells) field.add(x, z, Float32Array.from(rows.flat()));
  const lamps = streetLamps(scene, {
    getRenderTarget: () => target, setRenderTarget: (next) => (target = next),
    render: () => drawn.push([target.viewport.x > 0, target.viewport.y > 0].map(Number).join("")),
  }, field);
  // where each window lies now, a column of the matrix for each.
  const windows = () => spans.map((_, i) => lamps.uniforms.lampWindows.value.elements.slice(i * 4, i * 4 + 3));
  // which windows it drew since the last time.
  const news = () => drawn.splice(0).map((tile) => ["00", "10", "01", "11"].indexOf(tile));
  return { lamps, field, windows, news, halo: scene.getObjectByName("lamp-glows") };
}
const street = [[0, 9.56, 0, kinds.warm, 1], [40, 9.56, 0, kinds.led, 2], [90, 16, 0, kinds.deck, -1]];

test("every lamp of the map shines in the cell that it stands in", async () => {
  const want = new Map();
  const key = (x, y, z, kind, id) => [x.toFixed(1), y.toFixed(1), z.toFixed(1), kind, id].join();
  for (const { x, y, z, kind, id } of [...lampLocations(toronto.props), ...deckLamps(carriageways)]) {
    const place = `${cellOf(x)}_${cellOf(z)}`;
    if (!want.has(place)) want.set(place, []);
    want.get(place).push([x, y, z, kind, id]);
  }
  let found = 0;
  for (const { kind, x, z, name } of cityFiles(index)) {
    if (kind !== "base") continue;
    const plain = Bun.gunzipSync(await Bun.file(new URL("../deck/city/" + name, import.meta.url)).bytes());
    const size = new DataView(plain.buffer, plain.byteOffset).getUint32(4, true);
    const head = JSON.parse(new TextDecoder().decode(plain.subarray(8, 8 + size)));
    const rows = lampsOf({ lamps: head.lamps ?? [] }, x, z), list = want.get(`${x}_${z}`) ?? [];
    const astray = list.filter((lamp, i) => !lamp.every((n, k) => Math.abs(rows[i * row + k] - n) < 0.02));
    expect([name, rows.length / row, astray]).toEqual([name, list.length, []]);
    found += list.length;
  }
  expect(found).toBe([...want.values()].flat().length);
  expect(found).toBeGreaterThan(600);
}, 30_000); // a busy machine needs more than the usual five seconds.

test("the pools move with the player in whole steps, and only the windows that need it", () => {
  const { lamps, windows, news } = night([[0, 0, street]]);
  lamps.update(1, "", { x: 10, z: 10 });
  expect(news()).toEqual([0, 1, 2, 3]);
  lamps.update(1, "", { x: 60, z: 10 });
  expect(news()).toEqual([]);
  lamps.update(1, "", { x: 90, z: 10 });
  expect(news()).toEqual([0]);
  lamps.update(1, "", { x: 90, z: 2000 });
  expect(news()).toEqual([0, 1, 2, 3]);
  // the light around the player never comes from outside a window.
  for (const [i, [x, y, z]] of windows().entries()) {
    expect(z).toBe(spans[i]);
    expect(Math.max(Math.abs(x - 90), Math.abs(y - 2000))).toBeLessThan(spans[i] / 8);
  }
});

test("a lamp that falls, a cell that comes and one that leaves change the light at once", () => {
  const { lamps, field, news, halo } = night([[0, 0, street]]), here = { x: 0, y: 1, z: 0 };
  const near = () => lamps.near(here, 60, 4).map(([x]) => x);
  // no lamp costs anything by day.
  lamps.update(0, "", here);
  expect([news(), halo.geometry.instanceCount]).toEqual([[], 0]);
  lamps.update(0.4, "", here);
  expect([news().length, halo.geometry.instanceCount, near()]).toEqual([4, 3, [0, 40]]);
  expect(lamps.near(here, 60, 1).map(([, , , kind]) => tints[kind])).toEqual([[1, 0.76, 0.42]]);
  const before = lamps.version;
  lamps.update(0.4, "1,0.3,0.2;9,0,0", here);
  expect([news().length, halo.geometry.instanceCount, near()]).toEqual([4, 2, [40]]);
  expect(lamps.version).toBeGreaterThan(before);
  field.add(0, -1, Float32Array.from([-20, 9.56, -5, kinds.warm, 7]));
  lamps.update(0.4, "", here);
  expect(near()).toEqual([0, -20, 40]);
  field.remove(0, 0);
  lamps.update(0.4, "", here);
  expect(near()).toEqual([-20]);
  // a file without lamps changes nothing.
  const version = field.version;
  field.remove(5, 5);
  expect(field.version).toBe(version);
});

test("the shops of a file light the pavement until the file leaves", () => {
  const { lamps, field, news } = night([[0, 0, street]]), here = { x: 0, y: 1, z: 0 }, file = { x: 0, z: 0 };
  lamps.update(1, "", here);
  news();
  field.shine(file, Float32Array.from([4, 9, 6, 0, 0.8, 1]));
  lamps.update(1, "", here);
  expect([news(), field.shops().length]).toEqual([[0, 1, 2, 3], 1]);
  field.shine(file);
  lamps.update(1, "", here);
  expect([news(), field.shops().length]).toEqual([[0, 1, 2, 3], 0]);
});

test("the lamps around the player shine when a city has more than there is room for", () => {
  const cells = Array.from({ length: 12 }, (_, i) => [i, 0, Array.from({ length: 500 }, (_, k) => [i * 512 + k, 9.56, 0, kinds.warm, k])]);
  const { lamps, halo } = night(cells);
  lamps.update(1, "", { x: 11 * 512, z: 0 });
  expect(halo.geometry.instanceCount).toBe(4096);
  expect(lamps.near({ x: 11 * 512, y: 9, z: 0 }, 20, 4).length).toBe(4);
  expect(lamps.near({ x: 0, y: 9, z: 0 }, 20, 4).length).toBe(0);
});
