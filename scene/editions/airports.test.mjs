import { afterAll, expect, test } from "bun:test";
import { join } from "node:path";
import { onDeck } from "../pack/stage.mjs";

// a canvas that takes every stroke and shows nothing.
const before = globalThis.document, strokes = new Proxy(() => strokes, { get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : strokes), set: () => true });
globalThis.document = { createElement: () => ({ style: {}, getContext: () => strokes }) };
afterAll(() => {
  if (before) globalThis.document = before;
  else delete globalThis.document;
});

const packed = await Bun.file(join(import.meta.dir, "../calgary/region/world.json.gz")).bytes();
const { airports } = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(packed))), [site] = airports;

test("an airport that somebody left half built does not hold up what waits for the land around them", () =>
  onDeck("calgary", ["airports.js", "three.js"], async (load) => {
    const [{ createAirports }, T] = await Promise.all(["airports.js", "three.js"].map(load));
    // the card never has what this airport needs, so it does not stand before the end of the test.
    const update = createAirports({ scene: new T.Scene(), data: { airports, roads: [] }, schedule() {}, prepare: () => new Promise(() => {}) });
    const at = (away) => update({ x: site.access[0] + away, z: site.access[1] }, 0, 12, null, 0);
    expect(update.busy()).toBe(false);
    at(9000);
    expect(update.busy()).toBe(true);
    // the player opens the atlas and goes to a place far from here, and comes back later.
    at(40000);
    expect(update.busy()).toBe(false);
    at(9000);
    expect(update.busy()).toBe(true);
  }));
