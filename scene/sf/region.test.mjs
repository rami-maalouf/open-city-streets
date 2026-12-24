import { expect, test } from "bun:test";
import { campus } from "./deck/campus.js";
import { oakland } from "./deck/oakland.js";
import { cableTracks } from "./deck/cable-lines.js";

const binary = (path) => Bun.file(import.meta.dir + "/" + path);
const world = JSON.parse(
  new TextDecoder().decode(Bun.gunzipSync(await binary("region/world.json.gz").bytes())),
);
const terrain = new Int16Array(await binary("region/world.bin").arrayBuffer());
const spans = new Float32Array(await binary("deck/bridges.bin").arrayBuffer());

function elevation(x, z) {
  return terrain[Math.round((x - world.bounds[0]) / 40) * 1025 + Math.round((world.bounds[3] - z) / 40)];
}

test("bay terrain keeps the peaks, island and east bay hills above sea level", () => {
  expect(world.bounds).toEqual([-18000, -23000, 22960, 17960]);
  expect(terrain.length).toBe(1025 ** 2);
  expect(elevation(4382, 4425)).toBeGreaterThan(230);
  expect(elevation(-3650, 2280)).toBeGreaterThan(18);
  expect(elevation(-8665, -12258)).toBeGreaterThan(45);
  expect(elevation(-2520, 7160)).toBeLessThan(2);
  expect(world.flyovers.map((p) => p[0])).toEqual(["Alcatraz Island", "Angel Island"]);
  expect(world.airports.map((a) => [a.id, a.runways.length])).toEqual([
    ["SFO", 4],
    ["OAK", 4],
  ]);
  expect(world.transit).toHaveLength(9);
});

test("the waterfront connects to both coasts and all named road destinations in both directions", () => {
  const keys = new Map();
  const node = (x, z) => {
    const key = Math.round(x * 10) * 1000000 + Math.round(z * 10);
    if (!keys.has(key)) keys.set(key, { out: [], back: [] });
    return keys.get(key);
  };
  for (const [, , , one, p] of world.roads) {
    let prev = node(p[0], p[1]);
    for (let k = 2; k < p.length; k += 2) {
      const next = node(p[k], p[k + 1]);
      prev.out.push(next);
      next.back.push(prev);
      if (!one) {
        prev.back.push(next);
        next.out.push(prev);
      }
      prev = next;
    }
  }
  for (const dir of ["out", "back"]) {
    const seen = new Set([node(44.5, -423.6)]);
    for (const current of seen) for (const adjacent of current[dir]) seen.add(adjacent);
    for (const [name, x, z] of world.places) {
      if (/Bridge|Golden Gate south/.test(name)) continue;
      expect(seen.has(node(x, z)), name + " " + dir).toBe(true);
    }
    // bridge launches can be between osm nodes, so check the extent of each direction.
    for (const [name, , , , p] of world.roads) {
      if (name !== "Golden Gate Bridge" && name !== "Bay Bridge") continue;
      expect(seen.has(node(p[0], p[1])), name + " " + dir).toBe(true);
    }
  }
});

test("four bridge profiles reference mapped roads and stay below a highway grade of 8 percent", () => {
  const lengths = [0, 0, 0, 0],
    peaks = [0, 0, 0, 0];
  for (let j = 0; j < spans.length; j += 12) {
    const [x, z, y, u, v, h, w, id, r, k, i, num] = spans.subarray(j, j + 12);
    const [name, , , , path] = world.roads[r];
    const d = Math.hypot(u - x, v - z);
    expect(name).toBe(id <= 2 ? "Golden Gate Bridge" : "Bay Bridge");
    expect(w).toBeGreaterThan(4.4);
    expect(Math.abs((y - h) / d)).toBeLessThan(0.08);
    expect(x).toBeCloseTo(path[k] + ((path[k + 2] - path[k]) * i) / num, 2);
    expect(z).toBeCloseTo(path[k + 1] + ((path[k + 3] - path[k + 1]) * i) / num, 2);
    lengths[id - 1] += d;
    peaks[id - 1] = Math.max(peaks[id - 1], y);
  }
  lengths.forEach((length, i) => expect(length).toBeGreaterThan(i < 2 ? 2600 : 7000));
  peaks.forEach((peak, i) => expect(peak).toBeGreaterThan([76, 76, 57, 68][i]));
});

