// road references stay in their source arrays. only mesh the neighbourhood
// around the camera, even when the playable region spans an entire country.
import * as T from "./three.js";
import { farHouses } from "./far-houses.js";
import { place } from "./location.js";
import { createGrowth, whole } from "./pace.js";
import { depth, pavementPlan, pavements, topAt } from "./pavements.js";
import { kinds, regionRoad, regionStreets } from "./street-finish.js";
import { byCell, cellSize, deckOf, extraWidth, numberOf, pointKey, roadRows } from "./street-map.js";
import { cell, chunkMap, joinSurvey, key, levelAt, lotsOf, partsOf, settle, sortChunks, tile } from "./region-survey.js";
import { createDecks, lifted, parapet, roofed, tones } from "./decks.js";
import { inTown } from "./lamp-layout.js";
import { openRoad, shoulders } from "./open-road.js";
import { isFreeway } from "./street-name.js";

const clamp = (v) => Math.max(0, Math.min(1, v));
// so far goes a bank of earth out for each metre that it comes down, beside a road that climbs to a bridge.
const slope = 2.2;
const fast = ([name, , layer, one]) => !!name && !!one && layer >= 0 && isFreeway(name);
// where the slope of a road changes, it bends slowly: over so many metres to both sides, and so far at most from its corner.
const bending = 25, corner = 0.5;
// a car keeps to its level. a road that lies so much higher or lower than the last one is another deck. to a car that asks for
// its road, that one counts as so many metres farther away, and so does, a little less, a road that does not reach the car.
const same = 2.5, above = 32, beside = 16;
// the number of the part that a place lies in, or of the nearest one.
const partAt = (place, count) => Math.max(0, Math.min(count - 1, Math.floor(place)));

// the two pieces of a gta bridge meet on the bisector of their bend. for each metre from the
// centre, their edges move along the road by the tangent of half the turn, in opposite directions.
function bridgeBend(p, k) {
  if (k === 0 || k === p.length - 2) return 0;
  const ax = p[k] - p[k - 2], az = p[k + 1] - p[k - 1], bx = p[k + 2] - p[k], bz = p[k + 3] - p[k + 1];
  const dot = ax * bx + az * bz;
  if (dot <= 0) return 0;
  return (ax * bz - az * bx) / (Math.hypot(ax, az) * Math.hypot(bx, bz) + dot);
}

