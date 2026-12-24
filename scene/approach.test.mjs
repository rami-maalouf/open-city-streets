import { expect, test } from "bun:test";
import toronto from "../deck/airports.json";
import { approachPrompt, finalApproach, runwayGeometry } from "../deck/approach.js";

const strips = runwayGeometry(toronto);
const [bishop, short, pearson] = strips;

function inbound(strip, { jet = false, reverse = false, cross = 0, turn = 0, along, ...changes } = {}) {
  const speed = jet ? 69 : 60;
  along ??= -20 * speed;
  const sign = reverse ? -1 : 1;
  const distance = reverse ? strip.length - along : along;
  return {
    x: strip.x + distance * strip.dx - sign * cross * strip.dz,
    z: strip.z + distance * strip.dz + sign * cross * strip.dx,
    y: (220 - along) * Math.tan(Math.PI / 60),
    heading: Math.atan2(sign * strip.dx, -sign * strip.dz) + turn,
    bank: 0,
    speed,
    verticalSpeed: -speed * Math.sin(Math.PI / 60),
    state: 2,
    jet,
    runway: 0,
    ...changes,
  };
}

test("practice finals keep the original assistance through flare and touchdown", () => {
  for (const [strip, jet] of [
    [bishop, false],
    [pearson, true],
  ]) {
    for (const point of [{}, { along: 0 }, { along: 170, y: 3, verticalSpeed: -2 }, { along: 300, y: 0.1 }]) {
      const approach = finalApproach(inbound(strip, { jet, ...point }), strips);
      expect(approach.cue).toBe("glide");
      expect(approachPrompt(approach, "keys")).toEqual([
        "Final approach · " + strip.start,
        "Hold Space through touchdown",
      ]);
      expect(approachPrompt(approach, "pad")[1]).toBe("Hold B / Circle through touchdown");
      expect(approachPrompt(approach, "touch")[1]).toBe("Hold Brake through touchdown");
    }
  }
});

test("the pilot can line up on either end of a different runway without changing aircraft", () => {
  for (const strip of strips.slice(2)) {
    for (const reverse of [false, true]) {
      const p = Object.freeze(inbound(strip, { reverse }));
      expect(finalApproach(p, strips)).toMatchObject({
        runway: reverse ? strip.end : strip.start,
        strip: { code: "YYZ" },
        cue: "glide",
      });
    }
  }
});

test("a small bank or residual heading change warns before the plane leaves the centreline", () => {
  for (const reverse of [false, true]) {
    const p = inbound(bishop, { reverse });
    expect(finalApproach({ ...p, bank: 0.26 }, strips).cue).toBe("left");
    expect(finalApproach({ ...p, heading: p.heading + 0.028 }, strips).cue).toBe("left");
    expect(finalApproach({ ...p, heading: p.heading - 0.028 }, strips).cue).toBe("right");
    const right = inbound(bishop, { reverse, cross: 41 });
    expect(finalApproach(right, strips).cue).toBe("left");
    expect(finalApproach({ ...right, heading: p.heading - 0.028 }, strips).cue).toBe("glide");
  }
});

test("the runway width, sink rate, stopping distance and speed gate the hold-to-land prompt", () => {
  const cue = (options) => finalApproach(inbound(bishop, options), strips)?.cue;
  expect(cue({ along: 60, y: 8, cross: 20 })).toBe("glide");
  expect(cue({ along: 60, y: 8, cross: 28 })).toBe("around");
  expect(cue({ along: 60, y: 8, verticalSpeed: -6 })).toBe("around");
  expect(cue({ along: 600, y: 25 })).toBe("around");
  expect(cue({ along: -60, y: 12, speed: 100 })).toBe("around");
  expect(cue({ y: 43 })).toBe("low");
  expect(cue({ y: 92 })).toBe("high");
  expect(cue({ speed: 83 })).toBe("fast");
});

test("correction hints match the active controls", () => {
  const left = finalApproach(inbound(bishop, { cross: 41 }), strips);
  expect(approachPrompt(left, "keys")[1]).toBe("Tap A to bank left");
  expect(approachPrompt(left, "pad")[1]).toBe("Nudge left");
  expect(approachPrompt(left, "touch")[1]).toBe("Nudge left");
  const low = finalApproach(inbound(bishop, { y: 43 }), strips);
  expect(approachPrompt(low, "pad")[1]).toContain("Release B / Circle");
  expect(approachPrompt(low, "touch")[1]).toContain("Release Brake");
});

test("a crosswind practice asks for the wind before it names it", () => {
  // six metres a second to the right of somebody who lands on 08, and to the left.
  for (const [push, side, key] of [
    [6, "left", "A"],
    [-6, "right", "D"],
  ]) {
    const wind = { x: -bishop.dz * push, z: bishop.dx * push };
    const far = finalApproach(inbound(bishop, { wind, along: -1100, cross: 5 * push }), strips);
    for (const controls of ["keys", "pad", "touch"]) {
      expect(approachPrompt(far, controls)).toEqual(["Which way is the wind? · 08", "Read the orange smoke"]);
    }
    // on the middle line and straight ahead, but the wind will not let it stay there.
    const near = finalApproach(inbound(bishop, { wind, along: -850 }), strips);
    expect(approachPrompt(near, "keys")).toEqual(["Wind from the " + side + " · 08", "Tap " + key + " to bank " + side]);
    // the nose into the wind holds the line.
    const crab = finalApproach(inbound(bishop, { wind, along: -850, turn: -Math.asin(push / 60) }), strips);
    expect(crab.cue).toBe("glide");
  }
  const calm = finalApproach(inbound(bishop, { wind: { x: 0, z: 0 }, along: -850 }), strips);
  expect(calm).toEqual(finalApproach(inbound(bishop, { along: -850 }), strips));
});

test("unsupported strips, departures, coastal sightseeing and flybys get no approach prompt", () => {
  expect(finalApproach(inbound(short), strips)).toBeUndefined();
  expect(finalApproach(inbound(bishop, { jet: true }), strips)).toBeUndefined();
  for (const change of [
    { state: 0 },
    { state: 3 },
    { state: 4 },
    { turnback: 1 },
    { verticalSpeed: 1 },
    { y: 505, along: -9500 },
    { along: -5000, y: 100 },
    { cross: 300 },
  ]) {
    expect(finalApproach(inbound(bishop, change), strips)).toBeUndefined();
  }
});

test("every regional practice approach picks the correct runway and direction", async () => {
  for (const city of ["beirut", "calgary", "dubai", "nyc", "sf"]) {
    const data = await Bun.file(import.meta.dir + "/" + city + "/region/world.json.gz").bytes();
    const { airports } = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(data)));
    const regional = runwayGeometry(
      airports.map(({ id, runways }) => ({
        code: id,
        runways: runways.map(([a, b, x, z, u, v, width]) => ({
          name: a + "/" + b,
          points: [
            [x, z],
            [u, v],
          ],
          width,
        })),
      })),
    );
    for (const strip of regional) {
      for (const jet of [false, true]) {
        if (strip.length < (jet ? 1700 : 1000)) continue;
        const approach = finalApproach(inbound(strip, { jet }), regional);
        expect(approach.strip).toBe(strip);
        expect(approach.cue).toBe("glide");
        expect(approach.runway).toBe(strip.start);
      }
    }
  }
});
