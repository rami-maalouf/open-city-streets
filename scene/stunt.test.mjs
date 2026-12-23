import { afterEach, beforeEach, expect, test } from "bun:test";
import { stunt, stuntBest } from "../deck/stunt.js";

const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
let saved;

beforeEach(() => {
  saved = null;
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: () => saved,
      setItem: (_, value) => {
        saved = value;
      },
    },
  });
});

afterEach(() => {
  if (original) Object.defineProperty(globalThis, "localStorage", original);
  else delete globalThis.localStorage;
});

function pose(ticks, fields) {
  return { ticks, x: 0, z: -ticks / 6, speed: 10, slip: 0, impact: 0, walking: false, ...fields };
}

test("starts on driving motion and ends after exactly 5400 ticks, including idle time", () => {
  const run = stunt();
  run.update(pose(10, { walking: true }));
  run.update(pose(150, { speed: 0.06 }));
  run.advance(9000);
  expect(run.phase).toBe("ready");
  run.update(pose(1000, { speed: -0.08 }));
  expect(run.phase).toBe("racing");
  expect(run.elapsed).toBe(0);
  run.advance(6399);
  expect(run.remaining).toBe(1);
  run.advance(6333);
  expect(run.elapsed).toBe(5399);
  run.update(pose(6400), "4,1,20");
  run.update(pose(7000), "5,1,20");
  expect(run.phase).toBe("complete");
  expect(run.elapsed).toBe(5400);
  expect(run.remaining).toBe(0);
  expect(run.score).toBe(0);
  expect(run.record).toBe(false);
});

test("full snapshots do not rescore old objects, repeated ids, nudges or rotation alone", () => {
  const bays = [
    [10, 5],
    [-20, -5],
  ];
  const run = stunt((id) => bays[id]);
  run.update(pose(0, { speed: 0 }), "9,2,5");
  run.update(pose(1), "9,2,5;8,1,9,0,-1;8,1,9,0,-1", "0,10,5,2");
  expect(run.score).toBe(100);
  run.update(pose(2), "8,1,8;9,2,5", "0,10.3,5.3,2");
  expect(run.score).toBe(100);
  run.update(pose(3), "8,1,8;9,2,5", "0,10.4,5.3,2");
  expect(run.score).toBe(500);
  expect(run.message).toBe("Car shunt +400");
  run.update(pose(3), "8,1,8;9,2,5", "0,11,6,2");
  run.update(pose(4), "8,1,8;9,2,5", "0,12,6,2;1,-20,-6,2");
  expect(run.score).toBe(1100);
  run.update(pose(1), "12,1,3");
  expect(run.score).toBe(1100);
});

test("without map data, measure from first observed position", () => {
  const run = stunt();
  run.update(pose(1), "", "5,8,-298.7,-0.7");
  run.update(pose(2), "", "5,8.1,-298.8,-0.7");
  expect(run.score).toBe(0);
  run.update(pose(3), "", "5,8.77,-299.7,-0.78");
  expect(run.score).toBe(200);
});

test("combo caps at four, expires after three seconds and combines simultaneous awards", () => {
  const run = stunt();
  run.update(pose(0), "1,1,2;2,1,2;3,1,2;4,1,2;5,1,2");
  expect(run.score).toBe(1400);
  expect(run.message).toBe("Chain +1400");
  expect(run.combo).toBe(4);
  run.advance(90);
  expect(run.message).toBe("");
  run.update(pose(180), "6,1,2");
  expect(run.score).toBe(1800);
  run.advance(361);
  expect(run.combo).toBe(1);
  run.update(pose(362), "7,1,2");
  expect(run.score).toBe(1900);
});

test("a short slide and its continuation score independently of frame rate", () => {
  for (const step of [1, 2, 5, 10]) {
    const run = stunt();
    for (let t = 0; t <= 60; t += step) {
      const frame = pose(t, { slip: 0.7, brake: 1 });
      run.update(frame);
      run.update(frame);
      if (t < 18) expect(run.score).toBe(0);
      if (t >= 18 && t < 48) expect(run.score).toBe(75);
    }
    expect(run.score).toBe(225);
    expect(run.message).toBe("Drift +150");
  }
});

test("still frames, low speed, wall impacts and interrupted slides cannot earn drift points", () => {
  for (const override of [{ z: 4 }, { speed: 2 }, { impact: 0.7 }, { slip: 0.08 }]) {
    const run = stunt();
    for (let t = 0; t <= 90; t++) run.update(pose(t, { slip: 1, ...override }));
    expect(run.score).toBe(0);
  }
  const run = stunt();
  for (const t of [0, 6, 12, 50, 56, 62]) run.update(pose(t, { slip: 0.65 }));
  run.update(pose(71));
  run.update(pose(81, { slip: 0.65 }));
  run.advance(5400);
  expect(run.score).toBe(0);
});

test("personal best is committed once on finish and ties preserve the record", () => {
  saved = "invalid";
  expect(stuntBest()).toBe(0);
  const run = stunt();
  run.update(pose(1), "3,9,2");
  expect(stuntBest()).toBe(0);
  run.advance(5401);
  expect(run.record).toBe(true);
  expect(run.best).toBe(100);
  expect(stuntBest()).toBe(100);
  const tie = stunt();
  expect(tie.best).toBe(100);
  tie.update(pose(0), "2,5,8");
  tie.advance(5400);
  expect(tie.record).toBe(false);
  expect(stuntBest()).toBe(100);
});

test("storage failures leave the result available in the current attempt", () => {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get() {
      throw new Error("blocked");
    },
  });
  const run = stunt();
  run.update(pose(0), "0,-1,7");
  run.advance(5800);
  expect(run.best).toBe(100);
  expect(run.record).toBe(true);
  expect(run.phase).toBe("complete");
});
