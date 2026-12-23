import { expect, test } from "bun:test";
import { advance, callAt, depart, railService, serviceLine } from "../deck/rail-service.js";
import { services } from "../deck/streetcars.json";

test("each corridor runs both ways and has a vehicle at a boardable stop", () => {
  const system = railService(services);
  expect(system.lines.map((line) => line.route)).toEqual(
    ["501", "504", "505", "506", "509", "510", "511", "512"].flatMap((route) => [route, route]),
  );
  expect(system.lines.flatMap((line) => line.stops)).toHaveLength(229);
  for (const [index, line] of system.lines.entries()) {
    const reverse = system.lines[index ^ 1];
    expect(line.destination).not.toBe(reverse.destination);
    const tram = system.board(index);
    expect(tram.line).toBe(line);
    expect(tram.dwell).toBeGreaterThan(0);
    expect(tram.speed).toBe(0);
    expect(line.stops[tram.next][0]).toBe(tram.s);
    let previous = 0;
    for (const [position, label] of line.stops) {
      expect(position).toBeGreaterThan(previous);
      expect(position).toBeLessThan(line.length);
      expect(label.length).toBeGreaterThan(0);
      const p = line.sample(position);
      expect(Math.hypot(p.dx, p.dz)).toBeCloseTo(1);
      previous = position;
    }
    system.leave();
    expect(system.focus).toBeNull();
  }
});

test("a 509 on the opposite side of a short shared corridor leaves the platform usable", () => {
  const system = railService(services);
  const harbourfront = system.lines.findIndex((line) => line.route === "509");
  const line = system.lines[harbourfront];
  const other = system.fleet.find((car) => car.line === system.lines[harbourfront + 1]);
  callAt(other, other.line.anchor);
  const car = system.board(harbourfront);
  expect(car.dwell).toBe(10);
  expect(car.next).toBe(line.anchor);
  expect(other.dwell).toBe(10);
});

test("streetcars brake for the stop, board at rest, then close the doors and ring once", () => {
  const line = serviceLine(services[0]);
  const car = depart(line, 4400, line.stops[1][0] - 56);
  for (let i = 0; i < 600 && !car.dwell; i++) advance(car, 1 / 30);
  expect(car.s).toBe(line.stops[1][0]);
  expect(car.dwell).toBe(10);
  let rings = 0;
  for (let i = 0; i < 330; i++) {
    advance(car, 1 / 30);
    if (i === 60) expect(car.doors).toBe(1);
    if (car.doors || car.dwell) expect(car.speed).toBe(0);
    if (car.ring) {
      expect(car.doors).toBe(0);
      expect(car.next).toBe(2);
      rings++;
    }
  }
  expect(rings).toBe(1);
  expect(car.speed).toBeGreaterThan(0);
});

test("a closed signal holds the tram after boarding, then releases it", () => {
  const system = railService(services);
  const car = system.board(0);
  callAt(car, 1);
  const position = car.s;
  const observer = { ...car.position, spectating: true };
  const red = { signal: () => 0 };
  for (let i = 0; i < 120; i++) system.update(0.1, observer, red);
  expect(car.dwell).toBe(0);
  expect(car.doors).toBe(0);
  expect(car.s).toBe(position);
  for (let i = 0; i < 30; i++) system.update(0.1, observer);
  expect(car.s).toBeGreaterThan(position + 4);
});

test("all services make progress together through track junctions", () => {
  const system = railService(services);
  const travel = new Float64Array(system.fleet.length);
  const far = { x: 10000, z: 10000 };
  for (let i = 0; i < 1200; i++) {
    system.update(0.1, far);
    system.fleet.forEach((car, j) => (travel[j] += car.speed * 0.1));
  }
  expect(Math.min(...travel)).toBeGreaterThan(350);
});
