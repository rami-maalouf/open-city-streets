// road references stay in their source arrays. only mesh the neighbourhood
// around the camera, even when the playable region spans an entire country.
import * as T from "./three.js";
import { farHouses } from "./far-houses.js";
import { place } from "./location.js";
import { createGrowth, whole } from "./pace.js";
import { depth, pavements, topAt } from "./pavements.js";
import { kinds, regionRoad, regionStreets } from "./street-finish.js";
import { byCell, cellSize, deckOf, numberOf, pointKey, roadRows } from "./street-map.js";
import { cell, chunkMap, joinSurvey, key, lotsOf, partsOf, sortChunks, tile } from "./region-survey.js";
import { inTown } from "./lamp-layout.js";
import { openRoad, shoulders } from "./open-road.js";
import { isFreeway } from "./street-name.js";

const clamp = (v) => Math.max(0, Math.min(1, v));
// so far goes a bank of earth out for each metre that it comes down, beside a road that climbs to a bridge.
const slope = 2.2;
const fast = ([name, , layer, one]) => !!name && !!one && layer >= 0 && isFreeway(name);
// the number of the part that a place lies in, or of the nearest one.
const partAt = (place, count) => Math.max(0, Math.min(count - 1, Math.floor(place)));

// sorted is what a worker found in each chunk, see region-worker.js.
export function roadIndex(data, height, sorted = sortChunks(data, place.customBuilding)) {
  const {
    roads,
    core: [north, east, south, west],
  } = data;
  const gap = (x, z) => Math.max(north - x, east - z, x - south, z - west);
  const chunks = chunkMap(sorted),
    slopes = new Map();
  for (const lots of lotsOf(data))
    for (const lot of lots) {
      const chunk = chunks.get(key(cell(lot[0]), cell(lot[1])));
      (chunk.homes ??= []).push(lot);
    }
  // the way along a road to each of its points.
  function lengthsOf(r) {
    if (!slopes.has(r)) {
      const p = roads.at(r)[4],
        lengths = new Float32Array(p.length / 2);
      for (let k = 2; k < p.length; k += 2)
        lengths[k / 2] = lengths[k / 2 - 1] + Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]);
      slopes.set(r, lengths);
    }
    return slopes.get(r);
  }
  // a strip of the country beyond the city, see strips.js.
  const join = (strip) => {
    const fresh = joinSurvey(chunks, data, strip, place.customBuilding);
    for (const lot of strip.buildings) if (place.customBuilding?.(lot)) (chunks.get(key(cell(lot[0]), cell(lot[1]))).homes ??= []).push(lot);
    return fresh;
  };
  function rise(r, k, t, x, z) {
    const deck = index.highways?.rise?.(r, k, t, x, z);
    if (deck != null) return deck;
    const [, , layer, , , up] = roads.at(r);
    // the map brings the heights of a road that climbs to a bridge.
    if (up) return (up[k / 2] + t * (up[k / 2 + 1] - up[k / 2])) / 100;
    if (!layer) return 0;
    const cum = lengthsOf(r),
      a = cum[k / 2],
      along = a + t * (cum[k / 2 + 1] - a);
    return (
      Math.sign(layer) *
      Math.min(6.4 * Math.min(3, Math.abs(layer)), Math.min(along, cum.at(-1) - along) * 0.078)
    );
  }
  // the car asks three times in each frame, and thousands of pieces lie around it. so the search only keeps the
  // number of the best one, and everything about that road is worked out at the end.
  function nearest(x, z, heading, roadY) {
    const south = cell(x), west = cell(z), turned = heading != null, sin = Math.sin(heading), cos = Math.cos(heading);
    const grade = roadY == null ? null : roadY - height(x, z) - 0.12;
    let best = Infinity, r = -1, k, t;
    for (let n = 0; n <= 12; n++) {
      for (let i = south - n; i <= south + n; i++)
        for (let j = west - n; j <= west + n; j++) {
          if (Math.max(Math.abs(i - south), Math.abs(j - west)) !== n) continue;
          const refs = chunks.get(key(i, j))?.refs;
          if (!refs) continue;
          for (let a = 0; a < refs.length; a += 2) {
            const road = roads.at(refs[a]), p = road[4], at = refs[a + 1];
            const dx = p[at + 2] - p[at], dz = p[at + 3] - p[at + 1], sq = dx * dx + dz * dz;
            if (!sq) continue;
            const along = clamp(((x - p[at]) * dx + (z - p[at + 1]) * dz) / sq);
            let score = (x - p[at] - along * dx) ** 2 + (z - p[at + 1] - along * dz) ** 2;
            if (score >= best) continue;
            // a road that points another way than the car is a worse guess, by up to its width.
            if (turned) score += (1 - Math.abs(sin * dx - cos * dz) / Math.sqrt(sq)) * road[1] * road[1];
            // a race knows which deck it follows even where the two roads overlap.
            if (grade != null) score += 4 * (rise(refs[a], at, along, x, z) - grade) ** 2;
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
    const [name, width, layer, , p] = roads.at(r), dx = p[k + 2] - p[k], dz = p[k + 3] - p[k + 1];
    const u = p[k] + t * dx, v = p[k + 1] + t * dz;
    const shoulder = openRoad(roads.at(r), v) ? shoulders[+((z - v) * dx > (x - u) * dz)] : 0;
    return {
      x: u,
      z: v,
      name: name || "Local road",
      width,
      shoulder,
      layer,
      heading: Math.atan2(dx, -dz),
      length: Math.hypot(dx, dz),
      distance: Math.hypot(x - u, z - v),
      rise: rise(r, k, t, x, z),
      r,
      k,
      t,
    };
  }
  // a road is drawn in flat pieces from edge to edge, and a freeway has longer ones. on rough ground they have smaller
  // parts: so many along a stretch of road, and so many across it.
  function grain(r, k) {
    const [, width, layer, , p] = roads.at(r), line = p.slice(k, k + 4), quick = fast(roads.at(r));
    const pieces = Math.ceil(Math.hypot(line[2] - line[0], line[3] - line[1]) / (quick ? 12 : 10));
    const fine = layer || quick ? 1 : partsOf(height, line, width / 2 + 0.5, pieces);
    return [pieces * fine, fine];
  }
  // how high the drawn stretch of a road lies at a place. the land below is round, so it can be a hand above or below it.
  function stretch(r, k) {
    const road = roads.at(r), [, width, , , p] = road, dx = p[k + 2] - p[k], dz = p[k + 3] - p[k + 1], length = Math.hypot(dx, dz);
    const ex = dx / length, ez = dz / length, [count, fine] = grain(r, k);
    const [left, right] = fast(road) && openRoad(road, p[k + 1]) ? shoulders : [0, 0], from = -width / 2 - left, wide = (width + left + right) / fine;
    const corner = (n, m) => {
      const t = n / count, q = from + m * wide, a = p[k] + t * dx - q * ez, b = p[k + 1] + t * dz + q * ex;
      return height(a, b) + rise(r, k, t, a, b) + 0.12;
    };
    return (x, z) => {
      const along = (((x - p[k]) * ex + (z - p[k + 1]) * ez) / length) * count, n = partAt(along, count), u = along - n;
      const beside = ((z - p[k + 1]) * ex - (x - p[k]) * ez - from) / wide, m = partAt(beside, fine), v = beside - m;
      // each part has two triangles, and the line between them runs from its first left corner to its last right one.
      const first = corner(n, m), last = corner(n + 1, m + 1), other = v > u ? corner(n, m + 1) : corner(n + 1, m);
      return v > u ? first + v * (other - first) + u * (last - other) : first + u * (other - first) + v * (last - other);
    };
  }
  // the stretches below the cars, so that nobody measures them again for each picture.
  const known = new Map();
  function paving({ r, k }, x, z) {
    const id = r * 65536 + k;
    if (!known.has(id)) {
      if (known.size > 300) known.clear();
      known.set(id, stretch(r, k));
    }
    return known.get(id)(x, z);
  }
  // how high the road, its pavement or the ground beside them stands at a place.
  function level({ r, k, distance, width, shoulder = 0, rise }, x, z) {
    const paved = index.neighborhoods?.paves?.(r, k), beside = distance - width / 2 - shoulder;
    if (beside < (paved ? 0 : 0.7)) return paving({ r, k }, x, z);
    const bank = r >= 0 && roads.at(r)[5] && !roads.at(r)[2];
    return height(x, z) + (bank ? Math.max(0, rise - (beside - 0.7) / slope) : paved && beside < depth ? topAt(beside) : 0);
  }
  const surface = (x, z, roadY) => level(nearest(x, z, undefined, roadY), x, z);
  function position(pose, roadY) {
    if (!pose || gap(pose.x, pose.z) < 0 || pose.room) return;
    const { x, z, heading, carX = x, carZ = z, carHeading = heading } = pose;
    // spinning across the lane does not put the car on a crossing road.
    const point = nearest(x, z, roadY == null ? heading : undefined, roadY);
    const paved = point.distance < point.width * 0.5 + (point.shoulder || 0) + 0.7;
    pose.street = point.name;
    // the simulation remembers the selected level through stacked crossings.
    if (pose.carriageway && pose.roadY != null) return;
    if (index.highways?.position?.(pose, point)) return;
    pose.roadY = level(point, x, z);
    pose.tunnel = paved && point.rise < -1;
    // the level of the road under the wheels, as the street map counts them.
    pose.deck = paved ? deckOf(point.layer) : 0;
    // the car takes the slope under its axles, and the one from its left wheels to its right wheels: a road on a hillside
    // leans with the land. well inside one stretch of road all of them stand on it, so nothing has to be looked for.
    const inside = Math.min(point.t, 1 - point.t) * point.length > 2 && point.distance < point.width / 2 - 1;
    const under = inside && !pose.walking ? (x, z) => paving(point, x, z) : (x, z) => surface(x, z, roadY);
    const lean = (dx, dz) => Math.atan2(under(carX + dx, carZ + dz) - under(carX - dx, carZ - dz), 2 * Math.hypot(dx, dz));
    const s = Math.sin(carHeading), c = Math.cos(carHeading);
    pose.roadPitch = lean(1.8 * s, -1.8 * c);
    pose.roadRoll = lean(0.8 * c, 0.8 * s);
    if (pose.walking) pose.carY = surface(carX, carZ);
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
        const { refs, blocks, homes = [] } = chunk;
        for (let a = 0; a < refs.length; a += 2) {
          const [, width, layer, , p] = roads.at(refs[a]),
            k = refs[a + 1],
            id = refs[a] * 65536 + k;
          if (layer < 0 || seen.has(id)) continue;
          seen.add(id);
          let [x, z, u, v] = p.slice(k, k + 4), wide = width, open = 0;
          if (openRoad(roads.at(refs[a]), z)) {
            // its shoulders are not equally wide. nobody lets a tree stand near it, and somebody mows beside it.
            const [left, right] = shoulders, off = (right - left) / 2 / (Math.hypot(u - x, v - z) || 1), dx = (u - x) * off, dz = (v - z) * off;
            [x, z, u, v, wide, open] = [x - dz, z + dx, u - dz, v + dx, width + left + right, 1];
          }
          // nothing grows out of the stone beside a street in a town that says how far it goes.
          const stone = index.neighborhoods?.paves?.(refs[a], k);
          if (stone > 1) wide += 2 * stone;
          strokes.push(x - x0, z0 - z, u - x0, z0 - v, wide, open);
        }
        if (!roofs) continue;
        // a house with a model of its own covers its ground like any other.
        const own = homes.filter((lot) => place.customBuilding?.(lot));
        for (const [x, z, w, d, h, angle] of [...blocks, ...own]) boxes.push(x - x0, z0 - z, w, d, h, angle);
      }
    // a district with streets of its own keeps its houses itself.
    if (roofs) index.neighborhoods?.houses?.(x0, z0 - east, x0 + south, z0, (x, z, ...box) => boxes.push(x - x0, z0 - z, ...box));
    const own = { strokes: new Float32Array(strokes), roofs: new Float32Array(boxes) };
    // a river between walls: pieces of its course, in the same six numbers.
    const banks = index.neighborhoods?.banks?.(x0, z0 - east, x0 + south, z0);
    if (banks?.length) own.banks = new Float32Array(banks);
    return own;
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
      const [name, width, layer, one, p] = roads.at(r), points = [];
      let start = 0;
      for (let k = 2; k <= from; k += 2) start += Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]);
      for (let k = from; k <= to + 2; k += 2) points.push([p[k], p[k + 1]]);
      const highway = !!one && layer >= 0 && isFreeway(name);
      return { name: name || r, width, one: !!one, points, start, number: numberOf([p]), highway, deck: deckOf(layer), kind: index.neighborhoods?.groundOf?.(r) };
    });
    const rows = roadRows(parts, kinds(height)).filter(([a, b, c, d]) => gap((a + c) / 2, (b + d) / 2) >= -1);
    return byCell(rows).get(i + "," + j) ?? [];
  }
  const shoulder = (r, z, right) => (openRoad(roads.at(r), z) ? shoulders[+right] : 0);
  const index = { chunks, gap, nearest, rise, grain, paving, shoulder, position, streetRows, within, join };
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
        const [r, k] = [refs[n], refs[n + 1]], [, width, layer, , p] = roads.at(r);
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
  // does the bridge go on here, on the next way of the map?
  function goesOn(refs, mine, x, z) {
    for (let a = 0; a < refs.length; a += 2) {
      const [, , layer, , p] = data.roads.at(refs[a]);
      if (refs[a] === mine || layer <= 0) continue;
      if (Math.min(Math.hypot(p[0] - x, p[1] - z), Math.hypot(p.at(-2) - x, p.at(-1) - z)) < 0.5) return true;
    }
    return false;
  }
  // does another road that has left the ground lie here?
  function raised(refs, mine, x, z) {
    for (let a = 0; a < refs.length; a += 2) {
      const [, width, , , p, up] = data.roads.at(refs[a]), k = refs[a + 1];
      if (refs[a] === mine || !up) continue;
      const dx = p[k + 2] - p[k], dz = p[k + 3] - p[k + 1], t = clamp(((x - p[k]) * dx + (z - p[k + 1]) * dz) / (dx * dx + dz * dz || 1));
      if (rise(refs[a], k, t) > 1.5 && Math.hypot(x - p[k] - t * dx, z - p[k + 1] - t * dz) < width / 2 + 0.5) return true;
    }
    return false;
  }
  // a support on a stacked interchange must clear the roads on every
  // level below it, including a lane across the edge of this chunk.
  function blocked(mine, x, z, high) {
    for (let i = cell(x - 24); i <= cell(x + 24); i++)
      for (let j = cell(z - 24); j <= cell(z + 24); j++) {
        const refs = chunks.get(key(i, j))?.refs;
        if (!refs) continue;
        for (let a = 0; a < refs.length; a += 2) {
          const r = refs[a], k = refs[a + 1];
          if (r === mine) continue;
          const road = data.roads.at(r), [, width, layer, , p] = road;
          if (layer < 0) continue;
          const dx = p[k + 2] - p[k], dz = p[k + 3] - p[k + 1];
          const t = clamp(((x - p[k]) * dx + (z - p[k + 1]) * dz) / (dx * dx + dz * dz || 1));
          if (Math.hypot(x - p[k] - t * dx, z - p[k + 1] - t * dz) >= width / 2 + (openRoad(road, z) ? shoulders[1] : 0) + 3) continue;
          if (rise(r, k, t, x, z) < high - 1.5) return true;
        }
      }
    return false;
  }
  regionStreets(index.streetRows, index.neighborhoods?.tracks);
  const raise = farHouses(maps, height);
  // shops open beside a wide street.
  const trades = ({ refs }) => (x, z, deep) => {
    for (let a = 0; a < refs.length; a += 2) {
      const [, width, layer, , p] = data.roads.at(refs[a]), k = refs[a + 1];
      if (layer || width < 9 || width > 24) continue;
      const dx = p[k + 2] - p[k], dz = p[k + 3] - p[k + 1];
      const t = clamp(((x - p[k]) * dx + (z - p[k + 1]) * dz) / (dx * dx + dz * dz || 1));
      if (Math.hypot(x - p[k] - t * dx, z - p[k + 1] - t * dz) < (width + deep) / 2 + 16) return true;
    }
    return false;
  };
  // the light and the weather know it by its name.
  const asphalt = new T.MeshStandardMaterial({ name: "asphalt", vertexColors: true, side: T.DoubleSide });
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
  function surface(points, shades) {
    const geometry = new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(points, 3));
    if (shades) geometry.setAttribute("color", new T.Float32BufferAttribute(shades, 3));
    geometry.computeVertexNormals();
    const mesh = new T.Mesh(geometry, shades ? asphalt : paint);
    mesh.receiveShadow = true;
    // the district may hold all roads of a chunk.
    mesh.visible = points.length > 0;
    scene.add(mesh);
    return mesh;
  }
  // it stands for both from the start on, so the card has their shaders before the first road comes.
  surface([], []);
  surface([]);
  // the roads of a chunk grow piece by piece, so that they never hold up a frame.
  function* ribbons(chunk, trail, rises) {
    const refs = chunk?.refs;
    const points = [],
      shades = [];
    const tone = (hex) => new T.Color(hex).toArray();
    const gold = tone(0xf7c951),
      wall = tone(0x76787c),
      gravel = tone(0x756d5e),
      steel = tone(0x899093),
      underside = tone(0x474e52),
      pale = tone(0xa9a598),
      earth = tone(0x7b7150),
      grass = tone(0x8b8453);
    // inset is where the corners of a pavement take the place of its kerbs.
    function* segment(r, k, p, width, layer, one, inset) {
      const x = p[k],
        z = p[k + 1],
        dx = p[k + 2] - x,
        dz = p[k + 3] - z,
        length = Math.hypot(dx, dz);
      if (length < 0.02) return;
      const sx = -dz / length,
        sz = dx / length;
      const name = !trail && data.roads.at(r)[0];
      const ramp = name === "Interchange";
      const freeway = !trail && fast(data.roads.at(r)), [count, fine] = trail ? [Math.ceil(length / 10), 1] : index.grain(r, k);
      const open = freeway && openRoad(data.roads.at(r), z), up = !trail && data.roads.at(r)[5];
      // a road in the fields has no pavement, only gravel.
      const rural = !freeway && !trail && !!place.openLand?.(z) && !inTown(index, x, z);
      const quad = (a, b, c, d, tone) => {
        points.push(...a, ...b, ...c, ...a, ...c, ...d);
        for (let i = 0; i < 6; i++) shades.push(...tone);
      };
      // a wall below the road, from one side to the other.
      function across(t, a, b, y, tone) {
        const foot = (q) => {
          const [a, , b] = edge(t, q, 0);
          return [a, height(a, b) - 0.3, b];
        };
        quad(edge(t, a, y), edge(t, b, y), foot(b), foot(a), tone);
      }
      // below the end of a bridge the earth goes down to the road that it crosses, and round to the slopes at the
      // sides of the road that climbs up here. way is 1 at the first end and -1 at the last.
      function headslope(t, way, wide, high) {
        const at = (s, q, y) => {
          const [a, , b] = edge(t + (way * s) / length, q, 0);
          return [a, y ?? height(a, b) + 0.03, b];
        };
        let run = 0;
        for (const most = slope * (high - 1.5); run < most; run += 1) {
          if ([-wide, 0, wide].some((q) => {
            const [a, , b] = at(run + 1, q);
            return blocked(r, a, b, high);
          })) break;
        }
        if (run < 2) return;
        const road = edge(t, 0, 0)[1], low = road - 1.5, hem = wide + 0.44;
        // the two roads of a highway have a bridge each, and one slope below both.
        const [left, right] = [-1, 1].map((side) => {
          for (let q = hem; q < hem + 2 * slope * high; q += 1) {
            const [a, , b] = edge(t, side * q, 0);
            if (raised(refs, r, a, b)) return q;
          }
          return 0;
        });
        const from = -(left || hem), broad = (right || hem) - from;
        for (let n = 0; n < 4; n++) {
          const [a, b] = [n, n + 1].map((n) => from + (n / 4) * broad);
          quad(at(0, a, low), at(0, b, low), at(run, b), at(run, a), pale);
        }
        for (const side of [-1, 1]) {
          if (side < 0 ? left : right) continue;
          const parts = 9, top = at(0, side * hem, road), ring = Array.from({ length: parts + 1 }, (_, n) => {
            const turn = ((n / parts) * Math.PI) / 2, far = 1 / Math.hypot(Math.cos(turn) / (slope * high), Math.sin(turn) / run);
            return at(far * Math.sin(turn), side * (hem + far * Math.cos(turn)));
          });
          for (let n = 0; n < parts; n++) {
            points.push(...top, ...ring[n], ...ring[n + 1]);
            shades.push(...earth, ...grass, ...grass);
          }
          points.push(...top, ...ring[parts], ...at(0, side * hem, low));
          shades.push(...pale, ...pale, ...pale);
        }
      }
      function column(t, q, thick) {
        const at = (a, b) => edge(t + (a * thick) / length, q + b * thick, -1.5), foot = ([a, , b]) => [a, height(a, b) - 0.3, b];
        const ring = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)];
        ring.forEach((a, n) => quad(a, ring[(n + 1) % 4], foot(ring[(n + 1) % 4]), foot(a), pale));
      }
      function edge(t, q, y) {
        const a = x + t * dx + q * sx,
          b = z + t * dz + q * sz;
        const deck = !trail ? rise(r, k, clamp(t), a, b)
          : rises ? (1 - t) * rises[k / 2] + t * rises[k / 2 + 1] : 0;
        return [a, height(a, b) + deck + y, b];
      }
      for (let m = 0; m < count; m++) {
        // a street on rough ground has many pieces, so it does not wait for its end.
        if (m % 6 === 5) yield;
        let t = m / count,
          u = (m + 1) / count;
        if (!trail && gap(x + (dx * (t + u)) / 2, z + (dz * (t + u)) / 2) < -1) continue;
        function strip(a, b, y, c, top = y, extend = 0, end = u, start = t, outer = c) {
          const A = edge(start - extend, a, y),
            B = edge(start - extend, b, top),
            C = edge(end + extend, b, top),
            D = edge(end + extend, a, y);
          points.push(...A, ...B, ...C, ...A, ...C, ...D);
          if (!trail) shades.push(...c, ...outer, ...outer, ...c, ...outer, ...c);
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
        const deck = deckOf(layer) / 2, [left, right] = open ? shoulders : [0, 0];
        const wide = (2 * apron + left + right) / fine;
        for (let n = 0; n < fine; n++) strip(n * wide - apron - left, (n + 1) * wide - apron - left, 0.12, [0, 0, deck], 0.12, ext);
        // ramp splays share pavement with the mainline until the fork.
        // a second pair of shoulders here would paint over the through lane.
        if (up) {
          // a bridge has walls at its sides. the earth below a road that climbs to it has slopes of grass.
          for (const [side, e] of [[-1, w + left], [1, w + right]]) {
            if (layer) {
              strip(side * e, side * (e + 0.1), 0.12, wall, 0.96, 0, u, t, pale);
              strip(side * (e + 0.1), side * (e + 0.36), 0.96, pale);
              strip(side * (e + 0.36), side * (e + 0.36), 0.96, pale, rise(r, k, t) ? -0.3 : -0.1);
              strip(side * (e + 0.2), side * (e + 0.26), 1.2, steel, 1.27);
              if (rise(r, k, t)) strip(side * (e + 0.2), side * (e + 0.2), -0.3, underside, -1.5);
              continue;
            }
            const [from, to] = [rise(r, k, t), rise(r, k, u)], hem = e + 0.8;
            strip(side * e, side * hem, 0.122, gravel, 0.05, 0, u, t, earth);
            if (Math.max(from, to) < 0.05) continue;
            const [a, b] = [edge(t, side * hem, 0.05), edge(u, side * hem, 0.05)], foot = (t, high) => {
              const [a, , b] = edge(t, side * (hem + slope * high), 0);
              return [a, height(a, b) + 0.03, b];
            };
            const [c, d] = [foot(u, to), foot(t, from)];
            points.push(...a, ...b, ...c, ...a, ...c, ...d);
            shades.push(...earth, ...earth, ...grass, ...earth, ...grass, ...grass);
          }
          if (layer && rise(r, k, t)) {
            strip(-w - left - 0.36, w + right + 0.36, -1.5, underside);
            // it stands on its two ends, and on columns where no other road needs the place.
            for (const [end, on, way] of [[m === 0 && k === 0, t, 1], [m === count - 1 && k === p.length - 4, u, -1]]) {
              if (!end || goesOn(refs, r, x + on * dx, z + on * dz)) continue;
              across(on, -w - left - 0.36, w + right + 0.36, -0.1, wall);
              headslope(on, way, Math.max(w + left, w + right) + 0.36, rise(r, k, on));
            }
            if (length > 30 && [0.25, 0.5, 0.75].some((at) => t <= at && at < u)) {
              const mid = (t + u) / 2;
              for (const q of [-w * 0.55, w * 0.55]) {
                const [a, , b] = edge(mid, q, 0);
                if (!blocked(r, a, b, rise(r, k, mid))) column(mid, q, 0.55);
              }
            }
          }
          if (freeway || layer) continue;
          if (rural) continue;
        } else if (rural || open) {
          const e = [w + left, w + right];
          [-1, 1].forEach((side, n) => strip(side * e[n], side * (e[n] + (open ? 0.8 : 0.5)), 0.122, gravel, 0.02, 0, u, t, earth));
          continue;
        }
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
      for (let k = 0; k < p.length - 2; k += 2) yield* segment(0, k, p, 0.58, 0, 0);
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
          [, width, layer, one, p] = data.roads.at(r);
        if (cell((p[k] + p[k + 2]) * 0.5) !== chunk.i || cell((p[k + 1] + p[k + 3]) * 0.5) !== chunk.j)
          continue;
        if (index.highways?.replaces?.(r, k) || index.neighborhoods?.replaces(r, k)) continue;
        yield* segment(r, k, p, width, layer, one, paves?.(r, k) && pave([r, k], p.slice(k, k + 4), width / 2, face));
        yield;
      }
    }
    return surface(points, !trail && shades);
  }
  function onRoute(points, rises) {
    if (route) {
      route.removeFromParent();
      route.geometry.dispose();
      route = null;
    }
    if (points?.length > 1) route = whole(ribbons(null, points, rises));
  }
  function* houses(chunk) {
    const mesh = raise(chunk.blocks, trades(chunk));
    scene.add(mesh);
    return mesh;
  }
  let tend = createGrowth();
  let busy = false;
  // the squares around the view in which every road and every house stands, and the place of the view.
  let done = {}, eye;
  // true if there is time left for the next one.
  function grow(build, chunk, cache, id, end) {
    const mesh = tend(build.name + id, () => build(chunk), end);
    if (mesh) cache.set(id, mesh);
    return mesh && performance.now() < end;
  }
  function update(p, flight) {
    eye = p.z;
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
    // the nearest first. the chunk below the player stands at once.
    const deadline = performance.now() + 3;
    busy = true;
    for (let n = 0; n <= radius; n++)
      for (let a = i - n; a <= i + n; a++)
        for (let b = j - n; b <= j + n; b++) {
          if (Math.max(Math.abs(a - i), Math.abs(b - j)) !== n) continue;
          const id = key(a, b),
            chunk = chunks.get(id);
          if (!chunk) continue;
          const end = n || scene.early ? deadline : Infinity;
          if (n <= roadRange && chunk.refs.length && !streets.has(id) && !grow(ribbons, chunk, streets, id, end)) return;
          if (chunk.blocks.length && !buildings.has(id) && !grow(houses, chunk, buildings, id, end)) return;
        }
    busy = false;
    done = { i, j, radius, roadRange };
  }
  // the country between two lines has got its roads and its heights. what somebody saw of it before is built again,
  // also where a long road of the city reaches into it.
  function renew(from, to) {
    // the street map around the view may already hold this country without its roads.
    let seen = eye > from - 4 * cellSize && eye < to + 4 * cellSize;
    for (const cache of [buildings, streets])
      for (const [id, mesh] of cache) {
        const { j } = chunks.get(id);
        if (j < cell(from) - 3 || j > cell(to) + 3) continue;
        mesh.removeFromParent();
        mesh.geometry.dispose();
        cache.delete(id);
        seen = true;
      }
    if (seen) regionStreets(index.streetRows, index.neighborhoods?.tracks);
    // what is half built does not know the new roads.
    tend = createGrowth();
    done = {};
  }
  return { update, onRoute, renew, busy: () => busy };
}
