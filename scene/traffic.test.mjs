import { test, expect } from "bun:test";
import * as T from "../deck/three.js";
import { demand, trafficFlow, trafficLights } from "../deck/traffic-flow.js";
import { cellOf } from "../deck/cells.js";
import { polesOf } from "../deck/poles.js";
import { createProps } from "../deck/props.js";
import survey from "../deck/traffic.json";
import district from "../deck/district.json";
import { line } from "../deck/life-file.js";
import { openLife } from "./pack/life.mjs";

const oneWay = {
  name: "Queen Street West",
  one: true,
  width: 10.8,
  points: [
    [0, 500],
    [0, -500],
  ],
};
const focus = { x: 0, z: 0, spectating: true };
function trafficOn(map, options) {
  const life = openLife(map), flow = trafficFlow(life, options);
  life.work();
  return flow;
}
const lane = (services) => trafficOn({ district: { roads: [oneWay] } }, { capacity: 1, services });
const surveyed = (...counts) => demand(openLife({ counts }));
const crossing = (x, z, dx, dz) => ({ x, y: 5.82, z, dx, dz });

test("traffic varies by reported hourly volumes, survey age and time of day", () => {
  const high = surveyed([0, 0, 2026, 950, 2100, 1250]);
  const old = surveyed([0, 0, 2010, 950, 2100, 1250]);
  expect(high(0, 0, 8.25)).toBeGreaterThan(high(0, 0, 17));
  expect(high(0, 0, 8.25)).toBeGreaterThan(old(0, 0, 8.25));
  expect(high(0, 0, 17)).toBeGreaterThan(high(0, 0, 14));
  expect(high(0, 0, 14)).toBeGreaterThan(high(0, 0, 1));
  expect(high(2000, 0, 12)).toBe(1);
  expect(survey.sites.length).toBeGreaterThan(500);
  const local = surveyed(...survey.sites);
  expect(local(21.745, -268.604, 15)).toBeGreaterThan(local(21.745, -268.604, 3));
});

test("one-way and two-way vehicles follow their right hand lanes", () => {
  const east = lane().update(focus, 0)[0];
  expect(east.x).toBeCloseTo(3.6, 3);
  expect(east.dz).toBe(-1);
  const both = trafficOn({ district: { roads: [{ ...oneWay, one: false, width: 14.4 }] } }, { capacity: 18 });
  const fleet = both.update(focus, 0);
  expect(new Set(fleet.map((c) => c.dz)).size).toBe(2);
  for (const car of fleet) expect(car.x * car.dz).toBeCloseTo(-5.4, 3);
});

test("cross traffic shares signal phases, including amber and all-red clearance", () => {
  const signals = [crossing(0, 10, 0, -1), crossing(0, -10, 0, 1), crossing(10, 0, -1, 0)];
  const street = (name, ...points) => ({ ...oneWay, name, points });
  const roads = [
    street("Queen Street West", [0, 500], [0, 0], [0, -500]),
    street("Yonge Street", [500, 0], [0, 0], [-500, 0]),
  ];
  // each lamp hangs on a mast beside the road.
  const props = signals.map(({ x, z, dx, dz }) => {
    const mast = { kind: "signal", x, z, angle: Math.atan2(-dx, -dz) }, [lamp] = polesOf("toronto-drive").heads(mast);
    return { ...mast, x: 2 * x - lamp.x, z: 2 * z - lamp.z };
  });
  const life = openLife({ district: { roads, props } }), lights = trafficLights(life);
  // each head by its place, whichever of the four cells around the crossing is asked.
  const colors = () => signals.map(({ x, z }) => {
    const seen = new Set();
    for (const { signals: heads } of life.over(-60, -60, 60, 60)) {
      for (let i = 0; i < heads.count; i++) if (heads.x[i] === x && heads.z[i] === z) seen.add(lights.color(heads.delay[i]));
    }
    expect(seen.size).toBe(1);
    return [...seen][0];
  });
  expect(colors()).toEqual(["red", "red", "green"]);
  expect(lights.signal(4, 30, 0, -1)).toBeCloseTo(17.77, 2);
  expect(lights.signal(4, 3, 0, -1)).toBe(Infinity);
  expect(lights.signal(20, 30, 0, -1)).toBe(Infinity);
  lights.step(19);
  expect(colors()[2]).toBe("amber");
  lights.step(22);
  expect(colors()).toEqual(["red", "red", "red"]);
  lights.step(24);
  expect(colors()).toEqual(["green", "green", "red"]);
  expect(lights.signal(4, 30, 0, -1)).toBe(Infinity);
});

