// what stands out of the walls: balconies, coolers, awnings, blades, cornices, tanks.
//
// this runs beside the page and knows nothing of three.js. it takes the tables of one
// cell of the city and the list of bays, and gives back where every part belongs. the
// drawing side only copies the walls near the player. see deck/facades.js.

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

// what a row of the table of the buildings says. scene/architecture.py packs it.
export function readBuilding(rows, row) {
  const [a, b, c, d] = rows.subarray(row * 4, row * 4 + 4);
  return {
    style: a & 127, seed: (a >>> 7) & 511, top: ((b >>> 16) & 8191) / 10,
    floors: (c >>> 16) & 255, low: (c >>> 24) & 1, foot: (c >>> 26) / 5, tall: 2 + ((d >>> 20) & 255) * 0.02,
  };
}

// a part is a box in a bay: the corner of the bay, the way along it, the number of the
// building, and which box it is in a cell of that height. five floats and two integers.
// eight bits between them are a die, for the colour of a shop.
export function facadeParts({ walls, buildings, rooftops }, list) {
  const spots = [], codes = [], rails = [], railCodes = [], near = [];
  const numbers = new Uint32Array(walls.buffer, walls.byteOffset, walls.length);
  let first = 0;
  const starts = list.modules.map(({ parts = [] }) => (first += parts.length) - parts.length);
  for (let i = 0; i < walls.length; i += 7) {
    const [x, z, u, v, bottom, top] = walls.subarray(i, i + 6), number = numbers[i + 6];
    const kind = number >>> 16, count = (kind >> 6) & 63;
    const building = readBuilding(buildings, number & 65535);
    const wall = { ...building, count, kind: kind & 3, street: (kind >> 2) & 15, seed: building.seed ^ (kind >> 6) };
    const before = [codes.length / 2, railCodes.length / 2];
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
        rails.push(...at);
        railCodes.push(number, module | cell);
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
    if (count) for (let bay = 0; bay < count; bay++) place(crown, bay, 1, building.top - high, high, 0, [-1, 0]);
    const after = [codes.length / 2, railCodes.length / 2];
    if (after[0] > before[0] || after[1] > before[1]) near.push(x + u / 2, z + v / 2, -v, u, ...before, ...after);
  }
  return {
    // where a wall stands, which way it faces, and its first and last parts and railings.
    near: new Float32Array(near),
    spots: new Float32Array(spots), codes: new Uint32Array(codes),
    rails: new Float32Array(rails), railCodes: new Uint32Array(railCodes),
    rooftops,
  };
}