test("the regional skyline and the detailed mesh leave both bridge decks open", async () => {
  const district = await binary("sf.json").json();
  expect(district.buildings.some((b) => b.id === 192328863)).toBe(false);
  // sample every deck against nearby oriented footprints, including towers that
  // were incorrectly imported as solid office buildings on the first survey.
  const blocks = world.buildings.filter(
    ([x, z]) => x > -4500 && x < 1150 && ((z > -6400 && z < -300) || (z > 6700 && z < 7700)),
  );
  const blocked = [];
  for (let j = 0; j < spans.length; j += 12) {
    const x = spans[j],
      z = spans[j + 1],
      radius = spans[j + 6];
    for (const [cx, cz, w, d, , angle] of blocks) {
      const dx = x - cx,
        dz = z - cz;
      if (Math.abs(dx) + Math.abs(dz) > w + d + 2 * radius) continue;
      const c = Math.cos(angle),
        s = Math.sin(angle);
      const u = Math.max(0, Math.abs(dx * c + dz * s) - w / 2);
      const v = Math.max(0, Math.abs(dz * c - dx * s) - d / 2);
      if (u * u + v * v < radius * radius) blocked.push([cx, cz]);
    }
  }
  expect(blocked).toEqual([]);
});

function segmentsFor(links) {
  const segments = links.map(([r, k]) => {
    const [name, width, layer, one, p] = world.roads[r];
    const [x, z, u, v] = p.slice(k, k + 4);
    return { x, z, u, v, name, width, layer, one };
  });
  expect(segments.every((s) => Number.isFinite(s.v) && s.layer === 0)).toBe(true);
  return segments;
}

function clearOfLots(lots, a, b, margin) {
  for (const [x, z, w, d, , angle] of lots) {
    if (Math.abs(a - x) + Math.abs(b - z) > w + d + 2 * margin) continue;
    const c = Math.cos(angle),
      s = Math.sin(angle);
    if (
      Math.abs((a - x) * c + (b - z) * s) < w / 2 + margin &&
      Math.abs((b - z) * c - (a - x) * s) < d / 2 + margin
    )
      return false;
  }
  return true;
}

function checkStarts(labels, segments, lots) {
  for (const label of labels) {
    expect(world.driveStarts[label], label).toHaveLength(3);
    const [a, b, heading] = world.driveStarts[label];
    const pins = world.places.filter(([name]) => name === label);
    expect(pins, label).toHaveLength(1);
    const [, pinX, pinZ] = pins[0];
    const dx = Math.sin(heading),
      dz = -Math.cos(heading);
    const connected = segments.some(({ x, z, u, v, width, one }) => {
      if (!(x === pinX && z === pinZ) && !(u === pinX && v === pinZ)) return false;
      const l = Math.hypot(u - x, v - z),
        t = ((a - x) * (u - x) + (b - z) * (v - z)) / (l * l);
      if (t < 0 || t > 1 || Math.hypot(x + (u - x) * t - a, z + (v - z) * t - b) > width / 2 - 1)
        return false;
      const alignment = ((u - x) * dx + (v - z) * dz) / l;
      const right = (b - z) * dx - (a - x) * dz;
      return right > 0 && (one ? alignment : Math.abs(alignment)) > 0.999;
    });
    expect(connected, label + " is off the road or facing oncoming traffic").toBe(true);
    // sample the chase camera, spawn and first stretch with room for the whole car.
    const distance = label === "Lombard Street" ? 10 : label === "UC Berkeley" ? 18 : 38;
    for (let m = -6; m <= distance; m += 2)
      expect(clearOfLots(lots, a + m * dx, b + m * dz, 2.5), label + " obstructed at " + m + " m").toBe(true);
  }
}