// sorted is what a worker found in each chunk, see region-worker.js.
export function roadIndex(data, height, sorted = sortChunks(data, place.customBuilding)) {
  const {
    roads,
    core: [north, east, south, west],
  } = data;
  const gap = (x, z) => Math.max(north - x, east - z, x - south, z - west);
  const chunks = chunkMap(sorted),
    slopes = new Map();
  settle(chunks, lotsOf(data).flat());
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
  const joints = new Map();
  const join = (strip) => {
    joints.clear();
    return joinSurvey(chunks, data, strip, place.customBuilding);
  };
  // the pieces of road that leave a point. each one is in the lists of the chunks at both its ends.
  const points = new Map();
  function armsAt(x, z) {
    const id = key(cell(x), cell(z)), refs = chunks.get(id)?.refs ?? [];
    let known = points.get(id);
    if (known?.count !== refs.length) {
      points.set(id, (known = Object.assign(new Map(), { count: refs.length })));
      for (let n = 0; n < refs.length; n += 2) {
        const [r, k] = [refs[n], refs[n + 1]], p = roads.at(r)[4];
        for (const [at, to] of [[k, k + 2], [k + 2, k]]) {
          const name = pointKey(p[at], p[at + 1]), arm = { r, k, at, to };
          if (known.has(name)) known.get(name).push(arm);
          else known.set(name, [arm]);
        }
      }
    }
    return known.get(pointKey(x, z)) ?? [];
  }
  // the same junction can be seen from two chunks. use all its arms on this level.
  function pavementArms(x, z) {
    const arms = [];
    for (const { r, k, at, to } of armsAt(x, z)) {
      const [, width, layer, , p, up] = roads.at(r);
      if (layer) continue;
      const angle = Math.atan2(p[to + 1] - p[at + 1], p[to] - p[at]);
      arms.push({ r, k, half: width / 2, angle, paved: index.neighborhoods.paves(r, k), raised: !!up });
    }
    return arms;
  }
  function pavement(r, k) {
    if (!index.neighborhoods?.paves?.(r, k)) return;
    const id = r * 65536 + k;
    if (!joints.has(id)) {
      if (joints.size > 2000) joints.clear();
      const [name, width, , one, p] = roads.at(r), line = p.slice(k, k + 4);
      const plan = pavementPlan(pavementArms, [r, k], line);
      if (one && name) plan.median = median(r, line, name, width / 2 + plan.reach);
      joints.set(id, plan);
    }
    return joints.get(id);
  }
  // two carriageways can run closer than the depth of one pavement. a raised
  // sidewalk between them would stand in the other lanes. leave that side flat.
  function median(r, [a, b, c, d], name, half) {
    const length = Math.hypot(c - a, d - b), u = (c - a) / length, v = (d - b) / length;
    const margin = half + depth + 16;
    let sides;
    for (let i = cell(Math.min(a, c) - margin); i <= cell(Math.max(a, c) + margin); i++)
      for (let j = cell(Math.min(b, d) - margin); j <= cell(Math.max(b, d) + margin); j++) {
        const refs = chunks.get(key(i, j))?.refs;
        if (!refs) continue;
        for (let n = 0; n < refs.length; n += 2) {
          if (refs[n] === r) continue;
          const [other, width, layer, one, p, up] = roads.at(refs[n]);
          if (!one || layer || up) continue;
          const k = refs[n + 1], x = p[k] - a, z = p[k + 1] - b, dx = p[k + 2] - p[k], dz = p[k + 3] - p[k + 1];
          const at = x * u + z * v, along = dx * u + dz * v;
          if (Math.abs(along) < 0.85 * Math.hypot(dx, dz)) continue;
          const from = Math.max(0, Math.min(at, at + along)), to = Math.min(length, Math.max(at, at + along));
          if (from >= to) continue;
          const aside = (s) => z * u - x * v + ((s - at) / along) * (dz * u - dx * v);
          const middle = aside((from + to) / 2);
          // a differently named slip road counts only where its lanes overlap.
          const gap = (name === other ? Math.min(Math.abs(aside(from)), Math.abs(aside(to))) - depth : Math.abs(middle)) - width / 2;
          if (gap < half) (sides ??= new Set()).add(Math.sign(middle));
        }
      }
    return sides;
  }
  function widening(r, k, right, along, length) {
    const joint = pavement(r, k);
    return joint?.reach ? extraWidth(joint.extra[+right], along, length) : 0;
  }
  // the curves in the heights of a road: for each of its points how far the curve reaches to both sides, and its strength. where
  // more than two pieces of road meet, all of them need the same height, so there is no curve.
  const curves = [];
  function curvesOf(r) {
    if (curves[r]) return curves[r];
    const p = roads.at(r)[4], list = (curves[r] = new Float32Array(p.length));
    for (let k = 0; k < p.length; k += 2) {
      const arms = armsAt(p[k], p[k + 1]);
      if (arms.length !== 2 || !arms.every(({ r, k }) => lifted(roads.at(r), k))) continue;
      const ways = arms.map(({ r, at, to }) => {
        const [, , , , q, up] = roads.at(r), dx = q[to] - q[at], dz = q[to + 1] - q[at + 1], length = Math.hypot(dx, dz) || 1;
        return { x: dx / length, z: dz / length, length, high: up[at / 2], slope: (up[to / 2] - up[at / 2]) / length };
      });
      const [a, b] = ways, change = a.slope + b.slope;
      if (Math.abs(change) < 0.5 || a.x * b.x + a.z * b.z > -0.7 || Math.abs(a.high - b.high) > 5) continue;
      const reach = Math.min(bending, a.length / 2, b.length / 2, (400 * corner) / Math.abs(change));
      list[k] = reach;
      list[k + 1] = change / (4 * reach);
    }
    return list;
  }
  // the map of greater toronto has heights for all roads but its tunnels. each of them goes down by itself, and the land above it
  // has no opening.
  const plunges = ([, , layer, , , up]) => !!data.rises && layer < 0 && !up;
  // how far a place on a road is from the ground. a famous bridge has decks with heights of their own.
  function rise(r, k, t, x, z) {
    const deck = index.highways?.rise?.(r, k, t, x, z);
    if (deck != null) return deck;
    const road = roads.at(r), up = road[5];
    if (plunges(road)) {
      const lengths = lengthsOf(r), along = lengths[k / 2] + t * (lengths[k / 2 + 1] - lengths[k / 2]);
      return -Math.min(6.4 * Math.min(3, -road[2]), Math.min(along, lengths.at(-1) - along) * 0.078);
    }
    if (!up || (!up[k / 2] && !up[k / 2 + 1])) return 0;
    let high = up[k / 2] + t * (up[k / 2 + 1] - up[k / 2]);
    if (!road[6]) {
      const lengths = lengthsOf(r), list = curvesOf(r), length = lengths[k / 2 + 1] - lengths[k / 2], [from, to] = [list[k] - t * length, list[k + 2] - (1 - t) * length];
      if (from > 0) high += list[k + 1] * from * from;
      if (to > 0) high += list[k + 3] * to * to;
    }
    return high / 100;
  }
  // how high a road lies at a place beside its middle line, for a part t of the way along the piece.
  function surface(r, k, t, a, b) {
    const deck = index.highways?.rise?.(r, k, t, a, b), high = deck ?? rise(r, k, t), ground = height(a, b);
    if (deck != null || !high) return ground + high;
    const share = levelAt(high), p = share && roads.at(r)[4];
    if (!share) return ground + high;
    return ground + share * (height(p[k] + t * (p[k + 2] - p[k]), p[k + 1] + t * (p[k + 3] - p[k + 1])) - ground) + high;
  }
  // is this road another deck than the one on which somebody stood? on a bridge over a valley the ground falls away, and a street
  // climbs with its hill. so it is only another one if its height above the ground and its height above the sea are different.
  const apart = (stood, r, k, t, x, z) => {
    const high = rise(r, k, t, x, z), most = same + 0.1 * Math.hypot(x - stood.x, z - stood.z);
    return Math.abs(high - stood.rise) > most && Math.abs(height(x, z) + high - stood.y) > most;
  };
  // the car asks three times in each frame, and thousands of pieces lie around it. so the search only keeps the
  // number of the best one, and everything about that road is worked out at the end. stood is the last place of whoever asks,
  // if that is known: its rise is how far the road was from the ground there, and y how high it lay.
  function nearest(x, z, heading, stood) {
    const south = cell(x), west = cell(z), turned = heading != null, sin = Math.sin(heading), cos = Math.cos(heading);
    // a race knows which deck it follows, even where two roads overlap.
    const grade = stood?.course ? stood.y - height(x, z) - 0.12 : null;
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
            const away = (x - p[at] - along * dx) ** 2 + (z - p[at + 1] - along * dz) ** 2;
            let score = away;
            if (score >= best) continue;
            // a road that points another way than the car is a worse guess, by up to its width.
            if (turned) score += (1 - Math.abs(sin * dx - cos * dz) / Math.sqrt(sq)) * road[1] * road[1];
            if (grade != null) score += 4 * (rise(refs[a], at, along, x, z) - grade) ** 2;
            if (score >= best) continue;
            if (stood) {
              const edge = road[1] / 2 + 0.7;
              if (away > edge * edge) {
                const length = Math.sqrt(sq), right = (z - p[at + 1]) * dx > (x - p[at]) * dz;
                if (away > (edge + widening(refs[a], at, right, along * length, length)) ** 2) score += beside * beside;
              }
              if (score >= best) continue;
              if (apart(stood, refs[a], at, along, p[at] + along * dx, p[at + 1] + along * dz)) score += above * above;
              if (score >= best) continue;
            }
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
    const right = (z - v) * dx > (x - u) * dz, length = Math.hypot(dx, dz);
    const shoulder = openRoad(roads.at(r), v) ? shoulders[+right] : widening(r, k, right, t * length, length);
    return {
      x: u,
      z: v,
      name: name || "Local road",
      width,
      shoulder,
      layer,
      heading: Math.atan2(dx, -dz),
      length,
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
    const road = roads.at(r), [, width, , , p] = road, line = p.slice(k, k + 4), [x, z] = line, dx = line[2] - x, dz = line[3] - z, square = dx * dx + dz * dz;
    const quick = fast(road), pieces = Math.ceil(Math.sqrt(square) / (quick ? 12 : 10));
    if (quick) return [pieces, 1];
    // a high bridge is flat, whatever lies below it.
    const under = lifted(road, k) ? (a, b) => surface(r, k, clamp(((a - x) * dx + (b - z) * dz) / square), a, b) : height;
    const fine = partsOf(under, line, width / 2 + 0.5, pieces);
    return [pieces * fine, fine];
  }
  // how high the drawn stretch of a road lies at a place. the land below is round, so it can be a hand above or below it.
  function stretch(r, k) {
    const road = roads.at(r), [, width, , , p] = road, dx = p[k + 2] - p[k], dz = p[k + 3] - p[k + 1], length = Math.hypot(dx, dz);
    const ex = dx / length, ez = dz / length, [count, fine] = grain(r, k);
    const [left, right] = fast(road) && openRoad(road, p[k + 1]) ? shoulders : [0, 0], from = -width / 2 - left, wide = (width + left + right) / fine;
    const corner = (n, m) => {
      const t = n / count, q = from + m * wide;
      return surface(r, k, t, p[k] + t * dx - q * ez, p[k + 1] + t * dz + q * ex) + 0.12;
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
  function level({ r, k, distance, width, shoulder = 0, rise, heading, x: u, z: v }, x, z) {
    const plan = pavement(r, k), beside = distance - width / 2 - shoulder;
    const paved = plan && !plan.median?.has(Math.sign((x - u) * Math.cos(heading) + (z - v) * Math.sin(heading)));
    if (beside < (paved ? 0 : 0.7)) return paving({ r, k }, x, z);
    const [, , layer, , , , banks] = roads.at(r) ?? [];
    return height(x, z) + (banks && !layer ? Math.max(0, rise - (beside - 0.7) / slope) : paved && beside < depth ? topAt(beside) : 0);
  }
  // where somebody was on the last picture: the driver, and the car, which stays behind when the driver walks. they keep to their
  // level where another road passes over it or under it, and below a bridge without a street they stand on the ground. nobody
  // drives forty metres between two pictures.
  let was, parked;
  const near = (stood, x, z) => (stood && Math.hypot(x - stood.x, z - stood.z) < 40 ? stood : undefined);
  function stand(x, z, heading, stood) {
    let point = nearest(x, z, heading, stood), other = stood && point.r != null && apart(stood, point.r, point.k, point.t, point.x, point.z);
    let paved = !other && point.distance < point.width * 0.5 + (point.shoulder || 0) + 0.7;
    // the road a car stood on can leave it, where a forking deck takes another way or its last piece ends: then the road
    // that does reach it carries it. only never a tunnel, which nobody falls into from above.
    if (stood && !other && !paved) {
      const free = nearest(x, z, heading);
      if (free.r != null && free.layer >= 0 && free.distance < free.width * 0.5 + (free.shoulder || 0) + 0.7) [point, paved] = [free, true];
    }
    return { point, paved, x, z, rise: paved ? point.rise : 0, y: other ? height(x, z) : level(point, x, z) };
  }
  function position(pose, roadY) {
    if (!pose || gap(pose.x, pose.z) < 0 || pose.room) return void (was = parked = null);
    const { x, z, heading, carX = x, carZ = z, carHeading = heading } = pose;
    // a race knows how high its course lies. spinning across the lane does not put the car on a crossing road.
    const course = roadY == null ? null : { x, z, y: roadY, rise: roadY - height(x, z) - 0.12, course: true };
    const here = stand(x, z, course ? undefined : heading, course ?? near(pose.walking ? was : parked, x, z)), { point, paved } = here;
    was = here;
    if (!pose.walking) parked = here;
    pose.street = point.name;
    // the simulation remembers the selected level through stacked crossings.
    if (pose.carriageway && pose.roadY != null) return void Object.assign(here, { rise: pose.roadY - height(x, z), y: pose.roadY });
    if (paved && index.highways?.position?.(pose, point)) return;
    pose.roadY = here.y;
    // the land is open above a road that goes down, so nothing has to go away for it.
    pose.tunnel = paved && point.rise < -1 && plunges(roads.at(point.r));
    // the level of the road under the wheels, as the street map counts them.
    pose.deck = paved ? deckOf(point.layer) : 0;
    // the car takes the slope under its axles, and the one from its left wheels to its right wheels: a road on a hillside
    // leans with the land. well inside one stretch of road all of them stand on it, so nothing has to be looked for.
    const inside = paved && Math.min(point.t, 1 - point.t) * point.length > 2 && point.distance < point.width / 2 - 1;
    const stood = course ?? near(parked, carX, carZ), surface = (x, z) => stand(x, z, undefined, stood).y;
    const under = inside && !pose.walking ? (x, z) => paving(point, x, z) : surface;
    // a wheel beyond the edge of a bridge or the wall of a cutting hangs in the air. what lies metres below or above it does
    // not turn the car over.
    const middle = under(carX, carZ);
    const wheel = (dx, dz) => {
      const up = under(carX + dx, carZ + dz) - middle;
      return Math.abs(up) < Math.hypot(dx, dz) ? up : 0;
    };
    const lean = (dx, dz) => Math.atan2(wheel(dx, dz) - wheel(-dx, -dz), 2 * Math.hypot(dx, dz));
    const s = Math.sin(carHeading), c = Math.cos(carHeading);
    pose.roadPitch = lean(1.8 * s, -1.8 * c);
    pose.roadRoll = lean(0.8 * c, 0.8 * s);
    if (pose.walking) pose.carY = middle;
  }
  // the pieces of road and the footprints in a square, in metres south and east of its corner. the last number of a piece is
  // one for a highway in open country, and two for a deck high above the ground.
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
          if (seen.has(id)) continue;
          seen.add(id);
          if (lifted(roads.at(refs[a]), k)) {
            for (const [x, z, u, v, wide, deck] of index.decks.marks(refs[a], k)) strokes.push(x - x0, z0 - z, u - x0, z0 - v, wide, deck ? 2 : 0);
            continue;
          }
          if (layer < 0) continue;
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
      const widen = (i) => pavement(r, from + i * 2)?.extra;
      return { name: name || r, width, one: !!one, points, start, number: numberOf([p]), highway, deck: deckOf(layer), kind: index.neighborhoods?.groundOf?.(r), widen };
    });
    const rows = roadRows(parts, kinds(height), true).filter(([a, b, c, d]) => gap((a + c) / 2, (b + d) / 2) >= -1);
    return byCell(rows).get(i + "," + j) ?? [];
  }
  const shoulder = (r, z, right) => (openRoad(roads.at(r), z) ? shoulders[+right] : 0);
  const index = { chunks, gap, nearest, rise, surface, plunges, grain, paving, pavement, widening, shoulder, position, streetRows, within, join, lengthsOf };
  index.decks = createDecks(index, roads, height);
  return index;
}

