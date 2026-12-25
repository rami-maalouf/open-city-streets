// find the year in which every corner of a cell was built, away from the page. deck/stream-worker.js
// asks this only during a drive through time.
//
// scene/past.mjs has drawn the buildings of the city into a map with one building per metre.
let atlas;
async function openAtlas() {
  const response = await fetch(new URL("./past/years.bin", import.meta.url));
  if (!response.ok) throw Error("the years of the buildings returned " + response.status);
  const plain = await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(plain, 0, 256)));
  return { ...head, table: new Uint16Array(plain, 256, head.rows * 3), map: new Uint16Array(plain, 256 + head.rows * 6) };
}

// these lie on the ground, and it stays.
const flat = /^(asphalt|path|grass|sand|beach|white|yellow|plates|gutter|drain|lake|pond|parking|hedge|seam|granite|slate|wood|street.*|nyroad.*|parasol.*|pennant|boatShadow|skates|nathan.*|amber|lift)$/;
// these belong to houses and to nothing on the street.
const housely = /^(facade|glass|entryglass|mintglass|bronze|masonry|retail|shopfront|mallwindow|campusWindows|brookfield|royalBank|scotiaPlaza|tdCentre|firstCanadian|commerceWest|union|royalyork|eaton.*|blackSteel|redGranite|stainless|gilt|stadium.*|cladding|limestone|buffstone|clinton.*|tmuBlue|learningCentre|tenor)$/;
const rings = [0, 3, 5, 8, 11, 15, 20, 26];
const count = (part) => part.counts.flat().reduce((sum, n) => sum + Math.max(0, n), 0);

// corners has the year and the depth to which its house sinks, for each vertex. rows has the same for
// each row of the ordinary buildings. nought is something without a year.
export async function yearsOf({ parts, corners, codes, normals, rows }, metres) {
  const { x0, z0, wide, high, table, map } = await (atlas ??= openAtlas().catch((error) => {
    atlas = null;
    throw error;
  }));
  const total = metres.length / 3, solid = new Uint8Array(total), sure = new Uint8Array(total), owned = new Uint8Array(total);
  const at = (x, z) => {
    const r = Math.floor(x - x0), c = Math.floor(z - z0);
    return r < 0 || c < 0 || r >= high || c >= wide ? 0 : map[r * wide + c];
  };
  const height = (house) => table[house * 3 + 1], ten = (n) => (n << 22 >> 22) / 511;
  // the house behind a wall, some metres in.
  function behind(v, inward) {
    const n = normals[v], house = at(metres[v * 3] - ten(n) * inward, metres[v * 3 + 2] - ten(n >> 20) * inward);
    return house && height(house) >= metres[v * 3 + 1] ? house : 0;
  }
  // some towers are models that stand a little outside their recorded outline. the nearest house that
  // is high enough owns them. a sign on a roof is higher than every house, so the highest one carries it.
  function beside(v, top, near = Infinity) {
    let best = 0;
    for (const far of rings) if (far <= near) for (let i = 0; i < 16; i++) {
      const turn = i / 8 * Math.PI, house = at(metres[v * 3] + Math.cos(turn) * far, metres[v * 3 + 2] + Math.sin(turn) * far);
      if (house && height(house) >= top) return house;
      if (house && (!best || height(house) > height(best))) best = house;
    }
    return best;
  }

  // corners that hang together are one thing.
  const root = new Uint32Array(total).map((_, i) => i);
  const find = (i) => {
    while (root[i] !== i) i = root[i] = root[root[i]];
    return i;
  };
  let start = 0;
  for (const part of parts) {
    const end = start + count(part);
    if (!flat.test(part.name)) for (let i = start; i < end; i += 3) {
      const a = corners[i], b = corners[i + 1], c = corners[i + 2];
      solid[a] = solid[b] = solid[c] = 1;
      if (housely.test(part.name)) sure[a] = sure[b] = sure[c] = 1;
      if (part.houses) owned[a] = owned[b] = owned[c] = 1;
      else {
        root[find(a)] = find(b);
        root[find(b)] = find(c);
      }
    }
    start = end;
  }
  // an ordinary building has a row, and that number comes after all vertices.
  const group = (v) => (owned[v] ? total + (codes[v * 2 + 1] & 65535) : find(v)), tall = new Map(), foot = new Map(), votes = new Map();
  for (let v = 0; v < total; v++) if (solid[v]) {
    const key = group(v), y = metres[v * 3 + 1];
    tall.set(key, Math.max(tall.get(key) ?? 0, y));
    foot.set(key, Math.min(foot.get(key) ?? y, y));
  }

  // all corners of one thing vote together, so none of them stays behind. a house counts only when it
  // is as high as the whole thing: the front of a tower never goes to the low house at its foot.
  function vote(key, house) {
    if (!votes.has(key)) votes.set(key, new Map());
    votes.get(key).set(house, (votes.get(key).get(house) ?? 0) + 1);
  }
  for (let v = 0; v < total; v++) if (solid[v]) for (const inward of [0.8, 2.2]) {
    const house = behind(v, inward), key = group(v);
    if (house && height(house) >= tall.get(key)) vote(key, house);
  }
  // a low hall beside a tower goes with it, when it is as wide as a room.
  const claimed = new Set(votes.keys()), sizes = new Map();
  for (let v = 0; v < total; v++) if (sure[v] && !claimed.has(group(v))) {
    const key = group(v), x = metres[v * 3], z = metres[v * 3 + 2], [a, b, c, d] = sizes.get(key) ?? [x, x, z, z];
    sizes.set(key, [Math.min(a, x), Math.max(b, x), Math.min(c, z), Math.max(d, z)]);
  }
  const roomy = (key) => {
    const [a, b, c, d] = sizes.get(key) ?? [0, 0, 0, 0];
    return Math.hypot(b - a, d - c) > 5;
  };
  for (let v = 0; v < total; v++) if (solid[v]) {
    const key = group(v), top = tall.get(key), large = top >= 12 || roomy(key);
    // a window or a sign is small, and it hangs on the wall next to it. everything else on the street stays.
    if (claimed.has(key) || !(large || sure[v] || foot.get(key) > 2.5)) continue;
    const house = beside(v, top, large ? Infinity : 5);
    if (house) vote(key, house);
  }

  const won = new Map([...votes].map(([key, poll]) => {
    const house = [...poll].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
    return [key, [table[house * 3], Math.max(height(house), Math.ceil(tall.get(key) ?? 0) + 1)]];
  }));
  const years = new Uint16Array(total * 2), list = new Float32Array(rows?.length ?? 0);
  for (let v = 0; v < total; v++) if (solid[v] && won.has(group(v))) years.set(won.get(group(v)), v * 2);
  for (let r = 0; r < list.length / 4; r++) if (won.has(total + r)) list.set(won.get(total + r), r * 4);
  return { corners: years, rows: list };
}
