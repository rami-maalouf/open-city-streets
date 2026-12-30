import { test, expect } from "bun:test";
import { advance, arrive, axis, bearing, compass, glance, leaning, ledge, metres, sighted, sightline, start, zoom } from "../deck/tower-walk-path.js";
import { sights } from "../deck/tower-sights.js";

const run = (p, seconds, input = {}, fps = 60) => {
  for (let i = 0; i < seconds * fps; i++) advance(p, input, 1 / fps);
  return p;
};
const radius = (x, z) => Math.hypot(x - axis[0], z - axis[1]);

test("the walk starts on the ledge and looks at the financial district", () => {
  const p = arrive();
  expect(radius(p.x, p.z)).toBeGreaterThan(ledge.grate);
  expect(radius(p.x, p.z)).toBeLessThan(ledge.lip);
  expect(p.eye[1]).toBeCloseTo(357.61, 2);
  expect(compass(p.heading)).toBe("NE");
  expect(sighted(sights, p, p.heading, sightline(p), 0.24).name).toBe("First Canadian Place");
});

test("a bearing of nought points north, and north is where x gets smaller", () => {
  expect(bearing(0)).toBe(90);
  expect(compass(Math.PI / 2)).toBe("S");
  const p = arrive(-Math.PI / 2);
  expect(compass(p.heading)).toBe("N");
  expect(p.x).toBeLessThan(axis[0]);
});

test("one walk around the tower comes back to the start and never leaves the ledge", () => {
  const p = arrive();
  let turned = 0;
  for (let i = 0; i < 200 * 30 && turned < 2 * Math.PI; i++) {
    const before = p.angle;
    advance(p, { walk: 1 }, 1 / 30);
    turned += Math.atan2(Math.sin(p.angle - before), Math.cos(p.angle - before));
    expect(radius(p.x, p.z)).toBeCloseTo(22.35, 4);
  }
  expect(turned).toBeGreaterThanOrEqual(2 * Math.PI);
  expect(Math.abs(p.angle - start)).toBeLessThan(0.01);
  // nobody waits long for the other side, and each step is as long as a step.
  expect(p.time).toBeLessThan(35);
  expect(p.walked / p.steps).toBeGreaterThan(0.6);
  expect(p.walked / p.steps).toBeLessThan(1.5);
});

test("a walker goes both ways, faster with shift, and stops soon", () => {
  const right = run(arrive(), 2, { walk: 1 }), left = run(arrive(), 2, { walk: -1 }), fast = run(arrive(), 2, { walk: 1, fast: true });
  expect(right.angle - start).toBeCloseTo(start - left.angle, 6);
  expect(fast.walked).toBeGreaterThan(right.walked * 1.6);
  const { walked } = right;
  run(right, 2);
  expect(right.speed).toBe(0);
  expect(right.walked - walked).toBeLessThan(0.25);
});

test("leaning brings the eyes over the edge and the ground into view, and stepping back undoes it", () => {
  const p = run(arrive(), 2, { lean: true });
  expect(leaning(p)).toBe(1);
  // the shoes stay on the steel while the head is outside.
  expect(p.feet).toBeLessThan(ledge.lip);
  expect(radius(p.eye[0], p.eye[2])).toBeGreaterThan(ledge.lip + 0.4);
  expect(sightline(p)).toBeLessThan(-0.7);
  // nobody walks while they hang over the edge.
  const { angle } = p;
  run(p, 1, { lean: true, walk: 1 });
  expect(p.angle).toBeCloseTo(angle, 5);
  run(p, 2);
  expect(p.eye[1]).toBeCloseTo(arrive().eye[1], 6);
});

test("the walk is the same at 20 and at 120 frames per second", () => {
  const [a, b] = [20, 120].map((fps) => run(run(arrive(), 3, { walk: 1 }, fps), 1, { lean: true }, fps));
  expect(Math.abs(a.walked - b.walked)).toBeLessThan(0.03);
  expect(a.lean).toBeCloseTo(b.lean, 1);
});

test("the eyes turn all the way around but not over the head, and the lens has two ends", () => {
  const p = arrive();
  glance(p, 0, 9000);
  expect(sightline(p)).toBe(-1.5);
  glance(p, 0, -9000);
  expect(sightline(p)).toBeCloseTo(1.1, 6);
  for (let i = 0; i < 40; i++) zoom(p, 0.8);
  expect(p.wide).toBe(0.24);
  for (let i = 0; i < 40; i++) zoom(p, 1.25);
  expect(p.wide).toBe(1);
});

test("a name belongs to what is in the middle, stays until another one is clearly closer, and never shows through the tower", () => {
  const p = arrive();
  const at = (x, name) => ({ name, x: p.x + Math.sin(p.angle + x) * 900, z: p.z - Math.cos(p.angle + x) * 900, y: p.eye[1] });
  const a = at(-0.05, "a"), b = at(0.06, "b");
  expect(sighted([a, b], p, p.angle, 0, 0.2)).toBe(a);
  expect(sighted([a, b], p, p.angle, 0, 0.2, b)).toBe(b);
  expect(sighted([a, b], p, p.angle - 0.04, 0, 0.2, b)).toBe(a);
  expect(sighted([a, b], p, p.angle + 1, 0, 0.2)).toBe(null);
  const behind = at(Math.PI, "behind");
  expect(sighted([behind], p, p.angle + Math.PI, 0, 0.2)).toBe(null);
});

test("every place can be found from somewhere on the ledge", () => {
  for (const sight of sights) {
    const p = arrive(Math.atan2(sight.x - axis[0], -(sight.z - axis[1])));
    const far = Math.hypot(sight.x - p.eye[0], sight.z - p.eye[2]), up = Math.atan2(sight.y - p.eye[1], far);
    expect(sighted(sights, p, p.heading, up, 0.12)?.name).toBe(sight.name);
    expect(sight.note.length).toBeLessThan(46);
  }
});

test("distances read like a map", () => {
  expect(metres(213)).toBe("215 m");
  expect(metres(996)).toBe("1.0 km");
  expect(metres(2739)).toBe("2.7 km");
  expect(metres(19512)).toBe("20 km");
});

test("a full walk around in one direction is a lap, and a walk back is not", () => {
  const p = arrive(), once = (2 * Math.PI * 22.35) / 4.42;
  run(p, once * 0.6, { walk: 1 });
  run(p, once * 0.7, { walk: -1 });
  expect(p.laps).toBe(0);
  run(p, once, { walk: -1 });
  expect(p.laps).toBe(1);
});