function signalScene(poles) {
  const scene = new T.Scene(), life = openLife({ district: { props: poles } });
  // what is written at each place of the picture with the names.
  const written = new Map(), previous = globalThis.document;
  let text;
  const pen = {
    clearRect() {}, strokeRect() {}, measureText: () => ({ width: 1 }), fillRect() { text = ""; }, fillText(part) { text += part; },
  };
  const copyTextureToTexture = ({ image }, map, part, at) => written.set(at.x / image.width + at.y / image.height * 2, text);
  globalThis.document = { createElement: () => ({ getContext: () => pen }) };
  try {
    const props = createProps(scene, life, { copyTextureToTexture, domElement: { clientWidth: 390 } });
    life.work();
    // the first look opens the picture with the names.
    props.update(poles[0], 0);
    return { scene, life, props, written };
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

// a window that holds the whole map.
const everywhere = district.bounds.map((metres, k) => metres + (k < 2 ? -600 : 600));
// every light once, in the cell where it stands.
function ownHeads(life) {
  return life.over(...everywhere).flatMap(({ x: i, z: j, signals }) => {
    const { x, y, z, dx, dz, prop, count } = signals ?? { count: 0 };
    return Array.from({ length: count }, (_, k) => ({ x: x[k], y: y[k], z: z[k], dx: dx[k], dz: dz[k], prop: prop[k] }))
      .filter((head) => cellOf(head.x) === i && cellOf(head.z) === j);
  });
}

test("toronto has one breakable assembly per signal site and no duplicate solid poles", () => {
  const poles = district.props.filter(p => p.kind === "signal");
  const heads = ownHeads(openLife({ district: { props: poles } }));
  const fixed = new Set(district.obstacles.map(([x, z]) => [x, z].join()));
  expect(poles.length).toBeGreaterThan(800);
  expect(poles.every(p => !fixed.has([p.x, p.z].join()))).toBeTrue();
  expect(heads.length).toBe(poles.length + poles.filter(p => p.look === "wide").length);
  expect(new Set(heads.map(({ prop }) => prop)).size).toBe(poles.length);
  expect(heads.every(h => h.y > 4 && h.y < 6 && Math.abs(Math.hypot(h.dx, h.dz) - 1) < 1e-4)).toBeTrue();
  expect(heads.some(h => Math.hypot(h.x - 21.745, h.z + 268.604) < 85)).toBeTrue();
});

test("a signal takes both heads and its sign down, releases traffic and resets independently", () => {
  const pole = { kind: "signal", sign: "bremner", x: 0, z: 0, angle: 0 };
  const { props, scene, life } = signalScene([{ ...pole, look: "wide" }, { ...pole, x: 40 }]);
  const lights = trafficLights(life, props.broken);
  lights.step(22);
  const stop = () => lights.signal(-6.6, 20, 0, -1);
  const matrix = (name, index = 0) => {
    const m = new T.Matrix4();
    scene.getObjectByName(name).getMatrixAt(index, m);
    return m;
  };
  const mast = () => matrix("street-wide-signal");
  // the pole of a wide street and the plain one are two designs. one mesh holds the names of all.
  expect(scene.getObjectByName("street-names").count).toBe(2);
  const sign = (k = 0) => matrix("street-names", k);
  const other = sign(1);
  const before = mast();
  expect(stop()).toBeLessThan(20);
  const hit = "0,0,-16,0,1";
  expect(props.sync(hit)).toBe(1);
  expect(props.sync(hit)).toBe(0);
  expect(ownHeads(life).map(h => props.broken.has(h.prop))).toEqual([true, true, false]);
  expect(stop()).toBe(Infinity);
  expect(lights.signal(33.4, 20, 0, -1)).toBeLessThan(20);
  props.update(pole, 0.1);
  expect(mast()).not.toEqual(before);
  expect(sign()).toEqual(mast());
  expect(sign(1)).toEqual(other);
  for (let frame = 0; frame < 720 && props.active; frame++) props.update(pole, 1 / 60);
  expect(props.active).toBe(0);
  expect(sign()).toEqual(mast());
  const tip = new T.Vector3(-6.6, 6.25, 0.31).applyMatrix4(mast());
  expect(tip.y).toBeGreaterThan(0);
  expect(tip.y).toBeLessThan(1);
  props.sync("");
  props.update(pole, 0);
  expect(mast()).toEqual(before);
  expect(sign()).toEqual(before);
  expect(props.broken.size).toBe(0);
  expect(stop()).toBeLessThan(20);
});

test("a sign has its name as long as a driver can read it, however many streets a city has", () => {
  const poles = Array.from({ length: 120 }, (_, i) => ({ kind: "signal", sign: "s" + i, x: 0, z: i * 30, angle: 0 }));
  const { props, scene, written } = signalScene(poles);
  const place = new T.Matrix4();
  const slots = () => {
    const mesh = scene.getObjectByName("street-names");
    return Array.from({ length: mesh.count }, (_, i) => {
      mesh.getMatrixAt(i, place);
      const z = place.elements[14];
      return { slot: mesh.geometry.attributes.slot.array[i], name: "s" + z / 30, z };
    });
  };
  let most = 0;
  // to the end of the road and back at 100 metres in a second.
  for (let i = 0; i < 4320; i++) {
    const z = 3600 - Math.abs(i / 0.6 - 3600);
    props.update({ x: 3, z }, 1 / 60);
    if (i % 60 || i < 10) continue;
    const named = slots().filter(({ slot }) => slot >= 0);
    most = Math.max(most, named.length);
    expect(slots().filter((sign) => Math.abs(sign.z - z) < 200 && sign.slot < 0)).toEqual([]);
    expect(named.filter(({ slot, name }) => written.get(slot) !== name)).toEqual([]);
  }
  expect(most).toBeGreaterThan(14);
  expect(most).toBeLessThanOrEqual(32);
});

test("traffic in the curb lane waits behind opening streetcar doors, then continues", () => {
  const sim = lane(),
    car = sim.update(focus, 0)[0];
  const tram = { x: 0, z: car.z - 29, dx: 0, dz: -1, speed: 0, radius: 1.42, doors: 0.4 };
  for (let i = 0; i < 400; i++) sim.update(focus, 1 / 30, null, 15, [], [tram]);
  expect(car.speed).toBeLessThan(0.1);
  expect(car.z - tram.z).toBeGreaterThanOrEqual(5);
  expect(car.braking).toBe(true);
  tram.doors = 0;
  for (let i = 0; i < 145; i++) sim.update(focus, 1 / 30, null, 15, [], [tram]);
  expect(car.z).toBeLessThan(tram.z - 2);
  expect(car.speed).toBeGreaterThan(4);
});

test("traffic stops for a pedestrian, the player's car and streetcars crossing the lane", () => {
  for (const kind of ["walker", "player", "tram"]) {
    const sim = lane(),
      car = sim.update(focus, 0)[0];
    const { x } = car,
      z = car.z - 22;
    const tram = { x, z, dx: 1, dz: 0, radius: 1.42 };
    const driver = { x, z, carX: x, carZ: z, carHeading: 0, speed: 0 };
    for (let i = 0; i < 350; i++)
      sim.update(
        kind === "player" ? driver : focus,
        1 / 30,
        null,
        15,
        kind === "walker" ? [{ x, z }] : [],
        kind === "tram" ? [tram] : [],
      );
    expect(car.z - z).toBeGreaterThan(3);
    expect(car.speed).toBeLessThan(0.1);
  }
});

test("local traffic stays bounded and active across Toronto and resets on distant jumps", () => {
  const flow = trafficOn({ district: { roads: district.roads }, counts: survey.sites });
  for (const [x, z] of [
    [21.745, -268.604],
    [-1696, -871],
    [-1119, -2557],
    [-2200, 439],
  ]) {
    const pose = { x, z, spectating: true };
    const fleet = flow.update(pose, 0);
    const start = fleet.map((c) => [c.x, c.z]);
    expect(fleet.length).toBeGreaterThan(4);
    expect(fleet.length).toBeLessThanOrEqual(32);
    expect(start.every(([a, b]) => Math.hypot(x - a, z - b) < 246)).toBe(true);
    for (let i = 0; i < 120; i++) flow.update(pose, 1 / 30);
    expect(flow.obstacles.length).toBe(fleet.length * 2);
    expect(fleet.some((c, i) => start[i] && Math.hypot(c.x - start[i][0], c.z - start[i][1]) > 18)).toBe(
      true,
    );
  }
});

test("a one-way street with streetcar rails in the curb lane uses the opposite lane", () => {
  const services = [
    {
      points: [
        [3.6, 500],
        [3.6, -500],
      ],
    },
  ];
  const car = lane(services).update(focus, 0)[0];
  expect(car.x).toBeCloseTo(-3.6, 2);
  expect(car.dz).toBeCloseTo(-1, 2);
});

test("a driver yields before a turning streetcar reaches a crossing, then clears it", () => {
  const sim = lane(),
    car = sim.update(focus, 0)[0];
  const crossingZ = car.z - 26;
  // initially the streetcar and driver are parallel. the track bends into the lane.
  const tram = {
    x: car.x - 14,
    z: crossingZ + 6,
    dx: 0,
    dz: -1,
    speed: 6,
    front: true,
    sample(s) {
      const d = s - 15.1;
      return { x: this.x + Math.max(0, d - 6), z: this.z - Math.min(d, 6) };
    },
  };
  for (let i = 0; i < 210; i++) sim.update(focus, 1 / 30, null, 15, [], [tram]);
  expect(car.z - crossingZ).toBeCloseTo(8.5, 1);
  expect(car.speed).toBeLessThan(0.1);
  for (let i = 0; i < 130; i++) sim.update(focus, 1 / 30);
  expect(car.z).toBeLessThan(crossingZ);
});

test("a driver goes on when the next street arrives, and stops at the last one until then", () => {
  const life = openLife({ district: { roads: [{ ...oneWay, points: [[0, 500], [0, -1500]] }] } });
  const far = [life.cell(0, -2), life.cell(0, -3)], flow = trafficFlow(life, { capacity: 1 });
  for (const { x, z } of far) life.remove(x, z);
  life.work();
  const [car] = flow.update(focus, 0), { path } = car;
  const start = () => ({ ...focus, z: car.z });
  while (path.length - car.s > 40) flow.update(start(), 1 / 30);
  // the lane ends exactly at the edge of the last cell here.
  expect(car.z - (path.length - car.s)).toBeCloseTo(-512, 1);
  life.add(far[0]);
  life.work();
  flow.update(start(), 1 / 30);
  expect(path.length - car.s).toBeGreaterThan(200);
  for (let i = 0; i < 900; i++) flow.update(start(), 1 / 30);
  expect(car.z).toBeLessThan(-700);
  expect(car.x).toBeCloseTo(3.6, 5);
});

test("every street of the map is in the cells once, cut only where a cell ends", () => {
  const life = openLife({ district: { roads: district.roads } });
  const length = (points) => points.reduce((sum, [x, z], i) => (i ? sum + Math.hypot(x - points[i - 1][0], z - points[i - 1][1]) : 0), 0);
  let total = 0;
  for (const cell of life.over(...everywhere)) {
    const { streets, names } = cell;
    for (let i = 0; i < (streets?.count ?? 0); i++) {
      total += length(line(streets, i));
      expect(names[streets.name[i]]).toBeString();
      const [x0, z0, x1, z1] = streets.box.subarray(i * 4, i * 4 + 4);
      expect(x0).toBeGreaterThanOrEqual(cell.x * 512 - 0.02);
      expect(z0).toBeGreaterThanOrEqual(cell.z * 512 - 0.02);
      expect(x1).toBeLessThanOrEqual(cell.x * 512 + 512.02);
      expect(z1).toBeLessThanOrEqual(cell.z * 512 + 512.02);
    }
  }
  expect(total).toBeCloseTo(district.roads.reduce((sum, { points }) => sum + length(points), 0), -1);
});
