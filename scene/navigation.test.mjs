import { afterAll, beforeAll, expect, test } from "bun:test";
import { navigation } from "../deck/navigation.js";
import { place } from "../deck/location.js";

const dpr = globalThis.devicePixelRatio;
beforeAll(() => {
  globalThis.devicePixelRatio = 1;
});
afterAll(() => {
  if (dpr === undefined) delete globalThis.devicePixelRatio;
  else globalThis.devicePixelRatio = dpr;
});

// read the world width from the rendered atlas, including cached frames.
function fixture(lifecycle) {
  let span,
    closed = 0,
    full = false;
  const brush = new Proxy(
    {
      // a cell and its brim.
      drawImage(_picture, _left, _top, pixels) {
        span = (516 * canvas.clientWidth) / pixels;
      },
      measureText() {
        return { width: 36 };
      },
    },
    { get: (target, key) => target[key] ?? (() => {}) },
  );
  const canvas = {
    clientWidth: 206,
    clientHeight: 127,
    getContext: () => brush,
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
  };
  const button = {
    getAttribute: () => String(full),
    querySelector: (selector) => (selector === "canvas" ? canvas : {}),
  };
  const document = globalThis.document;
  let draw;
  try {
    globalThis.document = { createElement: () => canvas };
    const life = { version: 1, over: () => [{ x: -1, z: -1, picture: {} }] };
    const atlas = { version: 1, labels: new Map(), over: () => [], close: () => closed++, paint: (_, { scale }) => (span = canvas.clientWidth / scale) };
    draw = navigation(button, { bounds: [-3600, -3000, 400, 1800], life, atlas }, lifecycle);
  } finally {
    if (document) globalThis.document = document;
    else delete globalThis.document;
  }
  return (kmh, { dt = 1 / 60, expanded = false, walking = false, ticks = 30, sight } = {}) => {
    full = expanded;
    const active = draw(
      { x: -240, z: -300, carX: -240, carZ: -300, heading: 0, walking, speed: kmh / 3.6, ticks },
      { sight },
      dt,
    );
    return { span, active, closed, location: draw.location };
  };
}

test("a selected tower is pinned to the building and routes to its street viewpoint", () => {
  const step = fixture();
  const sites = place.sights.filter((s) => s.skyline);
  expect(sites).toHaveLength(6);
  // the fixture fits a 4,800 by 4,000 metre district into a 206 by 127 inset.
  const scale = 107 / 4000;
  for (const sight of sites) {
    const { location } = step(0, { expanded: true, sight });
    const [x, z] = sight.facade;
    const goal = location(103 + (-600 - z) * scale, 63.5 + (x + 1600) * scale);
    expect(goal.site).toBe(sight);
    expect(goal.point).toEqual([sight.road.x, sight.road.z]);
  }
});

test("the minimap stays close at low speed and caps its highway range", () => {
  const initial = (kmh) => fixture()(kmh).span;
  expect(initial(0)).toBeCloseTo(180);
  expect(initial(8)).toBe(initial(0));
  expect(initial(-24)).toBe(initial(24));
  expect(initial(50)).toBeLessThan(initial(80));
  expect(initial(80)).toBeCloseTo(420);
  expect(initial(150)).toBeCloseTo(660);
  expect(initial(240)).toBe(initial(150));
});

test("the map eases at the same rate across refresh rates and settles after a stop", () => {
  for (const hz of [30, 60, 120]) {
    const step = fixture();
    step(0);
    let view;
    for (let i = 0; i < hz / 2; i++) view = step(160, { dt: 1 / hz });
    expect(view.span).toBeCloseTo(660 - 480 * Math.exp(-3.6 * 0.5));
    expect(view.active).toBe(true);
    const braking = step(0, { dt: 1 / hz });
    expect(braking.span).toBeLessThan(view.span);
    expect(braking.span).toBeGreaterThan(180);
    for (let i = 0; i < hz * 4; i++) view = step(0, { dt: 1 / hz });
    expect(view.span).toBeCloseTo(180);
    expect(view.active).toBe(false);
  }
});

test("the district map, walking and a fresh start don't inherit highway zoom", () => {
  const step = fixture();
  step(160);
  const full = step(160, { expanded: true });
  expect(full.span).toBeGreaterThan(4800);
  expect(step(0, { expanded: true })).toEqual(full);
  expect(full.closed).toBe(0);
  // what only the open map needs leaves with it, once.
  expect(step(0).span).toBeCloseTo(180);
  expect(step(20).closed).toBe(1);
  expect(step(10, { walking: true }).span).toBeCloseTo(118);
  expect(step(160).span).toBeCloseTo(660);
  expect(step(0, { ticks: 0 }).span).toBeCloseTo(180);
});

test("driving uses the observed map size until it changes or the full map opens", () => {
  const previous = globalThis.ResizeObserver;
  const events = new AbortController();
  let canvas, notify, disconnected = false, redraws = 0;
  globalThis.ResizeObserver = class {
    constructor(callback) { notify = callback; }
    observe(target) { canvas = target; }
    disconnect() { disconnected = true; }
  };
  try {
    const step = fixture({ signal: events.signal, schedule: () => redraws++ });
    step(15);
    let reads = 0;
    Object.defineProperty(canvas, "clientHeight", { get() { reads++; return 127; } });
    for (let i = 16; i < 80; i++) step(i);
    expect(reads).toBe(0);
    notify([{ contentRect: { width: 175, height: 114 } }]);
    step(81);
    expect(redraws).toBe(1);
    expect([canvas.width, canvas.height]).toEqual([175, 114]);
    expect(reads).toBe(0);
    step(81, { expanded: true });
    expect(reads).toBe(1);
    expect([canvas.width, canvas.height]).toEqual([206, 127]);
    events.abort();
    expect(disconnected).toBe(true);
  } finally {
    if (previous) globalThis.ResizeObserver = previous;
    else delete globalThis.ResizeObserver;
  }
});
