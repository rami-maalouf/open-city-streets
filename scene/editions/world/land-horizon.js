// what the land hides behind itself. around the eye, every direction knows how steeply the
// ground has risen at each distance. what stays below that line cannot be seen, so in a
// valley the card draws the slopes around it and nothing of the country behind them.
const ways = 180,
  steps = 64;
// the first look is this far away, and each one after it a little further than the last.
const first = 60,
  further = 1.11;
const turn = (2 * Math.PI) / ways;

// how far the round earth has sunk at a distance.
const sunk = (away) => Math.max(0, away - 12000) ** 2 / 1.5e7;
// a wide lens makes far mountains smaller than the eye of a driver sees them. so whatever stands
// higher than the foothills grows between these distances. the shader of the land does both.
export const foot = 300,
  lensFrom = 15000,
  lensTo = 60000;
const gap = (a, b) => Math.max(a, 0, -b);
const long = (x, z, y = 0) => Math.sqrt(x * x + z * z + y * y);

export function createHorizon(height, [north, east, south, west], lens = 0) {
  const lines = new Float32Array(ways * steps),
    eye = { x: Infinity, y: 0, z: 0 };
  let next = 0;

  function look(way) {
    const dx = Math.cos(way * turn),
      dz = Math.sin(way * turn);
    let steepest = -Infinity;
    for (let k = 0, away = first; k < steps; k++, away *= further) {
      const x = eye.x + dx * away,
        z = eye.z + dz * away;
      // the drawn relief can lie a little below the ground of the simulation.
      if (x > north && x < south && z > east && z < west)
        steepest = Math.max(steepest, (height(x, z) - Math.min(45, 4 + 0.02 * away) - sunk(away) - eye.y) / away);
      lines[way * steps + k] = steepest;
    }
  }

  // how much lower and how much higher than it is a box is drawn. its corner lies in the north-west.
  // hundreds of boxes ask in each frame, so the answer lies in one pair, until the next one asks.
  const moved = [0, 0];
  function shift(x, z, [wide, deep], high) {
    const beyond = long(Math.max(eye.x - x, x + wide - eye.x), Math.max(z - eye.z, eye.z + deep - z)),
      t = Math.min(1, Math.max(0, (beyond - lensFrom) / (lensTo - lensFrom)));
    moved[0] = sunk(beyond);
    moved[1] = lens * t * t * (3 - 2 * t) * Math.max(0, high - foot);
    return moved;
  }

  return {
    shift,
    // a car moves slowly against its horizon. so a few directions in each frame are enough, and all of them in a
    // dozen metres. one more always follows, for ground that has just arrived.
    follow({ x, y, z }) {
      const step = long(x - eye.x, y - eye.y, z - eye.z);
      eye.x = x;
      eye.y = y;
      eye.z = z;
      for (let n = step > 60 ? ways : Math.min(12, 1 + Math.floor((step / 12) * ways)); n > 0; n--) look((next = (next + 1) % ways));
    },
    // is this box behind the ground?
    hides(x, z, size, high) {
      const [wide, deep] = size,
        top = high + shift(x, z, size, high)[1];
      const a = x - eye.x,
        b = a + wide,
        d = z - eye.z,
        c = d - deep;
      const near = long(gap(a, b), gap(c, d));
      if (near < first) return false;
      const over = top - sunk(near) - eye.y,
        slope = over / (over > 0 ? near : long(Math.max(-a, b), Math.max(-c, d)));
      const middle = Math.atan2(c + d, a + b);
      let from = 0,
        to = 0;
      for (const u of [a, b])
        for (const v of [c, d]) {
          const off = Math.atan2(v, u) - middle,
            side = off - 2 * Math.PI * Math.round(off / (2 * Math.PI));
          from = Math.min(from, side);
          to = Math.max(to, side);
        }
      const k = Math.min(steps - 1, Math.floor(Math.log(near / first) / Math.log(further)));
      for (let way = Math.floor((middle + from) / turn); way <= Math.ceil((middle + to) / turn); way++)
        if (lines[((way + 2 * ways) % ways) * steps + k] <= slope) return false;
      return true;
    },
  };
}
