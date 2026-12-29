import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { supplyMap } from "../deck/map-supply.js";

const pieces = { ground: [[0, 0, "a"], [0, 1, "b"]], roofs: [[0, 0, "c"]] };
const { fetch } = globalThis;
let online, asked, given, fetched, control;
const settle = async () => { for (let i = 0; i < 40; i++) await Promise.resolve().then(() => new Promise((done) => setImmediate(done))); };

beforeEach(() => {
  online = true;
  given = [];
  fetched = [];
  asked = { ground: "", roofs: "" };
  control = new AbortController();
  globalThis.fetch = async (url) => {
    const name = new URL(url).pathname.split("/").at(-1);
    fetched.push(name);
    if (!online) throw Error("no line");
    return new Response(Bun.gzipSync("bytes of " + name));
  };
});
afterEach(() => {
  control.abort();
  globalThis.fetch = fetch;
});
const supply = () => supplyMap({
  pieces, directory: "http://city/", asked: (kind) => asked[kind], signal: control.signal, give: (text) => given.push(text),
});

test("a cell that the simulation asks for reaches it as it is, once", async () => {
  const look = supply();
  look();
  await settle();
  expect(given).toEqual([]);
  asked.ground = "0_0 0_1";
  asked.roofs = "0_0";
  look();
  look();
  await settle();
  expect(given.sort()).toEqual(["ground 0 0 bytes of 0_0.ground.a.bin", "ground 0 1 bytes of 0_1.ground.b.bin", "roofs 0 0 bytes of 0_0.roofs.c.bin"]);
  // nothing more comes for what the simulation has.
  asked.ground = asked.roofs = "";
  look();
  await settle();
  expect(given).toHaveLength(3);
  // it may let go of a cell and ask again later.
  asked.ground = "0_1";
  look();
  await settle();
  expect(given.at(-1)).toBe("ground 0 1 bytes of 0_1.ground.b.bin");
  expect(given).toHaveLength(4);
});

test("both street surveys can supply the same cell at the edge of town", async () => {
  asked.region = "0_0 -16_1";
  asked.ground = "0_0";
  const look = supplyMap({
    pieces, directory: "http://city/", asked: (kind) => asked[kind], signal: control.signal,
    region: (i, j) => "roads+" + (i + j), give: (text) => given.push(text),
  });
  look();
  look();
  await settle();
  expect(given.sort()).toEqual(["ground 0 0 bytes of 0_0.ground.a.bin", "region -16 1 roads+-15", "region 0 0 roads+0"]);
  expect(fetched).toEqual(["0_0.ground.a.bin"]);
});

test("a cell without a file is empty, and needs no request", async () => {
  const look = supply();
  asked.ground = "-9_4";
  look();
  await settle();
  expect(given).toEqual(["ground -9 4 "]);
  expect(fetched).toEqual([]);
});

test("a cell comes again while the simulation still waits for it, and also after a broken line", async () => {
  jest.useFakeTimers();
  try {
    const warn = console.warn;
    console.warn = () => {};
    const look = supply();
    online = false;
    asked.ground = "0_0";
    look();
    for (let i = 0; i < 20; i++) await Promise.resolve();
    expect([given.length, fetched.length]).toEqual([0, 1]);
    online = true;
    jest.advanceTimersByTime(1001);
    for (let i = 0; i < 20; i++) await Promise.resolve();
    expect(fetched).toHaveLength(2);
    // two seconds later it comes a second time, then after four seconds.
    jest.advanceTimersByTime(1001);
    for (let i = 0; i < 20; i++) await Promise.resolve();
    expect(fetched).toHaveLength(2);
    console.warn = warn;
  } finally {
    jest.useRealTimers();
  }
});
