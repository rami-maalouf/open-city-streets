// road references stay in their source arrays. only mesh the neighbourhood
// around the camera, even when the playable region spans an entire country.
import * as T from "./three.js";
import { farHouses } from "./far-houses.js";
import { place } from "./location.js";
import { depth, pavements, topAt } from "./pavements.js";
import { kinds, regionRoad, regionStreets } from "./street-finish.js";
import { byCell, cellSize, deckOf, numberOf, pointKey, roadRows } from "./street-map.js";

const tile = 560;
const cell = (n) => Math.floor(n / tile);
const key = (i, j) => i * 4096 + j;
const clamp = (v) => Math.max(0, Math.min(1, v));
const isFreeway = (name) =>
  /^(Trans-Canada Highway|Highway \d|Bow Valley Trail|Stoney Trail|Deerfoot Trail|Crowchild Trail)/.test(name);
export function roadIndex(data, height) {
  const {
    roads,
    core: [north, east, south, west],
  } = data;
  const gap = (x, z) => Math.max(north - x, east - z, x - south, z - west);
  const chunks = new Map(),
    slopes = new Map();
  function add(i, j) {
    const id = key(i, j);
    if (!chunks.has(id)) chunks.set(id, { id, i, j, refs: [], blocks: [] });
    return chunks.get(id);
  }
  for (let r = 0; r < roads.length; r++) {
    const [, , layer, , p] = roads[r];
    if (layer) {
      const lengths = new Float32Array(p.length / 2);
      for (let k = 2; k < p.length; k += 2)
        lengths[k / 2] = lengths[k / 2 - 1] + Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]);
      slopes.set(r, lengths);
    }
    for (let k = 0; k < p.length - 2; k += 2) {
      const x = p[k],
        z = p[k + 1],
        u = p[k + 2],
        v = p[k + 3];
      if (u === x && v === z) continue;
      const steps = 2 * Math.ceil(Math.max(Math.abs(u - x), Math.abs(v - z)) / (tile * 1.2));
      let prev;
      for (let a = 0; a <= steps; a++) {
        const t = a / steps,
          i = cell(x + t * (u - x)),
          j = cell(z + t * (v - z));
        if (prev !== key(i, j)) add(i, j).refs.push(r, k);
        prev = key(i, j);
      }
    }
  }
  const runways = data.airports.flatMap((s) => s.runways);
  function airside(x, z) {
    for (const [, , a, b, c, d] of runways) {
      const dx = c - a,
        dz = d - b;
      const t = Math.max(-0.25, Math.min(1.25, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)));
      if ((x - a - t * dx) ** 2 + (z - b - t * dz) ** 2 < 122 ** 2) return true;
    }
    return false;
  }
  for (const lots of [data.hills?.homes, data.eastBay?.lots, data.campus?.lots])
    for (const lot of lots ?? []) {
      const chunk = add(cell(lot[0]), cell(lot[1]));
      (chunk.homes ??= []).push(lot);
    }
  for (const b of data.buildings) {
    const [x, z] = b;
    if (gap(x, z) > 5 && !airside(x, z) && !place.customBuilding?.(b)) add(cell(x), cell(z)).blocks.push(b);
  }
  function rise(r, k, t, x, z) {
    const deck = index.highways?.rise?.(r, k, t, x, z);
    if (deck != null) return deck;
    const cum = slopes.get(r);
    if (!cum) return 0;
    const a = cum[k / 2],
      along = a + t * (cum[k / 2 + 1] - a);
    const layer = roads[r][2];
    return (
      Math.sign(layer) *
      Math.min(6.4 * Math.min(3, Math.abs(layer)), Math.min(along, cum.at(-1) - along) * 0.078)
    );
  }
  // the car asks three times in each frame, and thousands of pieces lie around it. so the search only keeps the
  // number of the best one, and everything about that road is worked out at the end.
  function nearest(x, z, heading) {
    const south = cell(x), west = cell(z), turned = heading != null, sin = Math.sin(heading), cos = Math.cos(heading);
    let best = Infinity, r = -1, k, t;
    for (let n = 0; n <= 12; n++) {
      for (let i = south - n; i <= south + n; i++)
        for (let j = west - n; j <= west + n; j++) {
          if (Math.max(Math.abs(i - south), Math.abs(j - west)) !== n) continue;
          const refs = chunks.get(key(i, j))?.refs;
          if (!refs) continue;
          for (let a = 0; a < refs.length; a += 2) {
            const road = roads[refs[a]], p = road[4], at = refs[a + 1];
            const dx = p[at + 2] - p[at], dz = p[at + 3] - p[at + 1], sq = dx * dx + dz * dz;
            if (!sq) continue;
            const along = clamp(((x - p[at]) * dx + (z - p[at + 1]) * dz) / sq);
            let score = (x - p[at] - along * dx) ** 2 + (z - p[at + 1] - along * dz) ** 2;
            if (score >= best) continue;
            // a road that points another way than the car is a worse guess, by up to its width.
            if (turned) score += (1 - Math.abs(sin * dx - cos * dz) / Math.sqrt(sq)) * road[1] * road[1];
            if (score >= best) continue;
            best = score;
            r = refs[a];
            k = at;
            t = along;
          }
        }
      if (best < (n * tile) ** 2) break;
    }
    if (r < 0)
      return {
        x: place.start[0],
        z: place.start[1],
        name: place.city,
        heading: place.heading,
        distance: Infinity,
        width: 0,
        rise: 0,
      };
    const [name, width, layer, , p] = roads[r], dx = p[k + 2] - p[k], dz = p[k + 3] - p[k + 1];
    const u = p[k] + t * dx, v = p[k + 1] + t * dz;
    return {
      x: u,
      z: v,
      name: name || "Local road",
      width,
      layer,
      heading: Math.atan2(dx, -dz),
      distance: Math.hypot(x - u, z - v),
      rise: rise(r, k, t, x, z),
      r,
      k,
      t,
    };
  }
  // how far the road or the pavement at a distance from a road stands above the ground.
  function lift({ r, k, distance, width, rise }) {
    const paved = index.neighborhoods?.paves?.(r, k), beside = distance - width / 2;
    if (beside < (paved ? 0 : 0.7)) return 0.12 + rise;
    return paved && beside < depth ? topAt(beside) : 0;
  }
  const surface = (x, z) => height(x, z) + lift(nearest(x, z));
  function position(pose) {
    if (!pose || gap(pose.x, pose.z) < 0 || pose.room) return;
    const { x, z, heading } = pose;
    const point = nearest(x, z, heading);
    const paved = point.distance < point.width * 0.5 + 0.7;
    pose.street = point.name;
    // the simulation remembers the selected level through stacked crossings.
    if (pose.carriageway && pose.roadY != null) return;
    if (index.highways?.position?.(pose, point)) return;
    pose.roadY = height(x, z) + lift(point);
    pose.tunnel = paved && point.rise < -1;
    // the level of the road under the wheels, as the street map counts them.
    pose.deck = paved ? deckOf(point.layer) : 0;
    const dx = Math.sin(heading) * 1.8,
      dz = -Math.cos(heading) * 1.8;
    pose.roadPitch = Math.atan2(surface(x + dx, z + dz) - surface(x - dx, z - dz), 3.6);
    if (pose.walking) pose.carY = surface(pose.carX, pose.carZ);
  }
  // the pieces of road and the footprints in a square, in metres south and east of its corner.
  function within(x0, z0, [south, east], roofs) {
    const strokes = [],
      boxes = [],
      seen = new Set();
    for (let i = cell(x0 - 30); i <= cell(x0 + south + 30); i++)
      for (let j = cell(z0 - east - 30); j <= cell(z0 + 30); j++) {
        const chunk = chunks.get(key(i, j));
        if (!chunk) continue;
        const { refs, blocks } = chunk;
        for (let a = 0; a < refs.length; a += 2) {
          const [, width, layer, , p] = roads[refs[a]],
            k = refs[a + 1],
            id = refs[a] * 65536 + k;
          if (layer < 0 || seen.has(id)) continue;
          seen.add(id);
          strokes.push(p[k] - x0, z0 - p[k + 1], p[k + 2] - x0, z0 - p[k + 3], width);
        }
        if (roofs) for (const [x, z, ...box] of blocks) boxes.push(x - x0, z0 - z, ...box);
      }
    return { strokes: new Float32Array(strokes), roofs: new Float32Array(boxes) };
  }
  // the parts of the roads that touch a cell of the street map. they reach a little
  // further, so that both sides of a cell know the junction at its edge.
  function streetRows(i, j) {
    const near = new Map(), reach = 60, [x, z] = [i * cellSize, j * cellSize];
    for (let a = cell(x - reach); a <= cell(x + cellSize + reach); a++)
      for (let b = cell(z - reach); b <= cell(z + cellSize + reach); b++) {
        const refs = chunks.get(key(a, b))?.refs ?? [];
        for (let n = 0; n < refs.length; n += 2) {
          const [r, k] = [refs[n], refs[n + 1]], part = near.get(r) ?? [k, k];
          near.set(r, [Math.min(part[0], k), Math.max(part[1], k)]);
        }
      }
    const parts = [...near].map(([r, [from, to]]) => {
      const [name, width, layer, one, p] = roads[r], points = [];
      let start = 0;
      for (let k = 2; k <= from; k += 2) start += Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]);
      for (let k = from; k <= to + 2; k += 2) points.push([p[k], p[k + 1]]);
      const highway = !!one && layer >= 0 && isFreeway(name);
      return { name: name || r, width, one: !!one, points, start, number: numberOf([p]), highway, deck: deckOf(layer), kind: index.neighborhoods?.groundOf?.(r) };
    });
    const rows = roadRows(parts, kinds(height)).filter(([a, b, c, d]) => gap((a + c) / 2, (b + d) / 2) >= -1);
    return byCell(rows).get(i + "," + j) ?? [];
  }
  const index = { chunks, gap, nearest, rise, position, streetRows, within };
  return index;
}