test("hill streets keep the seven painted houses, the block alignments and connected drive starts", () => {
  const { homes, links } = world.hills;
  expect(homes.length).toBeGreaterThan(3000);
  const row = homes.filter((b) => b[6]).sort((a, b) => a[0] - b[0]);
  expect(row.map((lot) => lot[6])).toEqual([1, 2, 3, 4, 5, 6, 7]);
  for (let i = 1; i < row.length; i++) {
    expect(row[i][0] - row[i - 1][0]).toBeGreaterThan(6.5);
    expect(Math.abs(row[i][5] - row[i - 1][5])).toBeLessThan(0.02);
  }
  const segments = segmentsFor(links);
  expect(
    segments.filter((s) => s.name === "Lombard Street" && s.one && s.z > 1848 && s.z < 1994),
  ).toHaveLength(27);
  checkStarts(
    ["Filbert Street", "Hyde Street", "Pacific Heights", "Potrero Hill", "Painted Ladies", "Lombard Street"],
    segments,
    homes,
  );
});

test("the cables run below their streets, in one line where the street has one direction", () => {
  const tracks = cableTracks(world.roads), streets = new Map(world.roads.map((road) => [road[0], []]));
  for (const [name, , , , p] of world.roads) for (let k = 0; k < p.length - 2; k += 2) streets.get(name).push([p[k], p[k + 1], p[k + 2] - p[k], p[k + 3] - p[k + 1]]);
  const off = (name, [x, z]) => Math.min(...streets.get(name).map(([a, b, dx, dz]) => {
    const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - a - t * dx, z - b - t * dz);
  }));
  // hyde street falls to the bay with two tracks, and jackson street climbs with one.
  const near = (x, z, name) => tracks.flatMap(([, points]) => points).filter((p) => Math.hypot(p[0] - x, p[1] - z) < 90 && off(name, p) < 1.9).map((p) => off(name, p));
  const hyde = near(-960, 2004, "Hyde Street"), jackson = near(-120, 1500, "Jackson Street");
  expect(hyde.length).toBeGreaterThan(3);
  expect(Math.min(...hyde)).toBeGreaterThan(1.6);
  expect(jackson.length).toBeGreaterThan(1);
  expect(Math.max(...jackson)).toBeLessThan(0.1);
  expect(tracks.every(([kind, points]) => kind === "cable" && points.length > 1)).toBe(true);
});

test("east bay atlas starts follow their pinned roads and clear the collision footprints", () => {
  const { links, lots } = world.eastBay;
  checkStarts(
    [
      "Oakland",
      "Fox Theater",
      "Lake Merritt",
      "Jack London Square",
      "Berkeley",
      "Telegraph Avenue",
      "UC Berkeley",
      "Campanile View",
      "Sather Tower",
    ],
    segmentsFor(links),
    lots,
  );
});

test("the east bay replaces regional boxes with detailed lots and landmark collisions", () => {
  const { lots } = world.eastBay;
  const generic = new Set(world.buildings.map(([x, z]) => x + "," + z));
  expect(lots.filter(([x]) => x < -5000).length).toBeGreaterThan(1000);
  expect(lots.filter(([x]) => x > -5000).length).toBeGreaterThan(3000);
  expect(
    lots.every(
      ([x, z, w, d, h, a]) =>
        [x, z, w, d, h, a].every(Number.isFinite) && Math.min(w, d, h) > 0 && !generic.has(x + "," + z),
    ),
  ).toBe(true);
  const landmarks = lots.filter((lot) => lot.length === 6);
  for (const [x, z] of [
    [-1256.7, -10956.9],
    [-1561.3, -11139],
    [-8664.7, -12257.9],
    [-8678.3, -12111.5],
  ])
    expect(landmarks.filter(([a, b]) => a === x && b === z)).toHaveLength(1);
  // four piers flank the walk through sather gate. keep its central passage open.
  expect(landmarks.filter(([x, z]) => Math.hypot(x + 8462.7, z + 12110.2) < 11)).toHaveLength(4);
  expect(clearOfLots(lots, -8462.7, -12110.2, 2.5)).toBe(true);
});

