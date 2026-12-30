import { expect, test } from "bun:test";
import { chartMarks, destinations } from "../../deck/gta/chart.js";
import { directory } from "../../deck/gta/directory.js";
import { mapCamera } from "../../deck/map-camera.js";

const ctx = { save() {}, restore() {}, measureText: (text) => ({ width: 6.45 * text.length }) };
const places = directory.places.map(([name, x, z]) => ({ name, x, z }));

test("the three shortcuts keep distinct, unobscured labels on the full map", () => {
  for (const [w, h] of [[366, 354], [486, 224], [846, 736]]) {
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
