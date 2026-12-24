import { expect, test } from "bun:test";
import airports from "../deck/airports.json";
import { ahead, beside, heardAt, inboundPose, inboundText, stopped, strip } from "../deck/inbound-path.js";
import { flightPose } from "../deck/flight-deck.js";
import { progress, service, timetable } from "../deck/inbound.js";
import { commercialFlights } from "./air-feed.mjs";

const [island] = airports, runway = island.runways.find(({ name }) => name === "08/26");

test("the service lands on the runway of the island airport", () => {
  const ends = [strip.from, strip.to].map(([x, z]) => Math.min(...runway.points.map(([a, b]) => Math.hypot(a - x, b - z))));
  expect(Math.max(...ends)).toBeLessThan(0.02);
  const down = inboundPose(0), rest = inboundPose(stopped + 60), long = Math.hypot(strip.to[0] - strip.from[0], strip.to[1] - strip.from[1]);
  const along = ({ x, z }) => Math.hypot(x - strip.from[0], z - strip.from[1]);
  expect(down.y).toBe(0);
  expect(along(down)).toBeGreaterThan(200);
  expect(along(rest)).toBeLessThan(long - 60);
  expect(rest.speed).toBe(0);
  // the middle line is the same from the first moment to the last.
  for (let t = -ahead; t < stopped; t += 1) {
    const { x, z } = inboundPose(t), [u, v] = strip.from, [p, q] = strip.to;
    expect(Math.abs((x - u) * (q - v) - (z - v) * (p - u)) / long).toBeLessThan(0.01);
  }
});

test("place, height and speed belong together, also at the touchdown", () => {
  const step = 0.02;
  for (let t = -ahead; t < stopped - 1; t += 0.37) {
    const a = inboundPose(t - step / 2), b = inboundPose(t + step / 2), now = inboundPose(t);
    if (a.state !== b.state) continue;
    expect(Math.hypot(b.x - a.x, b.z - a.z) / step).toBeCloseTo(now.speed, 1);
    expect((b.y - a.y) / step).toBeCloseTo(now.verticalSpeed, 1);
  }
  const last = inboundPose(-0.01);
  expect(last.verticalSpeed).toBeGreaterThan(-0.8);
  expect(last.pitch).toBeCloseTo(inboundPose(0.01).pitch, 2);
  expect(inboundPose(-ahead).gear).toBe(0);
  expect(inboundPose(-50).gear).toBe(1);
});

test("a wind from the side turns the nose into it, and the wheels meet the runway straight", () => {
  const calm = inboundPose(-40).heading, right = [Math.cos(calm), Math.sin(calm)], wind = { x: right[0] * 8, z: right[1] * 8 };
  expect(inboundPose(-40, wind).heading).toBeLessThan(calm - 0.1);
  expect(inboundPose(-40, { x: -wind.x, z: -wind.z }).heading).toBeGreaterThan(calm + 0.1);
  expect(inboundPose(0, wind).heading).toBeCloseTo(calm, 5);
});

test("the text is one that the flight deck reads", () => {
  const pose = flightPose(inboundText(-20, null), island && null, null, "");
  expect(pose).toMatchObject({ state: 2, jet: false, airport: "YTZ", rate: 1, gear: 1 });
  expect(pose.airline.name).toBe("Porter");
});

test("the sound of the wheels arrives after the picture", () => {
  const [x, z] = beside(210, 312), sent = heardAt(1, x, 1.75, z), p = inboundPose(sent);
  expect(1 - sent).toBeCloseTo(Math.hypot(p.x - x, p.y - 1.75, p.z - z) / 343, 3);
  expect(1 - sent).toBeGreaterThan(0.85);
});

test("the first service comes after half a minute of play, and the next ones every five minutes", () => {
  const due = timetable(), began = 812.4, starts = [], ends = [];
  let before = null;
  for (let s = 0; s < 1000; s += 0.5) {
    const time = due(began + s);
    if (time !== null && before === null) starts.push(s);
    if (time === null && before !== null) ends.push(s);
    before = time;
  }
  expect(starts.map(Math.round)).toEqual([31, 331, 631, 931]);
  expect(ends.map(Math.round)).toEqual([138, 438, 738]);
});

test("whoever watches an arrival sees its end, and misses none of the next ones", () => {
  const due = timetable();
  due(0);
  const down = 30 + ahead;
  expect(due(down + 80, true)).toBe(80);
  expect(due(down + 80)).toBeNull();
  expect(due(down + 295)).toBe(-5);
  // somebody who watched for a very long time finds the timetable as it was.
  expect(due(down + 700, true)).toBe(400);
  expect(due(down + 890)).toBe(-10);
});

test("the words follow the aircraft", () => {
  expect([-95, -60.2, -9.5, -1.5, 0, 5, stopped + 1].map(progress)).toEqual([
    "Lands in 1:35", "Lands in 1:01", "Lands in 0:10", "Lands in 0:02", "Touchdown", "On the runway", "Landed",
  ]);
});

test("a live aircraft never gets a route, also when its feed knows one", () => {
  const at = 1800000000000;
  const jazz = { type: "adsb_icao", t: "DH8D", flight: "POE2458 ", track: 60, gs: 120, seen_pos: 1, lat: 43.62, lon: -79.4, alt_baro: 900, alt_geom: 800, geom_rate: -600, dst: "YTZ", route: "YUL-YTZ" };
  const { planes } = commercialFlights({ now: at, ac: [jazz] }, at);
  expect(planes).toHaveLength(1);
  expect(Object.keys(planes[0]).sort()).toEqual(["id", "jet", "time", "vx", "vy", "vz", "x", "y", "z"]);
  expect(JSON.stringify(planes)).not.toMatch(/YUL|YTZ/);
  expect(service).toEqual({ flight: "PD2458", from: "Montréal (YUL)", to: "Billy Bishop (YTZ)" });
});