test("the plaza walk reaches the gate and the landmark signs stay with their collision footprints", () => {
  const { lots } = world.eastBay;
  const landmarks = lots.filter((lot) => lot.length === 6);
  const signs = new Map();
  const context = {
    height: elevation,
    face() {},
    tree() {},
    sign(a, b, c, d, text) {
      const x = (a[0] + b[0]) / 2,
        z = (a[2] + b[2]) / 2;
      signs.set(text, [x, z]);
      // the porticos and the theatre marquee project beyond the main walls.
      if (text !== "C" && text !== "SATHER GATE") expect(clearOfLots(landmarks, x, z, 4.5), text).toBe(false);
    },
  };
  oakland(context);
  campus(context);
  for (const label of ["CITY HALL", "LIVE TONIGHT", "UC BERKELEY", "SPROUL HALL", "SATHER GATE"])
    expect(signs.has(label), label).toBe(true);
  const [x, z, heading] = world.driveStarts["UC Berkeley"];
  const [gateX, gateZ] = signs.get("SATHER GATE");
  const reach = Math.hypot(gateX - x, gateZ - z);
  const dx = Math.sin(heading),
    dz = -Math.cos(heading);
  expect(Math.hypot(x + reach * dx - gateX, z + reach * dz - gateZ)).toBeLessThan(3);
  for (let m = 0; m < reach + 12; m += 2)
    expect(clearOfLots(lots, x + m * dx, z + m * dz, 1.5), "campus walk at " + m + " m").toBe(true);
});

test("lake merritt keeps its shoreline and the campus and lakeside walks stay on land", () => {
  const { lake, paths, lawns, trees, lots } = world.eastBay;
  const valid = (p, count) => p.length >= count * 2 && p.length % 2 === 0 && p.every(Number.isFinite);
  expect(valid(lake, 3)).toBe(true);
  let twiceArea = 0;
  for (let i = 0, j = lake.length - 2; i < lake.length; j = i, i += 2)
    twiceArea += lake[j] * lake[i + 1] - lake[i] * lake[j + 1];
  expect(Math.abs(twiceArea) / 2).toBeGreaterThan(580000);
  expect(Math.abs(twiceArea) / 2).toBeLessThan(650000);
  function inLake(x, z) {
    let inside = false;
    for (let i = 0, j = lake.length - 2; i < lake.length; j = i, i += 2) {
      const a = lake[i + 1],
        b = lake[j + 1];
      if (a > z !== b > z && x < lake[i] + ((z - a) * (lake[j] - lake[i])) / (b - a)) inside = !inside;
    }
    return inside;
  }
  expect(paths.filter(([, p]) => p[0] < -5000).length).toBeGreaterThan(1000);
  expect(paths.filter(([, p]) => p[0] > -5000).length).toBeGreaterThan(500);
  for (const [width, p] of paths) {
    expect(width >= 1.2 && width <= 8 && valid(p, 2)).toBe(true);
    for (let i = 0; i < p.length; i += 2) expect(inLake(p[i], p[i + 1])).toBe(false);
  }
  expect(lawns.length).toBeGreaterThan(200);
  expect(lawns.every((p) => valid(p, 3))).toBe(true);
  expect(trees.length).toBeGreaterThan(400);
  expect(trees.every(([x, z]) => !inLake(x, z) && clearOfLots(lots, x, z, 1))).toBe(true);
});
