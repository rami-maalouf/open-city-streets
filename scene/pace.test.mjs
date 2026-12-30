import { afterEach, beforeEach, expect, test } from "bun:test";
import { createPace } from "../deck/pace.js";

// pictures come every sixteen milliseconds, and the clock of the page stands still between the tasks. that is
// the hardest case: a loop that only waits for the time to pass never ends here.
const real = performance.now;
let clock, pictures;
beforeEach(() => {
  clock = pictures = 0;
  performance.now = () => clock;
  globalThis.requestAnimationFrame = (draw) => setTimeout(() => {
    clock += 16;
    pictures++;
    draw();
  });
});
afterEach(() => {
  performance.now = real;
  delete globalThis.requestAnimationFrame;
});

test("what is on its way gets one look in each picture, and can arrive", async () => {
  const pace = createPace();
  let looks = 0, file = false;
  setTimeout(() => (file = true), 60);
  await pace.settle(() => void looks++, () => !file);
  expect(file).toBe(true);
  expect(pictures).toBeGreaterThan(2);
  expect(looks).toBeLessThanOrEqual(pictures + 4);
});

test("everything that is here already is found without a wait", async () => {
  const pace = createPace(), found = [], here = [1, 2, 3, 4, 5];
  await pace.settle(() => here.length > 0 && found.push(here.shift()), () => here.length > 0);
  expect(found).toEqual([1, 2, 3, 4, 5]);
  expect(pictures).toBeLessThanOrEqual(1);
});

test("a rest costs nothing until the step is over, and then the page draws", async () => {
  const pace = createPace(undefined, 4);
  await pace.rest();
  expect(pictures).toBe(1);
  clock += 3;
  await pace.rest();
  expect(pictures).toBe(1);
  clock += 1;
  await pace.rest();
  expect(pictures).toBe(2);
});

test("behind a dialog nobody waits for a picture, and whoever goes away ends the work", async () => {
  const leave = new AbortController(), pace = Object.assign(createPace(leave.signal), { hurry: true });
  let looks = 0;
  const work = pace.settle(() => void (++looks === 9 && leave.abort()), () => true);
  expect(work).rejects.toThrow();
  await work.catch(() => {});
  expect(looks).toBe(9);
  expect(pictures).toBe(0);
});

const quick = { step: 2, most: 400 };
const after = async (work) => {
  let done = false;
  work.then(() => (done = true), () => (done = "stopped"));
  return { done: () => done, wait: (ms) => Bun.sleep(ms) };
};

test("work that stops the picture waits until the player stands", async () => {
  let x = 0, driving = true;
  const { done, wait } = await after(createPace().calm(() => (driving ? ++x : x), quick));
  await wait(60);
  expect(done()).toBe(false);
  driving = false;
  await wait(60);
  expect(done()).toBe(true);
});

test("it does not wait for ever, nor when somebody needs the work now", async () => {
  let x = 0;
  await createPace().calm(() => ++x, { step: 2, most: 40 });
  expect(x).toBe(20);
  const pace = createPace(), { done, wait } = await after(pace.calm(() => ++x, { step: 2, most: 60000 }));
  await wait(20);
  expect(done()).toBe(false);
  pace.hurry = true;
  await wait(40);
  expect(done()).toBe(true);
});

test("it ends with the game", async () => {
  let x = 0;
  const closing = new AbortController(), { done, wait } = await after(createPace(closing.signal).calm(() => ++x, quick));
  closing.abort();
  await wait(40);
  expect(done()).toBe("stopped");
});
