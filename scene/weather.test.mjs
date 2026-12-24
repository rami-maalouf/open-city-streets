import { expect, test } from "bun:test";
import * as T from "../deck/three.js";
import { light } from "../deck/air.js";
import { createLife } from "../deck/life.js";
import { snowTracks, wheelPaths } from "../deck/snow-tracks.js";
import { createWeather } from "../deck/weather.js";
import { openLife, pieces } from "./pack/life.mjs";

const road = {
  points: [
    [0, -40],
    [0, 0],
    [40, 0],
  ],
  one: false,
  width: 14.4,
};

test("snow grooves follow the lane count, curve and tyre spacing", () => {
  const tracks = wheelPaths(road);
  expect(tracks).toHaveLength(8);
  for (let i = 0; i < tracks.length; i += 2) {
    const [left, right] = tracks.slice(i, i + 2);
    for (let j = 0; j < 3; j++) {
      expect(Math.hypot(left[j][0] - right[j][0], left[j][1] - right[j][1])).toBeCloseTo(1.58);
      const [x, z] = road.points[j];
      expect(Math.hypot(left[j][0] - x, left[j][1] - z)).toBeLessThan(road.width / 2);
    }
    expect(left[2][1]).toBeCloseTo(-left[0][0]);
  }
  expect(wheelPaths({ ...road, one: true, width: 3.6 })).toHaveLength(2);
  expect(wheelPaths({ ...road, one: true, width: 10.8 })).toHaveLength(6);
  expect(wheelPaths({ ...road, width: 9 })).toHaveLength(4);
});

const empty = { dress() {}, life: createLife() };
const streetLife = (...roads) => openLife({ district: { roads: roads.map((road) => ({ name: "street", ...road })) } });

