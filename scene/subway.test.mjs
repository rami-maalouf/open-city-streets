import { test, expect } from "bun:test";
import { journey, nearestStation, serviceAt } from "../deck/subway.js";
import line from "../deck/subway.json";
import city from "../deck/district.json";

const { stations } = line;
test("a continuous TTC line 1 trip crosses Union between St Andrew and King", () => {
  expect(stations.map((s) => s.name)).toEqual([
    "Dupont",
    "Spadina",
    "St George",
    "Museum",
    "Queen's Park",
    "St Patrick",
    "Osgoode",
    "St Andrew",
    "Union",
    "King",
    "Queen",
    "TMU",
    "College",
    "Wellesley",
    "Bloor",
    "Rosedale",
    "Summerhill",
    "St Clair",
    "Davisville",
    "Eglinton",
  ]);
  expect(stations[0].distance).toBe(0);
  expect(stations.at(-1).distance).toBeGreaterThan(11600);
  for (const [i, station] of stations.entries()) {
    expect(station.x).toBeGreaterThan(city.bounds[0]);
    expect(station.x).toBeLessThan(city.bounds[2]);
    expect(station.z).toBeGreaterThan(city.bounds[1]);
    expect(station.z).toBeLessThan(city.bounds[3]);
    if (!i) continue;
    const previous = stations[i - 1];
    const interval = station.distance - previous.distance;
    expect(interval).toBeGreaterThan(350);
    expect(interval).toBeLessThan(1130);
  }
});

test("onboard and platform signs follow both directions through Union and both turnbacks", () => {
  const names = stations.map((s) => s.name);
  for (const [current, incoming, direction, next, destination] of [
    ["Union", 1, 1, "King", "Finch"],
    ["Union", -1, -1, "St Andrew", "Vaughan"],
    ["Eglinton", 1, -1, "Davisville", "Vaughan"],
    ["Dupont", -1, 1, "Spadina", "Finch"],
  ]) {
    expect(serviceAt(names, names.indexOf(current), incoming)).toEqual({
      current,
      direction,
      next,
      destination,
    });
  }
});

test("entrance totems are near surveyed stairs and off the paved roads and props", () => {
  expect(nearestStation(stations, null)).toBeNull();
  expect(nearestStation(stations, { x: 21.7, z: -268.6 })).toBeNull();
  expect(nearestStation(stations, { x: -583, z: -916 })).toBe("Union");
  let count = 0;
  for (const stop of stations)
    for (const [u, v, x, z] of stop.entrances) {
      count++;
      expect(Math.hypot(u - x, v - z)).toBeLessThan(12.01);
      expect(nearestStation(stations, { x, z })).toBe(stop.name);
      let clearance = Infinity;
      for (const [a, b, r] of city.obstacles) clearance = Math.min(clearance, Math.hypot(x - a, z - b) - r);
      for (const { points, width } of city.roads)
        for (let i = 1; i < points.length; i++) {
          const [a, b] = points[i - 1];
          const dx = points[i][0] - a,
            dz = points[i][1] - b;
          const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)));
          clearance = Math.min(clearance, Math.hypot(x - a - dx * t, z - b - dz * t) - width / 2);
        }
      expect(clearance).toBeGreaterThan(0.9);
    }
  expect(count).toBeGreaterThan(40);
});

test("the Rocket brakes to a full stop, opens at rest and reaches each next platform smoothly", () => {
  for (const distance of [215, 419, 500, 792]) {
    const { duration } = journey(0, distance);
    expect(journey(4, distance).door).toBe(1);
    expect(journey(10.3, distance).door).toBe(0);
    expect(journey(10.9, distance).distance).toBe(0);
    const end = journey(duration, distance);
    expect(end.velocity).toBe(0);
    expect(end.distance).toBe(distance);
    let previous = journey(-5, distance);
    for (let i = -99; i <= Math.ceil(duration * 20); i++) {
      const frame = journey(i / 20, distance);
      if (frame.door > 0 && (frame.velocity !== 0 || frame.distance !== 0))
        throw new Error("doors opened away from a platform");
      if (
        frame.distance < previous.distance ||
        frame.velocity > 19.4 ||
        Math.abs(frame.velocity - previous.velocity) > 0.064
      )
        throw new Error("nonphysical acceleration");
      previous = frame;
    }
  }
});
