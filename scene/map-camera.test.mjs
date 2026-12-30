import { expect, test } from "bun:test";
import { mapCamera, mapGestures } from "../deck/map-camera.js";

const bounds = [-350, -1200, 650, 800];

function camera(repaint = () => {}) {
  const view = mapCamera(bounds, repaint);
  view.resize(820, 420);
  view.fit();
  return view;
}

function at(view, point, u, v) {
  expect(view.X(point.z)).toBeCloseTo(u, 7);
  expect(view.Y(point.x)).toBeCloseTo(v, 7);
}

test("zooming out off-centre reveals the whole driving region and keeps it fitted on rotation", () => {
  const region = [-98304, -79872, 61440, 110592];
  const view = mapCamera(region, () => {}, { contain: true });
  view.resize(846, 737);
  view.center(22, -262, 0.2);
  const anchor = view.point(670, 248);
  view.move(0.4, 670, 248);
  at(view, anchor, 670, 248);
  for (let step = 0; step < 12; step++) view.move(0.55, 56, 590);
  for (const [w, h] of [[846, 737], [366, 354], [524, 326]]) {
    view.resize(w, h);
    view.move(1, 100, 100, -250, 120);
    expect(view.scale).toBeCloseTo(view.fitScale(region), 10);
    expect(view.X(region[3])).toBeGreaterThanOrEqual(9.99);
    expect(view.X(region[1])).toBeLessThanOrEqual(w - 9.99);
    expect(view.Y(region[0])).toBeGreaterThanOrEqual(9.99);
    expect(view.Y(region[2])).toBeLessThanOrEqual(h - 9.99);
    expect(view.point(w / 2, h / 2)).toEqual({ x: -18432, z: 15360 });
  }
});

test("the whole selected waterfront course stays in frame on rotation until the player pans", () => {
  const region = [-98304, -79872, 61440, 110592];
  const view = mapCamera(region, () => {}, { contain: true });
  view.resize(846, 648);
  view.frame([-631, -808, 377, 459], region);
  view.resize(366, 354);
  expect(view.Y(377)).toBeLessThanOrEqual(315);
  expect(view.X(459)).toBeGreaterThanOrEqual(33);
  expect(view.X(-808)).toBeLessThanOrEqual(289);
  view.move(2, 100, 120);
  const center = view.point(183, 177);
  view.resize(846, 648);
  expect(view.point(423, 324)).toEqual(center);
});

test("fit keeps north up, east to the right and ten pixels of padding", () => {
  const view = camera();
  expect(view.scale).toBeCloseTo(0.4);
  at(view, { x: -350, z: 800 }, 10, 10);
  at(view, { x: 650, z: -1200 }, 810, 410);
  expect(view.point(410, 210)).toEqual({ x: 150, z: -200 });
  view.resize(380, 720);
  view.fit();
  expect(view.scale).toBeCloseTo(0.18);
  at(view, { x: -350, z: 800 }, 10, 270);
  at(view, { x: 650, z: -1200 }, 370, 450);
  view.fit([-200, -400, 100, 200]);
  expect(view.scale).toBeCloseTo(0.6);
  expect(view.point(190, 360)).toEqual({ x: -50, z: -100 });
});

test("resize preserves a zoomed center and only invalidates the cache for real dimensions", () => {
  let paints = 0;
  const view = camera(() => paints++);
  view.center(120, -530, 1.5);
  const before = view.revision,
    calls = paints;
  view.resize(820, 420);
  view.resize(0, 480);
  view.resize(520, 0);
  expect(view.revision).toBe(before);
  expect(paints).toBe(calls);
  view.resize(520, 480);
  expect(view.revision).toBe(before + 1);
  expect(paints).toBe(calls + 1);
  expect(view.scale).toBe(1.5);
  expect(view.point(260, 240)).toEqual({ x: 120, z: -530 });
});

test("zoom preserves the cursor anchor even at the scale limits and clamps panning to the region", () => {
  const view = camera();
  const pin = view.point(541.75, 110.5);
  for (const [factor, scale] of [
    [2, 0.8],
    [100, 3],
    [0.001, 0.4],
  ]) {
    view.move(factor, 541.75, 110.5);
    at(view, pin, 541.75, 110.5);
    expect(view.scale).toBeCloseTo(scale);
  }
  view.move(1, 410, 210, 5000, -5000);
  expect(view.point(410, 210)).toEqual({ x: 650, z: 800 });
  view.move(1, 410, 210, -5000, 5000);
  expect(view.point(410, 210)).toEqual({ x: -350, z: -1200 });
});

// dispatch through the actual listeners, with a canvas offset in page coordinates.
function gestures() {
  const view = camera();
  view.center(150, -200, 1);
  const captured = [],
    picks = [];
  const controller = new AbortController();
  const canvas = Object.assign(new EventTarget(), {
    clientHeight: 420,
    dataset: {},
    getBoundingClientRect: () => ({ left: 31, top: 57 }),
    setPointerCapture: (id) => captured.push(id),
    removeAttribute(key) {
      if (key === "data-dragging") delete this.dataset.dragging;
    },
  });
  let enabled = true;
  mapGestures(canvas, {
    signal: controller.signal,
    enabled: () => enabled,
    move: view.move,
    pick: (u, v, event) => picks.push({ u, v, event }),
  });
  function send(type, id, u, v, extra = {}) {
    const event = Object.assign(new Event(type, { cancelable: true }), {
      pointerId: id,
      clientX: u + 31,
      clientY: v + 57,
      button: 0,
      ...extra,
    });
    canvas.dispatchEvent(event);
    return event;
  }
  return { view, canvas, captured, picks, send, controller, enable: (value) => (enabled = value) };
}