// shade asks for a new picture of the shadows.
export function createRoads(scene, data, height, index, maps, shade) {
  const { chunks, gap, rise } = index;
  const { gold, wall, gravel, steel, underside, pale, earth, grass } = tones;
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
          const dx = p[k + 2] - p[k], dz = p[k + 3] - p[k + 1];
          const t = clamp(((x - p[k]) * dx + (z - p[k + 1]) * dz) / (dx * dx + dz * dz || 1));
          if (Math.hypot(x - p[k] - t * dx, z - p[k + 1] - t * dz) >= width / 2 + (openRoad(road, z) ? shoulders[1] : 0) + 3) continue;
          const there = rise(r, k, t, x, z);
          // a tunnel with a roof is in nobody's way.
          if (there < high - 1.5 && !(layer < 0 && there < roofed)) return true;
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
  // a deck is as thin as a sheet of paper. its shadow begins a little below it, or it would lie on the deck in stripes.
  const shadow = new T.MeshDepthMaterial({ side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2.5, polygonOffsetUnits: 4 });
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
  // the corners of a mesh, and what adds four of them.
  function sheet() {
    const points = [], shades = [];
    const quad = (a, b, c, d, tone, other = tone, third = other, last = tone) => {
      points.push(...a, ...b, ...c, ...a, ...c, ...d);
      shades.push(...tone, ...other, ...third, ...tone, ...third, ...last);
    };
    return { points, shades, quad };
  }
  function surface({ points, shades }, material, lifted = false) {
    const geometry = new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(points, 3));
    if (material === asphalt) geometry.setAttribute("color", new T.Float32BufferAttribute(shades, 3));
    geometry.computeVertexNormals();
    const mesh = new T.Mesh(geometry, material);
    mesh.receiveShadow = true;
    // a deck throws a shadow on what lies below it.
    if (lifted) Object.assign(mesh, { castShadow: true, customDepthMaterial: shadow });
    // the district may hold all roads of a chunk.
    mesh.visible = points.length > 0;
    return mesh;
  }
  // these are there from the start on, so the card has their shaders before the first road comes.
  scene.add(surface(sheet(), asphalt), surface(sheet(), asphalt, true), surface(sheet(), paint));
  function drop(object) {
    object.removeFromParent();
    object.traverse(({ geometry }) => geometry?.dispose());
  }
  // the roads of a chunk grow piece by piece, so that they never hold up a frame.
  function* ribbons(chunk, trail, rises) {
    const refs = chunk?.refs;
    const { points, shades, quad } = sheet(), off = sheet(),
      // where the ground is open above a road that goes down to a tunnel.
      holes = [];
    // inset is where the corners of a pavement take the place of its kerbs.
    function* segment(r, k, p, width, layer, one, inset, extra) {
      const x = p[k],
        z = p[k + 1],
        dx = p[k + 2] - x,
        dz = p[k + 3] - z,
        length = Math.hypot(dx, dz);
      if (length < 0.02) return;
      const sx = -dz / length,
        sz = dx / length;
      const name = !trail && data.roads.at(r)[0];
      const freeway = !trail && fast(data.roads.at(r)), [count, fine] = trail ? [Math.ceil(length / 10), 1] : index.grain(r, k);
      const open = freeway && openRoad(data.roads.at(r), z), banks = !trail && data.roads.at(r)[6];
      const before = banks && layer && bridgeBend(p, k), after = banks && layer && bridgeBend(p, k + 2);
      const widens = extra && (extra[0] || extra[1]);
      // a road in the fields has no pavement, only gravel.
      const rural = !freeway && !trail && !!place.openLand?.(z) && !inTown(index, x, z);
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
        // keep the small overlap of the asphalt where neighbouring strips have different subdivisions.
        // trim less than half from either end on the inside so a short strip cannot fold back on itself.
        let at = t;
        if (before && t <= 0) at += Math.min(0.45 / count, (q * before) / length);
        if (after && t >= 1) at -= Math.min(0.45 / count, (q * after) / length);
        const a = x + at * dx + q * sx,
          b = z + at * dz + q * sz;
        if (!trail) return [a, index.surface(r, k, clamp(t), a, b) + y, b];
        return [a, height(a, b) + (rises ? (1 - t) * rises[k / 2] + t * rises[k / 2 + 1] : 0) + y, b];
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
        if (banks) {
          // a bridge has walls at its sides. the earth below a road that climbs to it has slopes of grass.
          for (const [side, e] of [[-1, w + left], [1, w + right]]) {
            if (layer) {
              parapet((q, y, s, top, tone, other) => strip(side * (e + q), side * (e + s), y, tone, top, 0, u, t, other), rise(r, k, t));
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
          for (const side of [-1, 1]) strip(side * w, side * (w + 0.64), 0.122, gravel, 0.034);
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
          const code = widens && extra[+(side > 0)];
          const from = extraWidth(code, t * length, length), to = extraWidth(code, u * length, length);
          if (from || to) {
            // carry the same apron under the receding kerb. the shader draws asphalt up to it.
            const a = side * w, b = side * (w + from + 0.68), c = side * (w + to + 0.68);
            quad(edge(t, a, 0.13), edge(t, b, 0.13), edge(u, c, 0.13), edge(u, a, 0.13), [0, 1, deck]);
          } else strip(side * w, side * (w + 0.68), 0.13, [0, 1, deck]);
        }
        if (index.plunges(data.roads.at(r))) {
          for (const side of [-1, 1]) strip(side * (w + 0.6), side * (w + 0.6), 0.1, wall, 5.6);
          if (rise(r, k, t) < -4.8) strip(-w - 0.6, w + 0.6, 5.55, wall);
        }
      }
    }
    if (trail) {
      const p = trail.flat();
      for (let k = 0; k < p.length - 2; k += 2) yield* segment(0, k, p, 0.58, 0, 0);
    } else {
      const pave = pavements(height);
      // cover the circular end that the street map already counts as road.
      // it sits just below the strips, so only the gaps between them show.
      function apron({ x, z, arm }) {
        const point = (x, z) => [x, height(x, z) + 0.095, z];
        const center = point(x, z), radius = arm.half + 0.68;
        const rim = (i) => point(x + radius * Math.cos(i * Math.PI / 8), z + radius * Math.sin(i * Math.PI / 8));
        for (let i = 0; i < 16; i += 2) quad(center, rim(i), rim(i + 1), rim(i + 2), [0, 1, 0]);
      }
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
        if (lifted(data.roads.at(r), k)) holes.push(...(yield* index.decks.lay(r, k, off.quad)));
        else {
          const joint = index.pavement(r, k);
          if (joint) for (const end of joint.ends) if (end.cap) apron(end);
          const inset = joint && pave([r, k], p.slice(k, k + 4), width / 2, face, joint);
          yield* segment(r, k, p, width, layer, one, inset, joint?.extra);
        }
        yield;
      }
    }
    const group = new T.Group();
    group.add(surface({ points, shades }, trail ? paint : asphalt));
    if (off.points.length) group.add(surface(off, asphalt, true));
    scene.add(group);
    return Object.assign(group, { holes });
  }
  function onRoute(points, rises) {
    if (route) drop(route);
    route = null;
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
  let done = {}, eye, openings;
  // true if there is time left for the next one.
  function grow(build, chunk, cache, id, end) {
    const mesh = tend(build.name + id, () => build(chunk), end);
    if (mesh) cache.set(id, mesh);
    if (mesh) openings = null;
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
    openings = null;
    for (const [cache, limit] of [
      [buildings, radius + 1],
      [streets, roadRange + 1],
    ])
      for (const [id, mesh] of cache) {
        const chunk = chunks.get(id);
        if (Math.max(Math.abs(chunk.i - i), Math.abs(chunk.j - j)) > limit) {
          drop(mesh);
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
          if (n <= roadRange && chunk.refs.length && !streets.has(id)) {
            const more = grow(ribbons, chunk, streets, id, end);
            // the shadows around the player reach into the next square.
            if (n < 2 && streets.get(id)?.children.length > 1) shade?.();
            if (!more) return;
          }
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
        drop(mesh);
        cache.delete(id);
        seen = true;
      }
    if (seen) regionStreets(index.streetRows, index.neighborhoods?.tracks);
    openings = null;
    // what is half built does not know the new roads.
    tend = createGrowth();
    done = {};
  }
  // the places around the view where the ground is open above a road, each a line and half its width.
  const holes = () => (openings ??= [...streets.values()].flatMap((mesh) => mesh.holes));
  return { update, onRoute, renew, holes, busy: () => busy };
}
