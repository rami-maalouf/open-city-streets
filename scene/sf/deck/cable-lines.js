// the streets with a cable below them, and the part of each street that has one: from and to
// in metres south, then from and to in metres west. california street goes on in the core.
const lines = {
  "California Street": [200, 395, 900, 2224],
  "Powell Street": [-180, 944, 957, 1138],
  "Jackson Street": [-180, -63, 1138, 1861],
  "Washington Street": [-82, 34, 1122, 1846],
  "Mason Street": [-908, -58, 1266, 1401],
  "Columbus Avenue": [-1059, -908, 1401, 1575],
  "Taylor Street": [-1267, -1059, 1575, 1609],
  "Hyde Street": [-1406, 34, 1846, 2076],
};
// from the middle of a street to the middle of a track.
const apart = 1.75;

const beside = (points, off) => points.map(([x, z], i) => {
  const [a, b] = points[Math.max(i - 1, 0)], [c, d] = points[Math.min(i + 1, points.length - 1)], length = Math.hypot(c - a, d - b);
  return [x - ((d - b) / length) * off, z + ((c - a) / length) * off];
});

// a street with one direction has one track in its middle, and the others have two.
export function cableTracks(roads) {
  const tracks = [];
  for (const [name, , , one, path] of roads) {
    if (!lines[name]) continue;
    const [north, south, east, west] = lines[name];
    let points = [];
    for (let k = 0; k <= path.length; k += 2) {
      const [x, z] = [path[k], path[k + 1]];
      if (x > north - 1 && x < south + 1 && z > east - 1 && z < west + 1) points.push([x, z]);
      else {
        if (points.length > 1) for (const off of one ? [0] : [-apart, apart]) tracks.push(["cable", beside(points, off)]);
        points = [];
      }
    }
  }
  return tracks;
}