// the streets that leave a point on the ground, for the corners of their pavements. a street
// is in the lists of the chunks at both its ends.
function meetings({ chunks, neighborhoods }, roads) {
  const known = new Map();
  return (x, z) => {
    const id = key(cell(x), cell(z));
    if (!known.has(id)) {
      const points = new Map(), refs = chunks.get(id).refs;
      known.set(id, points);
      for (let n = 0; n < refs.length; n += 2) {
        const [r, k] = [refs[n], refs[n + 1]], [, width, layer, , p] = roads[r];
        if (layer) continue;
        for (const [at, to] of [[k, k + 2], [k + 2, k]]) {
          const name = pointKey(p[at], p[at + 1]), arm = { r, k, half: width / 2, angle: Math.atan2(p[to + 1] - p[at + 1], p[to] - p[at]), paved: neighborhoods.paves(r, k) };
          if (points.has(name)) points.get(name).push(arm);
          else points.set(name, [arm]);
        }
      }
    }
    return known.get(id).get(pointKey(x, z));
  };
}

export function createRoads(scene, data, height, index, maps) {
  const { chunks, gap, rise } = index;
  regionStreets(index.streetRows, index.neighborhoods?.tracks);
  const raise = farHouses(maps, height);
  // shops open beside a wide street.
  const trades = ({ refs }) => (x, z, deep) => {
    for (let a = 0; a < refs.length; a += 2) {
      const [, width, layer, , p] = data.roads[refs[a]], k = refs[a + 1];
      if (layer || width < 9 || width > 24) continue;
      const dx = p[k + 2] - p[k], dz = p[k + 3] - p[k + 1];
      const t = clamp(((x - p[k]) * dx + (z - p[k + 1]) * dz) / (dx * dx + dz * dz || 1));
      if (Math.hypot(x - p[k] - t * dx, z - p[k + 1] - t * dz) < (width + deep) / 2 + 16) return true;
    }
    return false;
  };
  const asphalt = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.91 });
  asphalt.onBeforeCompile = regionRoad;
  const paint = new T.MeshBasicMaterial({
    color: 0x47ede4,
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const buildings = new Map(),
    streets = new Map();
  let route;
  function ribbons(chunk, trail) {
    const refs = chunk?.refs;
    const points = [],
      shades = [];
    const tone = (hex) => new T.Color(hex).toArray();
    const gold = tone(0xf7c951),
      wall = tone(0x76787c),
      gravel = tone(0x756d5e),
      steel = tone(0x899093),
      underside = tone(0x474e52);
    // inset is where the corners of a pavement take the place of its kerbs.
    function segment(r, k, p, width, layer, one, inset) {
      const x = p[k],
        z = p[k + 1],
        dx = p[k + 2] - x,
        dz = p[k + 3] - z,
        length = Math.hypot(dx, dz);
      if (length < 0.02) return;
      const sx = -dz / length,
        sz = dx / length;
      const name = !trail && data.roads[r][0];
      const ramp = name === "Interchange";
      const freeway = name && one && layer >= 0 && isFreeway(name);
      const count = Math.ceil(length / (freeway ? 12 : 10));
      function edge(t, q, y) {
        const a = x + t * dx + q * sx,
          b = z + t * dz + q * sz;
        return [a, height(a, b) + (trail ? 0 : rise(r, k, clamp(t), a, b)) + y, b];
      }
      for (let m = 0; m < count; m++) {
        let t = m / count,
          u = (m + 1) / count;
        if (!trail && gap(x + (dx * (t + u)) / 2, z + (dz * (t + u)) / 2) < -1) continue;
        function strip(a, b, y, c, top = y, extend = 0, end = u, start = t) {
          const A = edge(start - extend, a, y),
            B = edge(start - extend, b, top),
            C = edge(end + extend, b, top),
            D = edge(end + extend, a, y);
          points.push(...A, ...B, ...C, ...A, ...C, ...D);
          if (!trail) for (let i = 0; i < 6; i++) shades.push(...c);
        }
        const w = width * 0.5;
        if (trail) {
          const over = gap(x + t * dx, z + t * dz) < 0 ? 0.26 : 0.32;
          strip(-w, w, over);
          continue;
        }
        const ext = m === 0 || m === count - 1 ? Math.min(0.12, 0.38 / length) : 0;
        const apron = inset && (t * length < inset[0] || (1 - u) * length < inset[1]) ? w + 0.68 : w;
        // the shader draws the road and its lines where a vertex has neither red nor green.
        const deck = deckOf(layer) / 2;
        strip(-apron, apron, 0.12, [0, 0, deck], 0.12, ext);
        // ramp splays share pavement with the mainline until the fork.
        // a second pair of shoulders here would paint over the through lane.
        if (inset || (ramp && !layer)) continue;
        if (freeway) {
          for (const side of [-1, 1]) {
            strip(side * w, side * (w + 0.64), 0.122, gravel, 0.034);
            if (layer) strip(side * w, side * w, 0.12, wall, -0.62);
          }
          // folded steel median barrier on longer uninterrupted stretches.
          if (length > 220 && (name === "Trans-Canada Highway" || name === "Highway 1A")) {
            const rail = -w - 0.32;
            strip(rail, rail + 0.1, 0.53, underside, 0.65);
            strip(rail + 0.1, rail, 0.65, steel, 0.73);
            strip(rail, rail + 0.1, 0.73, wall, 0.84);
            strip(rail + 0.1, rail - 0.1, 0.84, steel);
            for (let i = 0; i < 3; i++) {
              const post = t + ((u - t) * i) / 3;
              strip(rail, rail, 0, underside, 0.76, 0, post + 0.15 / length, post);
              const a = edge(post, rail - 0.13, 0),
                b = edge(post, rail, 0),
                c = edge(post, rail, 0.74),
                d = edge(post, rail - 0.13, 0.74);
              points.push(...a, ...b, ...c, ...a, ...c, ...d);
              for (let j = 0; j < 6; j++) shades.push(...wall);
            }
            if (m % 3 === 0) strip(rail + 0.11, rail + 0.11, 0.65, gold, 0.77, 0, t + 0.14 / length);
          }
          continue;
        }
        for (const side of [-1, 1]) {
          strip(side * w, side * (w + 0.68), 0.13, [0, 1, deck]);
          if (layer > 0) strip(side * w, side * w, 0.12, wall, -0.62);
          if (layer < 0) strip(side * (w + 0.6), side * (w + 0.6), 0.1, wall, 5.6);
        }
        if (layer < 0 && rise(r, k, t) < -4.8) strip(-w - 0.6, w + 0.6, 5.55, wall);
      }
    }
    if (trail) {
      const p = trail.flat();
      for (let k = 0; k < p.length - 2; k += 2) segment(0, k, p, 0.58, 0, 0);
    } else {
      const paves = index.neighborhoods?.paves, pave = paves && pavements(height, meetings(index, data.roads));
      const face = (a, b, c, d) => {
        for (const [x, y, z, up] of [a, b, c, a, c, d]) {
          points.push(x, y, z);
          shades.push(0, 1 + up, 0);
        }
      };
      for (let a = 0; a < refs.length; a += 2) {
        const r = refs[a],
          k = refs[a + 1],
          [, width, layer, one, p] = data.roads[r];
        if (cell((p[k] + p[k + 2]) * 0.5) !== chunk.i || cell((p[k + 1] + p[k + 3]) * 0.5) !== chunk.j)
          continue;
        if (index.highways?.replaces?.(r, k) || index.neighborhoods?.replaces(r, k)) continue;
        segment(r, k, p, width, layer, one, paves?.(r, k) && pave([r, k], p.slice(k, k + 4), width / 2, face));
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(points, 3));
    if (!trail) geo.setAttribute("color", new T.Float32BufferAttribute(shades, 3));
    geo.computeVertexNormals();
    const mesh = new T.Mesh(geo, trail ? paint : asphalt);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }
  function onRoute(points) {
    if (route) {
      route.removeFromParent();
      route.geometry.dispose();
      route = null;
    }
    if (points?.length > 1) route = ribbons(null, points);
  }
  // the squares around the view in which every road and every house stands.
  let done = {};
  function update(p, flight, weather) {
    const snow =
      weather === "snow" || (place.city === "Beirut" && height(p.x, p.z) > 1880 && weather === "overcast");
    asphalt.vertexColors = !snow;
    if (asphalt.userData.snow !== snow) {
      asphalt.userData.snow = snow;
      asphalt.color.setHex(snow ? 0xc5cdd3 : 0xffffff);
      asphalt.needsUpdate = true;
    }
    asphalt.roughness = weather === "rain" ? 0.43 : 0.91;
    const i = cell(p.x),
      j = cell(p.z);
    const high = flight && flight.y - height(p.x, p.z) > 850;
    const radius = high ? 10 : flight ? 6 : 3,
      roadRange = high ? -1 : flight ? 1 : 2;
    // nothing is left to build or to take away until the view comes to another square.
    if (done.i === i && done.j === j && done.radius === radius && done.roadRange === roadRange) return;
    for (const [cache, limit] of [
      [buildings, radius + 1],
      [streets, roadRange + 1],
    ])
      for (const [id, mesh] of cache) {
        const chunk = chunks.get(id);
        if (Math.max(Math.abs(chunk.i - i), Math.abs(chunk.j - j)) > limit) {
          mesh.removeFromParent();
          mesh.geometry.dispose();
          cache.delete(id);
        }
      }
    const deadline = performance.now() + 3;
    for (let n = 0; n <= radius; n++)
      for (let a = i - n; a <= i + n; a++)
        for (let b = j - n; b <= j + n; b++) {
          if (Math.max(Math.abs(a - i), Math.abs(b - j)) !== n) continue;
          const id = key(a, b),
            chunk = chunks.get(id);
          if (!chunk) continue;
          if (n <= roadRange && !streets.has(id) && chunk.refs.length) {
            streets.set(id, ribbons(chunk));
          }
          if (chunk.blocks.length && !buildings.has(id)) {
            const houses = raise(chunk.blocks, trades(chunk));
            scene.add(houses);
            buildings.set(id, houses);
          }
          if (n > 0 && performance.now() > deadline) return;
        }
    done = { i, j, radius, roadRange };
  }
  return { update, onRoute, asphalt };
}
