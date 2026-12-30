import { expect, test } from "bun:test";
import { onDeck } from "../pack/stage.mjs";

// a road that runs towards the west, along a hill that rises one metre in eight towards the south.
const road = ["Hill Road", 8, 0, 0, [5000, 0, 5000, -200]];
const survey = { roads: [road], buildings: [], airports: [], core: [-100, -100, 100, 100] };
const slope = Math.atan(1 / 8);

test("the car stands on a hillside road with all four wheels, also while its driver walks", () =>
  onDeck("sf", ["roads.js"], async (load) => {
    const { roadIndex } = await load("roads.js");
    const index = roadIndex(survey, (x) => (x - 5000) / 8);
    const pose = (heading, more) => {
      const car = { x: 5001, z: -100, heading, ...more };
      index.position(car);
      return [car.roadPitch, car.roadRoll];
    };
    const near = ([pitch, roll], [a, b]) => {
      expect(pitch).toBeCloseTo(a, 4);
      expect(roll).toBeCloseTo(b, 4);
    };
    // the right side of the car is up on the way out and down on the way back.
    near(pose(0), [0, slope]);
    near(pose(Math.PI), [0, -slope]);
    // across the road the slope lies under the axles.
    near(pose(Math.PI / 2), [slope, 0]);
    near(pose(2, { walking: true, carX: 5001, carZ: -50, carHeading: 0 }), [0, slope]);
  }), 30_000);

test("the car stands on the drawn road, which is flat where the land is round", () =>
  onDeck("sf", ["roads.js"], async (load) => {
    const { roadIndex } = await load("roads.js");
    // the land falls from the middle of the road to its two edges, by a little or by a lot.
    const at = (x, round) => {
      const car = { x, z: -101, heading: 0 };
      roadIndex(survey, (x) => -round * (x - 5000) ** 2).position(car);
      return car;
    };
    for (const x of [4998, 5000, 5003]) {
      expect(at(x, 0.0028).roadY).toBeCloseTo(0.12 - 16 * 0.0028, 4);
      expect(at(x, 0.0028).roadRoll).toBeCloseTo(0, 4);
      // a road on rough ground has smaller parts, which follow it.
      expect(Math.abs(at(x, 0.02).roadY - 0.12 + 0.02 * (x - 5000) ** 2)).toBeLessThan(0.02);
    }
    // beside the road it stands on the land again.
    expect(at(5006, 0.02).roadY).toBeCloseTo(-0.72, 4);
  }), 30_000);

test("a car that goes over the edge of a bridge, or into the wall of a cutting, does not turn over", () =>
  onDeck("sf", ["roads.js"], async (load) => {
    const { roadIndex } = await load("roads.js");
    // the road is 10 m wide. a car leaves it when its middle is 0.7 m beyond the edge.
    for (const up of [6.5, -5]) {
      const index = roadIndex({ ...survey, roads: [["Road", 10, Math.sign(up), 1, road[4], [100 * up, 100 * up]]] }, () => 0);
      const at = (x, heading, more) => {
        const car = { x, z: -100, heading, ...more };
        index.position(car);
        expect(car.roadPitch).toBeCloseTo(0, 6);
        expect(car.roadRoll).toBeCloseTo(0, 6);
        return car;
      };
      // along the edge, at an angle, and with the nose first.
      for (const heading of [0, 0.7, Math.PI / 2]) {
        index.position(null);
        for (let x = 5000; x < 5010; x += 0.1) expect(at(x, heading).roadY).toBeCloseTo(x < 5005.65 ? up + 0.12 : 0, 6);
      }
      // the driver stops with two wheels beyond the edge, gets out, and walks away from the road.
      index.position(null);
      for (let x = 5000; x < 5005; x += 0.1) at(x, 0);
      for (let x = 5003; x < 5010; x += 0.1) expect(at(x, 0, { walking: true, carX: 5004.9, carZ: -100, carHeading: 0 }).carY).toBeCloseTo(up + 0.12, 6);
    }
  }), 30_000);
