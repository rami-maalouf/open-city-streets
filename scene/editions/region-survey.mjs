// write the survey of a region for the game, see world/region-survey.js. a line brings half as much as the text
// of the roads would need, and nothing that nobody sees.
import { sortChunks, streams } from "./world/region-survey.js";

const whole = (n, unit) => {
  const value = Math.round(n * unit);
  if (Math.abs(value / unit - n) > 1e-9) throw Error(n + " has more digits than the survey");
  return value;
};

export function packSurvey({ roads, buildings, ...rest }, custom) {
  // a house with a model of its own shows elsewhere, but the simulation needs its walls.
  const modelled = custom ? buildings.filter(custom) : [];
  if (modelled.length) rest.modelled = modelled;
  const columns = Object.fromEntries(streams.map((name) => [name, []]));
  function put(stream, value) {
    while (value > 127) {
      columns[stream].push((value & 127) | 128);
      value = Math.floor(value / 128);
    }
    columns[stream].push(value);
  }
  const step = (stream, value) => put(stream, value < 0 ? -2 * value - 1 : 2 * value);
  const numbers = (list) => new Map([...new Set(list)].map((entry, n) => [entry, n]));
  const names = numbers(roads.map(([name]) => name));
  const kindOf = ([, width, layer, one, , highs]) => JSON.stringify([width, layer, one, ...(highs ? [1] : [])]);
  const kinds = numbers(roads.map(kindOf));
  let south = 0,
    west = 0,
    points = 0;
  for (const road of roads) {
    const [name, , , , line, highs, banks] = road;
    if (banks) throw Error(name + " stands on banks of earth, and only a strip can bring them");
    if (highs && highs.length !== line.length / 2) throw Error(name + " needs a height for each of its places");
    put("name", names.get(name));
    put("kind", kinds.get(kindOf(road)));
    put("count", line.length / 2);
    points += line.length / 2;
    let x = whole(line[0], 10),
      z = whole(line[1], 10);
    step("south", x - south);
    step("west", z - west);
    [south, west] = [x, z];
    for (let k = 2; k < line.length; k += 2) {
      const u = whole(line[k], 10),
        v = whole(line[k + 1], 10);
      step("souths", u - x);
      step("wests", v - z);
      [x, z] = [u, v];
    }
    highs?.forEach((high, n) => {
      if (Math.abs(high) > 32767) throw Error(name + " is too far from the ground: " + high / 100 + " m");
      step("highs", high - (highs[n - 1] ?? 0));
    });
  }
  // the houses of a chunk follow each other. the chunks keep their order, and so do the houses in them.
  const { houses } = sortChunks({ roads, buildings, ...rest }, custom);
  const last = [0, 0];
  for (let n = 0; n < houses.length; n++) {
    const part = n % 6,
      value = whole(houses[n], part < 5 ? 10 : 1e4);
    step("houses", part < 2 ? value - last[part] : value);
    if (part < 2) last[part] = value;
  }
  const head = new TextEncoder().encode(
    JSON.stringify({
      roads: roads.length,
      points,
      houses: houses.length / 6,
      names: [...names.keys()],
      kinds: [...kinds.keys()].map((kind) => JSON.parse(kind)),
      sizes: streams.map((name) => columns[name].length),
      rest: Object.entries(rest).map(([name, value]) => [name, JSON.stringify(value)]),
    }),
  );
  const size = new Uint8Array(new Uint32Array([head.length]).buffer);
  return Buffer.concat(["RGN1", size, head, ...streams.map((name) => Uint8Array.from(columns[name]))].map((part) => Buffer.from(part)));
}
