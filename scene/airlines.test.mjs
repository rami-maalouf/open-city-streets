import { expect, test } from "bun:test";
import { airlineFor } from "../deck/airlines.js";
import { aircraftShape } from "../deck/airliner-shapes.js";
import { flightPose } from "../deck/flight-deck.js";
import { buildAircraft } from "../deck/airliner-parts.js";
import { jointCount } from "../deck/airliner-skin.js";

function flight(airports, runway, state = 0, previous, jet = true) {
  return flightPose(
    [0, 0, 0, 0, 0, 0, 0, 0, 0, state, 0, Number(jet), runway, 1, 1, 0].join(","),
    airports?.map((code) => ({ code })),
    previous,
  );
}

test("airport selection drives the same aircraft profile for flights and static traffic", () => {
  for (const [code, name, model] of [
    ["BEY", "Middle East Airlines", "A320-200"],
    ["DXB", "Emirates", "A380-800"],
    ["DWC", "Emirates SkyCargo", "777-300ERSF"],
    ["JFK", "Delta", "A220-300"],
    ["LGA", "Delta", "A220-300"],
    ["EWR", "United", "737-800"],
    ["YYC", "WestJet", "737-800"],
    ["SFO", "United", "737-800"],
    ["OAK", "Southwest", "737-800"],
  ]) {
    const { airline, airport } = flight(["other", code], 1, 2);
    expect(airport).toBe(code);
    expect(airline).toBe(airlineFor(code, true));
    expect(airline).toMatchObject({ name, model, jet: true });
    expect(Boolean(airline.cargo)).toBe(code === "DWC");
    expect(aircraftShape(airline.type)).toBeDefined();
  }
});

test("landing at another airport preserves the original jet until the next flight", () => {
  const runways = ["JFK", "JFK", "EWR"];
  const outbound = flight(runways, 1, 2);
  const touchdown = flight(runways, 2, 4, outbound);
  const rollout = flight(runways, 2, 4, touchdown);
  expect(rollout.airport).toBe("EWR");
  expect(rollout.airline).toBe(outbound.airline);
  expect(flight(runways, 2, 0, rollout).airline.id).toBe("united");
  expect(flight(runways, 2, 2, outbound).airline.id).toBe("united");
});

test("Toronto shortcuts keep their operators and free flights never inherit them", () => {
  expect(flight(undefined, 0, 0, null, false).airline.name).toBe("Porter");
  expect(flight(undefined, 2).airline.name).toBe("Air Canada");
  const prop = flight(["BEY"], 0, 0, null, false).airline;
  expect(prop).toMatchObject({ jet: false, model: "Dash 8-400", name: "Free flight" });
  for (const jet of [true, false]) expect(airlineFor(undefined, jet).registration).toBeUndefined();
});

test("exterior, ground contact and cockpit use dimensions for the selected airframe", () => {
  for (const [type, length, span] of [
    ["A320-200", 37.57, 35.8],
    ["737-800", 39.47, 35.79],
    ["777-300ER", 73.86, 64.8],
    ["A380-800", 72.73, 79.75],
    ["A220-300", 38.7, 35.1],
    ["Dash 8-400", 32.83, 28.42],
  ]) {
    const spec = aircraftShape(type);
    expect(spec).toMatchObject({ type, length, span });
    expect(spec.body[0][0]).toBeCloseTo(-length / 2);
    expect(spec.body.at(-1)[0]).toBeLessThanOrEqual(length / 2);
    expect(spec.cockpit).toBeGreaterThan(0);
    expect(spec.cockpit).toBeLessThan(length / 4);
    expect(
      spec.body.every(([, radius, y, top, bottom]) => radius > 0 && top > y && y > bottom && bottom > 0),
    ).toBe(true);
    expect(spec.body.every(([z], i) => !i || spec.body[i - 1][0] < z)).toBe(true);
  }
});

test("the DXB double-decker places four intakes ahead of the swept wing and runs on 22 wheels", () => {
  const spec = aircraftShape(airlineFor("DXB", true).type);
  expect(spec.engines).toHaveLength(2);
  for (const pod of spec.engines) {
    const [, leading, , height] = spec.wing.find(([span]) => span === pod.x);
    const intake = pod.front;
    expect(intake).toBeLessThan(leading);
    expect(intake + pod.length).toBeGreaterThan(leading);
    expect(pod.mount).toBeCloseTo(height);
  }
  expect(4 * (spec.bogie.length + spec.bodyGear.bogie.length) + 2).toBe(22);
  expect(airlineFor("DWC", true)).toMatchObject({ type: "777-300ER", cargo: true });
});

test("one A380 has the full span and every flap, near and far", () => {
  const spec = aircraftShape("A380-800"), { geometry, ranges, joints } = buildAircraft(spec, true);
  for (const name of ["flap", "aileron"]) expect(joints.filter(({ kind }) => kind === name)).toHaveLength(6);
  // the far list draws fewer triangles of the same points.
  expect(ranges.far[1]).toBeLessThan(ranges.near[1] / 3);
  for (const [start, count] of [ranges.near, ranges.far]) {
    const { position } = geometry.attributes, across = Array.from({ length: count }, (_, i) => position.getX(geometry.index.getX(start + i)));
    expect(across.reduce((a, b) => Math.min(a, b))).toBeCloseTo(-spec.span / 2);
    expect(across.reduce((a, b) => Math.max(a, b))).toBeCloseTo(spec.span / 2);
  }
});

test("every aircraft fits the joints of the one shader", () => {
  for (const type of ["Dash 8-400", "A220-300", "A320-200", "737-800", "777-300ER", "A380-800"])
    expect(buildAircraft(aircraftShape(type), type !== "Dash 8-400").joints.length).toBeLessThanOrEqual(jointCount);
});
