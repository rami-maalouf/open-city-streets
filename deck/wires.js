// the wires over the streets around the player: those of trams and trolley buses with the ropes that hold them, the
// cables on wooden poles, and what hangs from house to house. scene/overhead.py says where.
import { cellDistance } from "./cells.js";
import { mobile } from "./mobile.js";
import { strand, strands } from "./strands.js";
import * as T from "./three.js";

// the ropes of each kind, in the order that the life files count the kinds: metres across from the line on the map and
// above it, how thick a rope is, and how far it hangs down for each metre of its length.
const ropes = {
  tram: [[0, 0, 0.02, 0.001]],
  trolley: [[-0.3, 0, 0.02, 0.001], [0.3, 0, 0.02, 0.001]],
  rope: [[0, 0, 0.014, 0]],
  // the power at the top, the twisted cable for the houses, and the thick ones of the telephone.
  poles: [[-1.05, 10.62, 0.014, 0.012], [1.05, 10.62, 0.014, 0.014], [0, 11.2, 0.014, 0.013], [0, 8.9, 0.034, 0.016], [0, 7.2, 0.055, 0.019], [0, 6.8, 0.03, 0.023]],
  cable: [[0, 0, 0.018, 0.03]],
};
export const kinds = Object.keys(ropes);
const reach = mobile ? 130 : 230, most = mobile ? 420 : 1300;

// the ropes of a cell one after the other, and the two poles that hold each.
export function hung({ start, kind, x, y, z, prop, other, count }) {
  const rows = [], held = [];
  for (let i = 0; i < count; i++) {
    const first = start[i], last = start[i + 1] - 1;
    // where two pieces meet, across lies between the two.
    const across = (k) => {
      const a = Math.max(first, k - 1), b = Math.min(last, k + 1), dx = x[b] - x[a], dz = z[b] - z[a], long = Math.hypot(dx, dz) || 1;
      return [-dz / long, dx / long];
    };
    for (let k = first; k < last; k++) {
      const [px, pz] = across(k), [qx, qz] = across(k + 1), long = Math.hypot(x[k + 1] - x[k], z[k + 1] - z[k]);
      // no two hang the same.
      const loose = 0.7 + 0.6 * Math.abs(Math.sin(12.99 * x[k] + 78.23 * z[k] + 37.7 * y[k]));
      for (const [side, high, thick, slack] of ropes[kinds[kind[i]]]) {
        rows.push(x[k] + px * side, y[k] + high, z[k] + pz * side, x[k + 1] + qx * side, y[k + 1] + high, z[k + 1] + qz * side, thick, slack * loose * long);
        held.push(prop[i], other[i]);
      }
    }
  }
  return { rows: Float32Array.from(rows), held };
}

export function hangWires(parent, life, broken) {
  const rows = new Float32Array(most * strand), cells = new Map(), eye = { x: Infinity, z: 0 };
  const mesh = strands("wires", rows, { color: 0x15171a }, { steps: mobile ? 5 : 8, far: reach }), { from: { data } } = mesh.geometry.attributes;
  data.setUsage(T.DynamicDrawUsage);
  mesh.visible = mesh.frustumCulled = mesh.matrixAutoUpdate = false;
  parent.add(mesh);
  life.use({
    add(cell) {
      if (!cell.wires) return;
      cells.set(cell, hung(cell.wires));
      eye.x = Infinity;
    },
    remove(cell) {
      if (cells.delete(cell)) eye.x = Infinity;
    },
  });
  let fallen = 0;
  function gather(range) {
    let count = 0;
    for (const [{ x, z }, { rows: all, held }] of cells) {
      if (cellDistance(x, z, eye.x, eye.z) > range) continue;
      for (let i = 0; i < all.length; i += strand) {
        if (Math.hypot((all[i] + all[i + 3]) / 2 - eye.x, (all[i + 2] + all[i + 5]) / 2 - eye.z) > range + 20) continue;
        // a rope goes with its pole.
        if (fallen && (broken.has(held[i / 4]) || broken.has(held[i / 4 + 1]))) continue;
        if (count === most) return false;
        rows.set(all.subarray(i, i + strand), count++ * strand);
      }
    }
    mesh.geometry.instanceCount = count;
    mesh.visible = count > 0;
    data.clearUpdateRanges();
    data.addUpdateRange(0, count * strand);
    data.needsUpdate = true;
    return true;
  }
  return {
    follow({ x, z }) {
      if (Math.hypot(x - eye.x, z - eye.z) < 6 && fallen === broken.size) return;
      Object.assign(eye, { x, z });
      fallen = broken.size;
      // a place with more of them than there is room for shows the ones close by.
      for (let range = reach; range > 1 && !gather(range);) range *= 0.8;
    },
    // so that the shader is ready before the first wire comes near.
    sample: () => new T.Mesh(mesh.geometry, mesh.material),
  };
}
