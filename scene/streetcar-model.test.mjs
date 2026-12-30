import { expect, test } from "bun:test";
import { buildStreetcarBody, doors, hinges } from "../deck/streetcar-body.js";
import { placeSections, rideSections } from "../deck/streetcar.js";
import { moving } from "../deck/motion.js";

test("rigid Flexity sections preserve their length as the four gangways turn", () => {
  const section = new Float32Array(20);
  const radius = 12;
  const sample = (d) => ({
    x: 184 + radius * (1 - Math.cos(d / radius)),
    z: -1310 - radius * Math.sin(d / radius),
  });
  const origin = sample(0);
  placeSections(sample, origin, section);
  let last;
  for (let i = 0; i < 5; i++) {
    const [x, z, c, s] = section.subarray(4 * i, 4 * i + 4);
    expect(c * c + s * s).toBeCloseTo(1, 6);
    const project = (d) => ({ x: origin.x + x + d * s, z: origin.z + z + d * c });
    const front = project(hinges[i]),
      rear = project(hinges[i + 1]);
    expect(Math.hypot(front.x - rear.x, front.z - rear.z)).toBeCloseTo(hinges[i + 1] - hinges[i], 5);
    if (last) expect(Math.hypot(front.x - last.x, front.z - last.z)).toBeLessThan(0.1);
    last = rear;
  }
});

test("the picture knows how each of the five sections moves through a curve", () => {
  const radius = 12, parts = Array.from({ length: 5 }, () => ({})), section = new Float32Array(20);
  const track = (d) => ({ x: radius * (1 - Math.cos(d / radius)), y: 0.4, z: -radius * Math.sin(d / radius) });
  const middles = (gone) => {
    const sample = (d) => track(gone + d), origin = sample(0);
    placeSections(sample, origin, section);
    moving.frame++;
    moving.count = 0;
    rideSections(parts, origin, section);
    return hinges.slice(1).map((end, i) => {
      const [x, z, c, s] = section.subarray(4 * i, 4 * i + 4), middle = (hinges[i] + end) / 2;
      return [origin.x + x + middle * s, origin.z + z + middle * c];
    });
  };
  const seen = [middles(0), middles(0.2)];
  expect(moving.count).toBe(5);
  for (let i = 0; i < 5; i++) for (const [k, when] of [[12, 0], [0, 1]]) {
    expect(moving.boxes[24 * i + k + 3]).toBeCloseTo(seen[when][i][0], 4);
    expect(moving.boxes[24 * i + k + 11]).toBeCloseTo(seen[when][i][1], 4);
  }
  moving.count = 0;
});

test("the Flexity pantograph rides on the second section with its elbow towards the cab", () => {
  const batches = buildStreetcarBody();
  const { position, joint } = batches[0].attributes;
  const sections = new Set(), mount = [], elbow = [], bars = [];
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    if (y <= 3.7) continue;
    sections.add(joint.getX(i) + joint.getY(i));
    const part = y < 4 ? mount : y < 5 ? elbow : bars;
    part.push(position.getZ(i));
  }
  expect(sections).toEqual(new Set([1]));
  for (const part of [mount, elbow, bars]) expect(part.length).toBeGreaterThan(0);
  // forward is -z, so even the back of the elbow must be ahead of both ends.
  expect(Math.max(...elbow)).toBeLessThan(Math.min(...mount, ...bars));
  for (const g of batches) g.dispose();
});

test("Flexity door leaves stay on the right, and the pantograph reaches the wire", () => {
  const batches = buildStreetcarBody();
  expect(batches).toHaveLength(3);
  const [paint, glass] = batches;
  const leaves = doors.map(() => new Set());
  for (const g of batches) {
    for (const attr of Object.values(g.attributes)) expect(attr.array.every(Number.isFinite)).toBeTrue();
    if (g !== paint && g !== glass) continue;
    const { position, joint } = g.attributes;
    for (let i = 0; i < position.count; i++) {
      const travel = joint.getZ(i);
      if (!travel) continue;
      if (position.getX(i) < 1.2) throw Error("door on wrong side");
      const d = doors.findIndex(
        ([center, width]) => Math.abs(position.getZ(i) - center) <= width / 2 + 0.001,
      );
      if (d < 0) throw Error("moving panel outside its doorway");
      leaves[d].add(travel);
    }
  }
  expect(leaves.map((d) => d.size)).toEqual([1, 2, 2, 1]);
  paint.computeBoundingBox();
  expect(paint.boundingBox.max.y).toBeCloseTo(5.6, 3);
  expect(paint.boundingBox.max.z - paint.boundingBox.min.z).toBeCloseTo(30.2, 1);
  for (const g of batches) g.dispose();
});
