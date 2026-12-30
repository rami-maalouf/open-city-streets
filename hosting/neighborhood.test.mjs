import { expect, test } from "bun:test";
import { Neighborhood, city, district, distanceSquared } from "./neighborhood.js";

function at(id, x, z, carX = x, carZ = z) {
  const pose = Object.freeze({ x, z, carX, carZ, walking: x !== carX || z !== carZ });
  return Object.freeze({ id, pose });
}

const ids = players => players.map(p => p.id);

test("the rooms reach as far as the map", async () => {
  // a map that grows needs a new release of the rooms as well, or nobody meets in its new streets.
  const { bounds } = await Bun.file(new URL("../deck/district.json", import.meta.url)).json();
  expect(district).toEqual(bounds);
  const bytes = Bun.gunzipSync(await Bun.file(new URL("../deck/gta/region.bin", import.meta.url)).bytes());
  const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true);
  const { rest } = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + size)));
  expect(city).toEqual(JSON.parse(Object.fromEntries(rest).bounds));
});

test("a new viewer sees stationary peers across cell boundaries and at the circular entry edge", () => {
  const grid = new Neighborhood();
  const parked = at("parked", -271, -1);
  grid.put(parked);
  grid.put(at("edge", -30, 0));
  grid.put(at("corner", -70, 200));
  expect(grid.nearby("new")).toEqual([]);
  grid.put(at("new", -270, 0));
  expect(ids(grid.nearby("new"))).toEqual(["parked", "edge"]);
  expect(grid.get("parked")).toBe(parked);
  grid.put(at("parked", -299, -4));
  expect(grid.nearby("new")[0]).toBe(grid.get("parked"));
  expect(grid.nearby("new")[0].pose.x).toBe(-299);
});

test("only previously nearby drivers remain through the exit band", () => {
  const grid = new Neighborhood();
  grid.put(at("viewer", 0, 0));
  grid.put(at("driver", 240, 0));
  const seen = ids(grid.nearby("viewer"));
  expect(seen).toEqual(["driver"]);
  grid.put(at("driver", 270, 0));
  expect(grid.nearby("viewer")).toEqual([]);
  expect(ids(grid.nearby("viewer", seen))).toEqual(seen);
  grid.put(at("driver", 270.1, 0));
  expect(grid.nearby("viewer", seen)).toEqual([]);
});

test("existing drivers get a ten metre margin at capacity without reordering distance tiers", () => {
  const grid = new Neighborhood();
  for (const [id, x] of [["viewer", 0], ["old", 100], ["new", 91]]) grid.put(at(id, x, 0));
  const previous = new Set(["old"]);
  expect(ids(grid.nearby("viewer", previous, 1))).toEqual(["old"]);
  expect(ids(grid.nearby("viewer", previous, 2))).toEqual(["new", "old"]);
  grid.put(at("new", 89, 0));
  expect(ids(grid.nearby("viewer", previous, 1))).toEqual(["new"]);
  expect(grid.nearby("viewer", previous, 0)).toEqual([]);
});

test("a walker and their parked car count once and may be seen from different streets", () => {
  const grid = new Neighborhood();
  const watcher = at("viewer", 0, 0);
  const walker = at("walker", -1000, 0, 3, 4);
  grid.put(watcher);
  grid.put(walker);
  expect(distanceSquared(watcher, walker)).toBe(25);
  expect(grid.nearby("viewer")).toEqual([walker]);
  expect(grid.nearby("walker")).toEqual([]);
  grid.put(at("walker", -1, 0, 3, 4));
  expect(ids(grid.nearby("viewer"))).toEqual(["walker"]);
  grid.put(at("walker", -1000, 0));
  expect(grid.nearby("viewer")).toEqual([]);
  grid.put(walker);
  grid.remove("walker");
  expect(grid.nearby("viewer")).toEqual([]);
});

test("teleporting, pausing and resuming cannot leave stale peers in a previous neighborhood", () => {
  const grid = new Neighborhood();
  grid.put(at("a", 0, 0));
  grid.put(at("b", -3100, 100));
  grid.put(at("car", 10, 10));
  expect(ids(grid.nearby("a"))).toEqual(["car"]);
  grid.put(at("car", -3100, 101));
  expect(grid.nearby("a", ["car"])).toEqual([]);
  expect(ids(grid.nearby("b"))).toEqual(["car"]);
  grid.put({ id: "car", pose: null });
  expect(grid.get("car")).toBeUndefined();
  expect(grid.nearby("b", ["car"])).toEqual([]);
  grid.remove("car");
  grid.put(at("car", -3100, 101));
  expect(ids(grid.nearby("b"))).toEqual(["car"]);
});

test("500 drivers at a crowded spawn get deterministic, bounded sets regardless of arrival order", () => {
  const grid = new Neighborhood();
  const players = Array.from({ length: 500 }, (_, i) => at(String(i).padStart(3, "0"), 0, 0));
  for (const p of players.toReversed()) grid.put(p);
  expect(grid.nearby("499")).toEqual(players.slice(0, 16));
  expect(grid.nearby("000")).toEqual(players.slice(1, 17));
  const previous = players.slice(410, 426);
  expect(grid.nearby("000", ids(previous))).toEqual(previous);
  grid.remove("000");
  grid.put(players[0]);
  expect(grid.nearby("499")).toEqual(players.slice(0, 16));
});

test("the grid matches exhaustive selection as a mixed crowd crosses the district", () => {
  const grid = new Neighborhood();
  const crowd = Array.from({ length: 500 }, (_, i) => {
    const x = i * 953 % 2600 - 2500;
    const z = i * 383 % 1200 - 800;
    return i % 3 ? at(i, x, z) : at(i, x, z, x + 222, z + 400);
  });
  for (const player of crowd) grid.put(player);
  let previous = new Set();
  for (let x = -2480; x <= 100; x += 61) {
    const z = Math.round(200 * Math.sin(x / 100));
    grid.put(at("viewer", x, z));
    const expected = crowd.map(({ id, pose: p }) => {
      const d = Math.min(Math.hypot(x - p.x, z - p.z), Math.hypot(x - p.carX, z - p.carZ));
      return { id, d, score: d - (previous.has(id) ? 10 : 0) };
    }).filter(p => p.d <= (previous.has(p.id) ? 270 : 240))
      .sort((a, b) => a.score - b.score || a.id - b.id).slice(0, 12)
      .sort((a, b) => a.d - b.d || a.id - b.id);
    const actual = ids(grid.nearby("viewer", previous, 12));
    expect(actual).toEqual(ids(expected));
    previous = new Set(actual);
  }
});
