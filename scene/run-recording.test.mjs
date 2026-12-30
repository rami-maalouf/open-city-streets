import { expect, test } from "bun:test";
import { runRecording } from "../deck/run-recording.js";

const pose = {
  x: 0,
  z: 1,
  heading: Math.PI - 0.2,
  carX: 0,
  carZ: 1,
  carHeading: 0.1,
  walking: false,
  speed: 8,
  steering: -1,
  slip: 0,
  impact: 0,
  ticks: 600,
  rpm: 2100,
  gear: 1,
  throttle: 1,
  brake: 0,
};

test("empty, single and repeated final captures are bounded and detached from live inputs", () => {
  const tape = runRecording();
  expect(tape.sample(0)).toBeNull();
  const player = { ...pose };
  const car = { x: 3, z: 4, heading: 0, speed: 3, steering: 0, brakeLight: false };
  const rival = { ...car, speeds: new Float32Array(1000), name: "Maya" };
  tape.capture(0, player, [rival], 15, "clear", "", "");
  player.x = 20;
  rival.x = 80;
  const frame = tape.sample(-10);
  expect(frame.pose).toEqual(pose);
  expect(frame.rivals).toEqual([{ ...car, finishTicks: null }]);
  frame.pose.x = 12;
  frame.rivals[0].x = 24;
  expect(tape.sample(500).pose.x).toBe(0);
  expect(tape.sample(500).rivals[0].x).toBe(3);
  tape.capture(0, player, [rival], 15, "clear", "", "", true);
  expect(tape.sample(0).pose.x).toBe(20);
  expect(tape.sample(0).rivals[0].x).toBe(80);
});

test("a job replays all driving fields, rotates the short way, and steps discrete events", () => {
  const tape = runRecording();
  tape.capture(0, pose, null, 23.75, "clear", "a", "b");
  const next = {
    ...pose,
    x: 10,
    z: 5,
    heading: -Math.PI + 0.2,
    carX: 10,
    carZ: 5,
    carHeading: 2 * Math.PI - 0.1,
    speed: 10,
    steering: 1,
    slip: 0.6,
    impact: 0.5,
    ticks: 610,
    rpm: 3100,
    gear: 2,
    throttle: 0,
    brake: 1,
  };
  tape.capture(10, next, [], 0.25, "snow", "c", "d");
  const frame = tape.sample(5);
  expect(frame.pose).toEqual({
    ...pose,
    x: 5,
    z: 3,
    heading: expect.closeTo(Math.PI),
    carX: 5,
    carZ: 3,
    carHeading: expect.closeTo(0),
    speed: 9,
    steering: 0,
    slip: 0.3,
    impact: 0.25,
    ticks: 605,
    rpm: 2600,
    throttle: 0.5,
    brake: 0.5,
  });
  expect(frame.hour).toBeCloseTo(0);
  expect(frame.rivals).toEqual([]);
  expect([frame.weather, frame.broken, frame.parked]).toEqual(["clear", "a", "b"]);
  expect(tape.sample(10)).toEqual({
    pose: next,
    rivals: [],
    hour: 0.25,
    weather: "snow",
    broken: "c",
    parked: "d",
  });
  expect(tape.sample(2.5).pose.x).toBeCloseTo(2.5);
  expect(tape.sample(2.5).hour).toBeCloseTo(23.875);
});

test("rivals cross the line at their actual finish tick between frames", () => {
  const tape = runRecording();
  const rival = {
    x: 0,
    z: 2,
    heading: Math.PI - 0.2,
    speed: 9,
    steering: 0.6,
    brakeLight: false,
    finishTicks: null,
  };
  tape.capture(10, pose, [rival], 12, "rain", "", "");
  Object.assign(rival, { x: 4, heading: -Math.PI + 0.2, brakeLight: true, finishTicks: 14 });
  tape.capture(15, pose, [rival], 12, "rain", "", "");
  const halfway = tape.sample(12).rivals[0];
  expect(halfway.x).toBe(2);
  expect(halfway.heading).toBeCloseTo(Math.PI);
  expect(halfway.brakeLight).toBe(false);
  expect(halfway.finishTicks).toBeNull();
  expect(tape.sample(14).rivals[0]).toEqual(rival);
  expect(tape.sample(15).rivals[0]).toEqual(rival);
  expect(tape.sample(13.99).rivals[0].finishTicks).toBeNull();
});

test("sampling stays near 12 hz and keeps the exact last frame through repeated ring wraps", () => {
  const tape = runRecording();
  const push = (t, final = false) => tape.capture(t, { ...pose, x: t }, [], 13, "clear", "", "", final);
  for (let i = 0; i <= 72003; i++) push(i);
  expect(tape.start).toBe(36000);
  expect(tape.end).toBe(72000);
  push(72003, true);
  expect(tape.start).toBe(36005);
  expect(tape.end).toBe(72003);
  for (const t of [72003, 39914.5, 36006, 51502.75]) expect(tape.sample(t).pose.x).toBeCloseTo(t);
  expect(tape.sample(-1).pose.x).toBe(tape.start);
  expect(tape.sample(99999).pose.x).toBe(tape.end);
  push(180000);
  expect(tape.start).toBe(180000);
  expect(tape.end).toBe(180000);
});

test("long circuits keep the start and interpolate the rivals' road height and pitch", () => {
  const tape = runRecording(20);
  const rival = { x: 1, z: 2, heading: 0, speed: 22, steering: 0, brakeLight: false };
  tape.capture(0, pose, [], 8, "clear", "", "");
  tape.capture(54000, pose, [{ ...rival, roadY: 2, roadPitch: .01 }], 8, "clear", "", "");
  tape.capture(54005, pose, [{ ...rival, roadY: 2.2, roadPitch: .03 }], 8, "clear", "", "");
  expect(tape.start).toBe(0);
  const car = tape.sample(54002.5).rivals[0];
  expect(car.roadY).toBeCloseTo(2.1);
  expect(car.roadPitch).toBeCloseTo(.02);
});
