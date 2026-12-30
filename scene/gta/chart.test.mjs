import { expect, test } from "bun:test";
import { chartMarks, destinations, drawDestinations } from "../../deck/gta/chart.js";
import { directory } from "../../deck/gta/directory.js";
import { mapCamera } from "../../deck/map-camera.js";

const ctx = { save() {}, restore() {}, measureText: (text) => ({ width: 6.45 * text.length }) };
const places = directory.places.map(([name, x, z]) => ({ name, x, z }));

test("the full map credit fits beside the scale on small phones", () => {
  for (const w of [300, 352, 366, 487, 846]) {
    for (const scale of [0.0017, 0.1, 0.4, 3]) {
      let bar, credit;
      const ink = {
        ...ctx,
        strokeText() {},
        fillRect(x, y, width) { bar = x + width; },
        fillText(text, x, y, width) {
          if (text === directory.credit) credit = x - Math.min(width, ctx.measureText(text).width);
        },
      };
      drawDestinations(ink, { w, h: 260, scale }, [], directory.credit);
      expect(credit - bar).toBeGreaterThanOrEqual(9);
    }
  }
});

test("a lake pin leaves the three main destinations readable and tappable on a small phone", () => {
  const camera = mapCamera(directory.bounds, () => {}, { contain: true });
  const w = 300, h = 238;
  camera.resize(w, h);
  camera.fit();
  const x = camera.X(-30300), y = camera.Y(19000);
  const pins = [8, 24].map((offset) => ({ start: x - 15, end: x + 15, y: y - offset }));
  const view = { w, h, X: camera.X, Y: camera.Y, scale: camera.scale, pins };
  const hits = destinations(ctx, view, places, null, places[2], directory.overviewLabels, false);
  expect(hits.slice(0, 3).map((hit) => hit.label)).toEqual(["McMaster", "Waterloo", "Toronto"]);
  expect(hits[2].tx).toBeLessThan(hits[2].x);
  for (const item of [...hits, ...chartMarks(ctx, { ...view, pins: [...pins, ...hits] })])
    if (item.y > y - 42 && item.y < y + 10) expect(item.end <= x - 15 || item.start >= x + 15).toBe(true);
});

test("the three shortcuts keep distinct, unobscured labels on the full map", () => {
  for (const [w, h] of [[300, 238], [366, 354], [486, 224], [846, 736]]) {
    const camera = mapCamera(directory.bounds, () => {}, { contain: true });
    camera.resize(w, h);
    camera.fit();
    const view = { w, h, X: camera.X, Y: camera.Y, scale: camera.scale };
    const pins = destinations(ctx, view, places, null, places[2], directory.overviewLabels, false);
    expect(pins.slice(0, 3).map(({ label }) => label)).toEqual(["McMaster", "Waterloo", "Toronto"]);
    const marks = chartMarks(ctx, { ...view, pins });
    if (w > 500) expect(marks.some(({ id }) => id === "401")).toBe(true);
    for (const [i, pin] of pins.entries()) {
      const { start, end, y, label } = pin;
      expect(start, label).toBeGreaterThanOrEqual(0);
      expect(end, label).toBeLessThanOrEqual(w);
      expect(start, label).toBeLessThan(pin.x);
      expect(end, label).toBeGreaterThan(pin.x);
      for (const other of [...pins.slice(i + 1), ...marks])
        if (Math.abs(y - other.y) < 19) expect(start >= other.end || end <= other.start, label).toBe(true);
    }
  }
});
