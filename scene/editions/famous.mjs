// what heights.mjs has to know of a city before it looks for heights: the famous bridges and motorways, whose profiles lie in
// files of their own, and the streets that a district draws itself, on the ground.
const readers = {
  // see dubai/region/motorways.py. each piece of road has the heights of its parts one after the other.
  "motorways.bin": (bytes, add) => {
    const rows = new Float32Array(bytes, 32, 10 * new Uint32Array(bytes, 0, 8)[1]);
    for (let i = 0; i < rows.length; i += 10) add(rows[i + 8], rows[i + 9], rows[i + 4], rows[i + 5]);
  },
  // see sf/region/bridges.py. these heights are above the sea.
  "bridges.bin": (bytes, add, ground) => {
    const rows = new Float32Array(bytes);
    for (let i = 0; i < rows.length; i += 12) {
      const [x, z, y, u, v, h, , , r, k] = rows.subarray(i, i + 12);
      add(r, k, y - ground.height(x, z), h - ground.height(u, v));
    }
  },
};

// source finds a file of the city, and ground is its land, see ground.mjs.
export async function famousRoads(source, ground, { hills, eastBay }) {
  const profiles = new Map(), pieceOf = (r, k) => r * 65536 + k;
  for (const [name, read] of Object.entries(readers)) {
    const found = Bun.file(source("deck/" + name));
    if (!(await found.exists())) continue;
    read(await found.arrayBuffer(), (r, k, from, to) => {
      const id = pieceOf(r, k);
      if (profiles.has(id)) profiles.get(id).push(to);
      else profiles.set(id, [from, to]);
    }, ground);
  }
  const ways = new Set(Array.from(profiles.keys(), (id) => Math.floor(id / 65536)));
  const streets = new Set([...(hills?.links ?? []), ...(eastBay?.links ?? [])].map(([r]) => r));
  return {
    owns: (r) => ways.has(r),
    rise(r, k, t) {
      const profile = profiles.get(pieceOf(r, k)) ?? [0, 0], s = t * (profile.length - 1), n = Math.min(profile.length - 2, Math.floor(s));
      return profile[n] + (s - n) * (profile[n + 1] - profile[n]);
    },
    flat: (r) => streets.has(r),
  };
}
