import { expect, test } from "bun:test";
import { landingTape } from "../deck/landing-film.js";

const base = { heading: 0, pitch: 0, bank: 0, throttle: 0.3, gear: 1, aileron: 0, elevator: 0, rudder: 0, gLoad: 1, rate: 1, x: 0 };
// an approach at sixty metres a second in ticks: down from the given height, then 12 seconds of braking.
function approach({ from = 72, sink = 3, z = 0 } = {}) {
  const list = [], down = Math.round((from / sink) * 60);
  for (let i = 0; i <= down + 720; i++) {
    const roll = Math.max(0, i - down) / 60, speed = i < down ? Math.hypot(60, sink) : 60 - 5 * roll;
    const flown = i <= down ? i : down + 60 * (roll - (2.5 * roll * roll) / 60);
    list.push({ ...base, y: Math.max(0, from - (i * sink) / 60), z: z - flown, speed: Math.max(0, speed), verticalSpeed: i < down ? -sink : 0, state: i < down ? 2 : 4 });
  }
  return { list, down };
}
const play = (tape, list, every = 1) => list.forEach((pose, i) => (i % every === 0 || i === list.length - 1) && tape.capture(pose, i / 60));

test("a landing becomes a film when the aircraft stands, and it holds the touchdown to the tick", () => {
  const tape = landingTape(), { list, down } = approach();
  play(tape, list.slice(0, -2));
  expect(tape.ready).toBe(false);
  play(tape, list.slice(-1));
  expect(tape.ready).toBe(true);
  expect(tape.touchdown - tape.start).toBeCloseTo(down, 0);
  const [before, after] = [-1, 0.01].map((ticks) => tape.sample(tape.touchdown + ticks));
  expect([before.state, after.state]).toEqual([2, 4]);
  expect(before.verticalSpeed).toBeCloseTo(-3, 1);
  // between two recorded poses the aircraft moves on evenly.
  const steps = Array.from({ length: 60 }, (_, i) => tape.sample(tape.start + 300 + i).z);
  for (let i = 1; i < steps.length; i++) expect(steps[i - 1] - steps[i]).toBeCloseTo(1, 3);
  expect(tape.sample(tape.end)).toMatchObject({ speed: 0, state: 4, rate: 1 });
});

test("lost frames do not change the speed of the film", () => {
  const { list } = approach(), [all, few] = [1, 5].map((every) => {
    const tape = landingTape();
    play(tape, list, every);
    return tape.end - tape.start;
  });
  expect(Math.abs(few - all)).toBeLessThan(12);
});

test("only a landing counts: no climb, no crash, and a new approach starts a new film", () => {
  const { list, down } = approach(), tape = landingTape();
  // up again before the runway.
  play(tape, list.slice(0, down - 200));
  play(tape, Array.from({ length: 1800 }, (_, i) => ({ ...list[down - 200], y: 10 + i / 10, z: list[down - 200].z - i, verticalSpeed: 6 })));
  expect(tape.ready).toBe(false);
  // a crash.
  play(tape, [...list.slice(0, down - 5), { ...list[down], state: 5, speed: 0 }]);
  expect(tape.ready).toBe(false);
  // a second approach far away from the first one.
  play(tape, list.slice(0, 400));
  const far = approach({ z: 9000 });
  play(tape, far.list);
  expect(tape.ready).toBe(true);
  expect(tape.sample(tape.start).z).toBeCloseTo(9000, 0);
  // the parked aircraft keeps its film, and rolling away ends it.
  const parked = far.list.at(-1);
  tape.capture({ ...parked }, 99);
  expect(tape.ready).toBe(true);
  tape.capture({ ...parked, state: 1, speed: 2 }, 99.1);
  expect(tape.ready).toBe(false);
});
