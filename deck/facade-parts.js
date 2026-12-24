// what stands out of the walls: balconies, coolers, awnings, blades, cornices.
//
// this knows nothing of three.js. it takes one wall, the row of its building and the list
// of bays, and gives back where every part belongs. see deck/facades.js.

// the same dice as in the shader, in whole numbers, so both choose the same bay.
export function dice(bay, storey, seed) {
  let h = (bay + 64 + ((storey + 8) << 8) + (seed << 16)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}
const share = (dice, turn) => ((dice >>> (8 * turn)) & 255) / 255;

export const kinds = { front: 0, side: 1, rear: 2, plain: 3 };

// the bays of one floor of a wall: calls see(module, first bay, how many bays, dice, hung).
export function bays(list, wall, storey, see) {
  const { style, count, kind, seed, floors } = wall;
  const { front, middle, side, base, cap, hang, loose } = list.styles[style];
  if (storey < 0 && kind === kinds.front) {
    const street = list.streets[wall.street];
    const door = count % 2 ? (count - 1) / 2 : count;
    for (const [from, many] of [[0, door], [door + 1, count - door - 1]]) {
      for (let i = 0; i < many;) {
        const pair = !street.single && i + 1 < many;
        const h = dice(from + i, storey, seed);
        see((pair ? street.wide : street.narrow)[Math.floor(share(h, 0) * 3.99)], from + i, pair ? 2 : 1, h, street.hang);
        i += pair ? 2 : 1;
      }
    }
    if (door < count) see(count > 1 ? street.door : street.narrow[Math.floor(share(dice(door, storey, seed), 0) * 3.99)], door, 1, dice(door, storey, seed), [-1, 0]);
    return;
  }
  for (let bay = 0; bay < count; bay++) {
    const h = dice(bay, storey, seed);
    // the bays above each other are the same in most houses.
    let module = share(loose ? h : dice(bay, 0, seed), 0) < front[2] ? front[1] : front[0];
    if (kind === kinds.side || storey < 0) module = side;
    else if (cap >= 0 && storey === floors - 1) module = cap;
    else if (base >= 0 && storey === 0) module = base;
    else if (middle >= 0 && count % 2 && bay === (count - 1) / 2 && kind === kinds.front) module = middle;
    see(module, bay, 1, h, hang);
  }
}

// the shops in a wall: where each one begins, its way along the street and the number of its
// name. power and cool say what its lamps do at night, as in wallLooks of deck/facades.js.
export function shopsOf([x, z, u, v, bottom], number, rows, list) {
  const packed = number >>> 16, count = (packed >> 6) & 63, street = (packed >> 2) & 15, shops = [];
  if ((packed & 3) !== kinds.front || !count || bottom > 1) return shops;
  const building = readBuilding(rows, number & 65535), seed = building.seed ^ (packed >> 6);
  const [first, many] = list.streets[street].names;
  bays(list, { ...building, count, kind: kinds.front, street, seed }, -1, (module, bay, wide, h) => {
    if (list.modules[module].room !== "shop") return;
    const lamp = dice(bay + 31, -1, seed);
    shops.push({
      x: x + (u * bay) / count, z: z + (v * bay) / count, u: (u * wide) / count, v: (v * wide) / count,
      name: first + ((h >>> 8) & 255) % many,
      power: share(lamp, 3) < 0.12 ? 0 : 0.5 + 0.6 * share(lamp, 1), cool: share(lamp, 2) >= 0.3 ? 1 : 0,
    });
  });
  return shops;
}

// what a row of the table of the buildings says. scene/architecture.py packs it.
export function readBuilding(rows, row) {
  const [a, b, c, d] = rows.subarray(row * 4, row * 4 + 4);
  return {
    style: a & 127, seed: (a >>> 7) & 511, top: ((b >>> 16) & 8191) / 10,
    floors: (c >>> 16) & 255, low: (c >>> 24) & 1, foot: (c >>> 26) / 5, tall: 2 + ((d >>> 20) & 255) * 0.02,
  };
}

// where the parts of each bay begin in the list of all parts.
export function partStarts({ modules }) {
  let first = 0;
  return modules.map(({ parts = [] }) => (first += parts.length) - parts.length);
}

// a part is a box in a bay: the corner of the bay, the way along it, the number of the
// building, and which box it is in a cell of that height. five floats and two integers.
// eight bits between them are a die, for the colour of a shop.
export function wallParts([x, z, u, v, bottom, top], number, rows, list, starts) {
  const spots = [], codes = [], rails = [], railCodes = [];
  const kind = number >>> 16, count = (kind >> 6) & 63, building = readBuilding(rows, number & 65535);
  const wall = { ...building, count, kind: kind & 3, street: (kind >> 2) & 15, seed: building.seed ^ (kind >> 6) };
  const place = (module, bay, wide, foot, high, h, hung) => {
    const { parts, rail, spot } = list.modules[module];
    if (foot < bottom - 0.3 || foot + high > top + 0.3) return;
    const at = [x + (u * bay) / count, foot, z + (v * bay) / count, (u * wide) / count, (v * wide) / count];
    const cell = (h & 0xff00) << 2 | Math.round(high * 100) << 18;
    parts?.forEach((_, k) => {
      spots.push(...at);
      codes.push(number, starts[module] + k | cell);
    });
    if (rail) {
      // the stairs of a fire escape turn on every floor, and none leads past the last one.
      const storey = Math.round((foot - building.foot) / building.tall);
      rails.push(...at);
      railCodes.push(number, module | (storey === building.floors - 1 ? 2 : storey & 1) << 10 | Math.round(high * 100) << 18);
    }
    if (spot && hung[0] >= 0 && share(h, 3) < hung[1]) {
      const { width, height } = list.modules[hung[0]], [left, low, wide_, high_] = spot;
      const part = wide_ || width / Math.hypot(at[3], at[4]);
      spots.push(at[0] + at[3] * left, foot + high * low, at[2] + at[4] * left, at[3] * part, at[4] * part);
      codes.push(number, starts[hung[0]] | (h & 0xff00) << 2 | Math.round((high_ * high || height) * 100) << 18);
    }
  };
  const { foot, tall, floors, style, low } = building;
  bays(list, wall, -1, (m, bay, wide, h, hung) => place(m, bay, wide, 0, foot, h, hung));
  for (let storey = 0; storey < floors; storey++)
    bays(list, wall, storey, (m, bay, wide, h, hung) => place(m, bay, wide, foot + storey * tall, tall, h, hung));
  const crown = list.styles[style][low ? "edge" : "top"], high = list.modules[crown].height;
  for (let bay = 0; bay < count; bay++) place(crown, bay, 1, building.top - high, high, 0, [-1, 0]);
  return {
    parts: [new Float32Array(spots), new Uint32Array(codes)],
    rails: [new Float32Array(rails), new Uint32Array(railCodes)],
  };
}
