import { expect, test } from "bun:test";
import { createPace } from "../deck/pace.js";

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
  const start = performance.now();
  await createPace().calm(() => ++x, { step: 2, most: 40 });
  expect(performance.now() - start).toBeGreaterThan(30);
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