test("a single tap tolerates hand jitter and picks the release point in canvas pixels", () => {
  const { view, picks, captured, send } = gestures();
  const before = view.revision;
  send("pointerdown", 7, 240, 120);
  send("pointermove", 7, 243, 122);
  const release = send("pointerup", 7, 242, 122);
  send("pointerup", 7, 242, 122);
  expect(captured).toEqual([7]);
  expect(picks).toHaveLength(1);
  expect(picks[0].event).toBe(release);
  expect([picks[0].u, picks[0].v]).toEqual([242, 122]);
  expect(view.revision).toBe(before);
});

test("pan follows the finger and returning to the starting point cannot trigger travel", () => {
  const { view, picks, canvas, send } = gestures();
  const pin = view.point(350, 190);
  send("pointerdown", 1, 350, 190);
  send("pointermove", 1, 353, 194);
  at(view, pin, 353, 194);
  send("pointermove", 1, 301, 227);
  at(view, pin, 301, 227);
  expect(canvas.dataset.dragging).toBeDefined();
  send("pointermove", 1, 350, 190);
  send("pointerup", 1, 350, 190);
  expect(canvas.dataset.dragging).toBeUndefined();
  expect(picks).toEqual([]);
  // a rapid swipe may deliver the up event without any move events.
  send("pointerdown", 2, 350, 190);
  send("pointerup", 2, 350, 240);
  expect(picks).toEqual([]);
});

test("pinch translates its midpoint, then one finger can keep panning without a pick", () => {
  const { view, picks, captured, send } = gestures();
  const pin = view.point(300, 200);
  send("pointerdown", 1, 200, 200);
  send("pointerdown", 2, 400, 200);
  send("pointerdown", 3, 700, 240);
  send("pointerup", 3, 700, 240);
  expect(captured).toEqual([1, 2]);
  send("pointermove", 2, 500, 200);
  expect(view.scale).toBeCloseTo(1.5);
  at(view, pin, 350, 200);
  send("pointermove", 1, 200, 260);
  expect(view.scale).toBeCloseTo(Math.hypot(300, 60) / 200);
  at(view, pin, 350, 230);
  send("pointerup", 2, 500, 200);
  send("pointermove", 1, 212, 250);
  at(view, pin, 362, 220);
  send("pointerup", 1, 212, 250);
  expect(picks).toEqual([]);
});

test("two stationary fingers and a cancelled pinch never turn the remaining finger into a tap", () => {
  for (const end of ["pointerup", "pointercancel", "lostpointercapture"]) {
    const { picks, send } = gestures();
    send("pointerdown", 1, 200, 200);
    send("pointerdown", 2, 400, 200);
    send(end, 1, 200, 200);
    send("pointerup", 2, 400, 200);
    expect(picks).toEqual([]);
  }
});

test("cancellation releases a drag, ignores late events and permits a fresh tap with the same id", () => {
  for (const end of ["pointercancel", "lostpointercapture"]) {
    const { view, picks, canvas, send } = gestures();
    send("pointerdown", 8, 200, 100);
    send("pointermove", 8, 240, 100);
    send(end, 8, 240, 100);
    expect(canvas.dataset.dragging).toBeUndefined();
    const before = view.revision;
    send("pointermove", 8, 290, 100);
    send("pointerup", 8, 200, 100);
    expect(view.revision).toBe(before);
    expect(picks).toEqual([]);
    send("pointerdown", 8, 200, 100);
    send("pointerup", 8, 200, 100);
    expect(picks).toHaveLength(1);
  }
});

test("pixel, line, page and trackpad wheel zoom stay anchored at the pointer", () => {
  for (const [deltaMode, deltaY, ctrlKey] of [
    [0, -42, false],
    [1, -42 / 16, false],
    [2, -0.1, false],
    [0, -12.25, true],
  ]) {
    const { view, send } = gestures();
    const point = view.point(310, 163);
    const event = send("wheel", 0, 310, 163, { deltaMode, deltaY, ctrlKey });
    expect(event.defaultPrevented).toBe(true);
    expect(view.scale).toBeCloseTo(Math.exp(0.147), 7);
    at(view, point, 310, 163);
  }
});

test("disabled maps, nonprimary buttons and disposed listeners cannot change the map or make a pick", () => {
  const { view, captured, picks, send, controller, enable } = gestures();
  const before = view.revision;
  send("pointerdown", 4, 190, 160, { button: 2 });
  send("pointerup", 4, 190, 160);
  for (const state of ["disabled", "aborted"]) {
    enable(state !== "disabled");
    if (state === "aborted") controller.abort();
    send("pointerdown", 4, 190, 160);
    send("pointerup", 4, 190, 160);
    const event = send("wheel", 0, 190, 160, { deltaY: 60 });
    expect(event.defaultPrevented).toBe(false);
  }
  expect(captured).toEqual([]);
  expect(picks).toEqual([]);
  expect(view.revision).toBe(before);
});