// record the actual paths passed to the browser without a graphics context.
function withCanvas(run) {
  const previous = globalThis.document;
  const ctx = {
    line: [],
    setTransform() {},
    fillRect() {},
    beginPath() {
      this.line = [];
    },
    moveTo(x, z) {
      this.line.push(["move", x, z]);
    },
    lineTo(x, z) {
      this.line.push(["line", x, z]);
    },
    stroke() {},
  };
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  try {
    run(ctx);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

test("snow tiles retain lanes crossing a boundary and clear on distant roads", () => {
  withCanvas((ctx) => {
    const streets = [
      { ...road, points: [[-150, -20], [300, -20]] },
      // Its centreline sits beyond the tile. The tyres on the near side
      // extend back into the padded area used by the first cell.
      { ...road, points: [[146, 0], [146, 20]] },
    ];
    const tile = snowTracks(streetLife(...streets), 512);
    const camera = new T.PerspectiveCamera();
    let submitted;
    ctx.stroke = function () {
      if (this.strokeStyle === "#290000") submitted = this.line;
    };
    for (const x of [0, 64, -0.5, 1000, 0]) {
      camera.position.x = x;
      tile.reset();
      tile.update(camera, null, 1 / 60);
      const left = Math.floor(x / 64) * 64;
      const expected = streets.flatMap((road) => pieces(road.points).map(({ points }) => ({ ...road, points }))).flatMap(wheelPaths)
        .filter(([[a], [b]]) => Math.max(a, b) >= left - 80 && Math.min(a, b) < left + 144)
        .flatMap(([start, end]) => [["move", ...start], ["line", ...end]]);
      expect(submitted).toEqual(expected);
    }
    tile.map.dispose();
  });
});

test("fresh tracks stop at teleports, stay put at rest and disappear after thaw", () => {
  withCanvas((ctx) => {
    const tile = snowTracks(streetLife(road), 512);
    const camera = new T.PerspectiveCamera();
    const drive = (z) => tile.update(camera, { carX: 3, carZ: z, carHeading: 0 }, 0.1);
    drive(-2);
    drive(-3);
    const version = tile.map.version;
    for (let i = 0; i < 10; i++) drive(-3);
    expect(tile.map.version).toBe(version);
    expect(ctx.line.map((p) => p[0])).toEqual(["move", "line", "move", "line"]);
    expect(ctx.line[0][1]).toBeCloseTo(2.2);
    expect(ctx.line[2][1]).toBeCloseTo(3.8);
    drive(52);
    expect(ctx.line.map((p) => p[0])).toEqual(["move", "line", "move", "move", "line", "move"]);
    tile.reset();
    tile.update(camera, { spectating: true }, 0.1);
    expect(ctx.line).toEqual([]);
    tile.map.dispose();
  });
});

// the weather arrives slowly. after ten minutes all of it is there.
const later = 600;

test("rain wets the road within half a minute, and the road dries over some minutes", () => {
  withCanvas(() => {
    const scene = new T.Scene(), camera = new T.PerspectiveCamera();
    const weather = createWeather(scene, { domElement: { clientWidth: 390 } }, empty);
    const wait = (kind, seconds) => {
      let most = 0;
      for (let i = 0; i < seconds * 60; i++) {
        const before = [light.wetness.value, light.overcast.value];
        weather.update(camera, 1 / 60, kind, null, null);
        most = Math.max(most, Math.abs(light.wetness.value - before[0]), Math.abs(light.overcast.value - before[1]));
      }
      // nothing jumps while somebody looks.
      expect(most).toBeLessThan(0.02);
      return light.wetness.value;
    };
    // a visit that starts in the rain finds wet roads.
    weather.update(camera, 1 / 60, "rain", null, null);
    expect(light.wetness.value).toBe(1);
    expect(wait("clear", 60)).toBeGreaterThan(0.3);
    expect(light.overcast.value).toBe(0);
    expect(wait("clear", 540)).toBe(0);
    expect(wait("rain", 3)).toBeLessThan(0.5);
    expect(wait("rain", 27)).toBeGreaterThan(0.9);
    weather.dispose();
  });
});

test("night flights climb out of storms and descend back into them even without 3d clouds", () => {
  withCanvas(() => {
    const scene = new T.Scene(), camera = new T.PerspectiveCamera();
    const weather = createWeather(scene, { domElement: { clientWidth: 390 } }, empty);
    const precipitation = scene.getObjectByName("precipitation");
    const cover = (y, kind) => {
      camera.position.y = y;
      weather.update(camera, later, kind, { y }, null);
      return light.overcast.value;
    };
    try {
      for (const storm of ["overcast", "rain", "snow"]) {
        const below = cover(0, storm);
        expect(below).toBeGreaterThan(0.8);
        expect(precipitation.visible).toBe(storm !== "overcast");
        const inside = cover(285, storm);
        expect(inside).toBeLessThan(below);
        expect(inside).toBeGreaterThan(0);
        // above the storm the sky is as clear as without one.
        expect(cover(2500, storm)).toBe(0);
        expect(precipitation.visible).toBeFalse();
        expect(cover(0, storm)).toBe(below);
        expect(precipitation.visible).toBe(storm !== "overcast");
        expect(cover(0, "clear")).toBe(0);
      }
    } finally {
      weather.dispose();
    }
  });
});

test("changing weather leaves the lamps to the clock, composes with streetlamps and releases resources", () => {
  withCanvas(() => {
    const scene = new T.Scene();
    const sun = new T.DirectionalLight(0xffe8c7, Math.PI);
    const road = new T.MeshStandardMaterial({ name: "asphalt" });
    const lamp = (shader) => {
      shader.uniforms.lamp = { value: 1 };
    };
    road.onBeforeCompile = lamp;
    const street = new T.Mesh(new T.PlaneGeometry(3, 30), road);
    scene.add(sun);
    // the street arrives with its cell, long after the weather.
    let dress;
    const weather = createWeather(scene, { domElement: { clientWidth: 390 } }, { ...empty, dress: (add) => (dress = add) });
    dress(street);
    dress(street);
    const precipitation = scene.getObjectByName("precipitation");
    const shader = {
      uniforms: {},
      vertexShader: "#include <project_vertex>",
      fragmentShader: "#include <normal_fragment_maps>",
    };
    road.onBeforeCompile(shader);
    expect(shader.uniforms.lamp.value).toBe(1);
    const camera = new T.PerspectiveCamera();
    const change = (kind) => {
      const falls = weather.update(camera, later, kind, null, null);
      return { falls, shared: [light.wetness.value, light.snowfall.value] };
    };
    expect(change("snow")).toEqual({ falls: true, shared: [0, 1] });
    expect(shader.uniforms.snow.value).toBe(1);
    expect(precipitation.visible).toBe(true);
    const cover = light.overcast.value;
    for (let i = 0; i < 120; i++) change("snow");
    expect(light.overcast.value).toBe(cover);
    expect(change("rain")).toEqual({ falls: true, shared: [1, 0] });
    expect(shader.uniforms.snow.value).toBe(0);
    expect(shader.uniforms.rain.value).toBe(1);
    expect(change("overcast")).toEqual({ falls: false, shared: [0, 0] });
    expect(precipitation.visible).toBe(false);
    expect(change("clear")).toEqual({ falls: false, shared: [0, 0] });
    expect(light.overcast.value).toBe(0);
    // sky.js works the light out of the hour and the weather. nobody else turns a lamp.
    expect([sun.intensity, sun.color.getHex()]).toEqual([Math.PI, 0xffe8c7]);
    change("snow");
    weather.dispose();
    expect([light.overcast.value, light.wetness.value, light.snowfall.value]).toEqual([0, 0, 0]);
    expect(scene.getObjectByName("precipitation")).toBeUndefined();
    // the lamp of the road stays, the snow is gone.
    const after = { uniforms: {}, vertexShader: "", fragmentShader: "#include <normal_fragment_maps>" };
    road.onBeforeCompile(after);
    expect(after).toEqual({ uniforms: { lamp: { value: 1 } }, vertexShader: "", fragmentShader: "#include <normal_fragment_maps>" });
    road.dispose();
    street.geometry.dispose();
  });
});

test("a climb clears precipitation without drying the roads and descending restores the storm", async () => {
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera();
  let target = null, draws = 0, weather;
  const renderer = {
    isWebGLRenderer: true,
    domElement: { clientWidth: 390, width: 390, height: 844 },
    getRenderTarget: () => target,
    setRenderTarget: t => { target = t; },
    compile() {},
    render() { draws++; },
  };
  withCanvas(() => { weather = createWeather(scene, renderer, empty); });
  const rain = scene.getObjectByName("precipitation");
  const frame = (y, kind = "rain", dt = 1 / 60) => {
    camera.position.y = y;
    weather.update(camera, dt, kind, { x: 0, y, z: 0 }, null);
  };
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = () => {
    requests++;
    return Promise.resolve(new Response(Bun.file(new URL("../deck/materials/flight-clouds.bin.gz", import.meta.url))));
  };
  try {
    for (let i = 0; i < 60; i++) frame(400, "clear");
    expect(requests).toBe(0);
    frame(0, "rain", later);
    const storm = light.overcast.value;
    const count = rain.count;
    // a busy computer needs more than a moment to unpack the clouds.
    for (const start = performance.now(); performance.now() - start < 20000 && !scene.getObjectByName("flight-clouds"); ) {
      for (let j = 0; j < 10; j++) frame(0);
      await Bun.sleep(1);
    }
    const clouds = scene.getObjectByName("flight-clouds");
    expect(clouds).toBeDefined();
    expect(requests).toBe(1);
    expect(draws).toBe(0);
    for (let i = 0; i < 60; i++) frame(420);
    expect(clouds.visible).toBe(true);
    expect(target).toBeNull();
    expect(rain.visible).toBe(false);
    expect(rain.material.uniforms.rain.value).toBe(1);
    // above the storm the sky is clear, and the streets below stay wet.
    expect([light.overcast.value, light.wetness.value]).toEqual([0, 1]);
    frame(285);
    expect(rain.count).toBeGreaterThan(0);
    expect(rain.count).toBeLessThan(count);
    frame(50);
    expect(clouds.visible).toBe(false);
    expect(light.overcast.value).toBe(storm);
    expect(rain.count).toBe(count);
    let disposed = false;
    clouds.material.addEventListener("dispose", () => { disposed = true; });
    weather.update(camera, 1 / 60, "rain", null, null);
    expect(disposed).toBe(true);
    expect(scene.getObjectByName("flight-clouds")).toBeUndefined();
  } finally {
    globalThis.fetch = originalFetch;
    weather.dispose();
    expect([light.overcast.value, light.wetness.value]).toEqual([0, 0]);
  }
}, 30000);
