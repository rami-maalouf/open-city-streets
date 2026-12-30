// pack the tower of our lady of zahlé from the 3d map of maalouf.family for the game.
// usage: bun scene/beirut/region/tower.mjs <maalouf-family>/deck/shrine.bin
import { join } from "node:path";

const data = Bun.gunzipSync(await Bun.file(process.argv[2]).bytes()), view = new DataView(data.buffer, data.byteOffset, data.byteLength);
if (view.getUint32(0) !== 0x5a484c35) throw Error("Expected the mesh of the shrine");
const count = view.getUint32(4, true), faces = view.getUint32(8, true), scale = view.getFloat32(24, true);
const origin = [12, 16, 20].map((at) => view.getFloat32(at, true));
// where it stands on that map, and its lowest stone, which lies seven metres below the terrace.
const [east, south] = [6.625, 632.375], corner = (v, axis) => view.getInt16(28 + 6 * v + 2 * axis, true) / scale + origin[axis];
const level = Math.min(...Array.from({ length: count }, (_, v) => corner(v, 1))) + 7;
// centimetres south, up and west of its middle.
const points = new Int16Array(count * 3);
for (let v = 0; v < count; v++) points.set([corner(v, 2) - south, corner(v, 1) - level, east - corner(v, 0)].map((n) => Math.round(100 * n)), 3 * v);
const start = 28 + count * 6, slots = data.subarray(data.byteLength - faces);
// limestone, marble, bronze and brass.
const parts = [11, 17, 16, 22].map((slot) => {
  const index = [];
  for (let i = 0; i < faces; i++) {
    if (slots[i] !== slot) continue;
    const first = view.getUint32(start + 4 * i, true), at = start + 4 * faces + 4 * i;
    index.push(first, first + view.getInt16(at, true), first + view.getInt16(at + 2, true));
  }
  return index;
});
if (parts.flat().length !== 3 * faces) throw Error("The shrine has a new material");
const head = new Uint32Array([count, ...parts.map((part) => part.length)]);
const packed = Bun.gzipSync(Buffer.concat([head, points, new Uint16Array(parts.flat())].map((part) => new Uint8Array(part.buffer))), { level: 9 });
await Bun.write(join(import.meta.dir, "../deck/zahle-tower.bin"), packed);
console.log(count, "corners,", faces, "faces,", packed.length, "bytes");
