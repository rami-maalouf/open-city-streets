// the outside of an aircraft, built from its table: body, wings, tail, engines and gear,
// all in one mesh. a part that moves gets a joint, and airframe.js turns the joints.
import * as T from "./three.js";
import { createShell, eased, foil, steps } from "./airliner-shell.js";
import { finishes } from "./airliner-skin.js";
import { regions } from "./airliner-paint.js";
import { whole } from "./pace.js";

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const mix = (a, b, t) => a + (b - a) * t;
const tau = 2 * Math.PI;

// the row of a table at one distance, on straight lines between the rows, so kinks stay sharp.
function rowAt(rows, x) {
  let i = 1;
  while (i < rows.length - 1 && rows[i][0] < x) i++;
  const [a, b] = [rows[i - 1], rows[i]], t = (x - a[0]) / (b[0] - a[0]);
  return a.map((value, k) => mix(value, b[k], t));
}

// where a surface needs a rib: at each end, at each kink and often enough to bend.
function ribs(rows, from, to, step) {
  const marks = [from, ...rows.map((row) => row[0]).filter((x) => x > from + 0.01 && x < to - 0.01), to];
  return marks.slice(1).flatMap((x, i) => steps(Math.max(1, Math.ceil((x - marks[i]) / step)), marks[i], x).slice(i ? 1 : 0));
}

export const buildAircraft = (spec, jet) => whole(aircraftParts(spec, jet));
// the same in short steps, see pace.js.
export function* aircraftParts(spec, jet) {
  const shell = createShell(finishes, regions);
  const joints = [{ kind: "body" }];
  const joint = (kind, at, more) => joints.push({ kind, at, ...more }) - 1;

  // a wing, a tailplane or a fin: a flat body between a table of ribs, with moving parts cut
  // into its back edge. place(x, t, side) turns a rib, the share of the chord and the upper
  // or the lower side into a point.
  function surface({ rows, parts = [], place, finish, side, twist = 0, camber = 0, tip, step, paint }) {
    const span = rows.at(-1)[0], root = rows[0][0], around = 10;
    const at = (x, t, up) => {
      const [, front, back, height, thick] = rowAt(rows, x), chord = back - front;
      const arch = chord * t * (camber * (1 - t) + (x / span - 0.6) * twist);
      return place(x, height + arch + up * thick * foil(t), front + chord * t);
    };
    // the underside takes its colour from the plain strip along the front edge.
    paint ??= (x, t, up) => [(x - root) / (span - root), up < 0 ? Math.min(t, 0.07) : t];
    const coat = (x, t, up) => {
      const [, front, back] = rowAt(rows, x);
      return [x, t * (back - front), ...paint(x, t, up, front + t * (back - front))];
    };
    const spot = (x, t, up) => [...at(x, t, up), ...coat(x, t, up)];
    const marks = [root, span, ...parts.flatMap(([a, b]) => [a, b])].sort((a, b) => a - b).filter((x, i, all) => !i || x - all[i - 1] > 1e-3);
    const cut = (x) => parts.find(([a, b]) => x > a && x < b);
    for (let i = 1; i < marks.length; i++) {
      const [from, to] = [marks[i - 1], marks[i]], part = cut((from + to) / 2);
      // the round nose of a control lies in a hollow. its skin covers a part of it, so no light falls through.
      const [, front, back, , thick] = rowAt(rows, (from + to) / 2), round = part ? (foil(part[2]) * thick) / (back - front) : 0;
      const end = part ? part[2] + 0.35 * round : 1, xs = ribs(rows, from, to, step);
      // the ribs lie close together at the front, where the skin turns sharply.
      grid(xs, steps(2 * around, 1, -1), (x, v) => spot(x, end * v * v, Math.sign(v) || 1));
      if (!part) continue;
      const [, , hinge, kind] = part;
      grid(xs, [1, -1], (x, v) => spot(x, end, v), { out: place.back });
      for (const x of [from, to]) grid(steps(3, end, 1), [1, -1], (t, v) => spot(x, t, v), { out: place.span.map((k) => k * (x === from ? 1 : -1)) });
      // a control turns about its hinge. a flap turns about a point far below, so it slides out.
      const drop = kind === "flap" ? 0.16 : 0;
      const base = at(from + 0.02, hinge + round, 0), other = at(to - 0.02, hinge + round, 0);
      const chord = rowAt(rows, from)[2] - rowAt(rows, from)[1];
      const axis = new T.Vector3(...other).sub(new T.Vector3(...base)).normalize().multiplyScalar(side);
      const which = joint(kind, [base[0], base[1] - drop * chord, base[2]], { axis, side, span: [from, to], hinge });
      // over the top, round the nose and back below.
      const loop = [...steps(6, 1, 0).map((v) => [hinge + round + (1 - hinge - round) * v * v, 1]),
        ...steps(5, 0, 1).slice(1, -1).map((v) => [hinge + round * (1 - Math.sin(v * Math.PI)), Math.cos(v * Math.PI)]),
        ...steps(6, 0, 1).map((v) => [hinge + round + (1 - hinge - round) * v * v, -1])];
      const about = (x, j) => {
        const [t, up] = loop[j], reach = Math.max(t, hinge + round), [px, py, pz] = at(x, reach, up);
        const [, , nose] = at(x, t, 0);
        return [px, py, t < reach ? nose : pz, ...coat(x, t, up)];
      };
      const inner = ribs(rows, from + 0.02, to - 0.02, step);
      grid(inner, steps(loop.length - 1, 0, loop.length - 1), (x, j) => about(x, Math.round(j)), { joint: which });
      for (const x of [inner[0], inner.at(-1)]) {
        const middle = loop.length - 1;
        grid(steps(8, 0, 8), [0, 1], (i, k) => about(x, Math.round(k ? middle - i : i)), { joint: which, out: place.span.map((k) => k * (x === inner[0] ? -1 : 1)) });
      }
    }
    // the end closes in a round edge, or runs on into a winglet.
    const [x0, front, back, height, thick] = rows.at(-1), chord = back - front;
    const ends = tip ? tip.rows : steps(4).map((s) => ({
      x: x0 + 0.55 * thick * Math.sin(s * Math.PI / 2), y: height, front: front + 0.25 * thick * (1 - Math.cos(s * Math.PI / 2)),
      chord: chord - 0.3 * thick * (1 - Math.cos(s * Math.PI / 2)), thick: thick * Math.max(0.02, Math.cos(s * Math.PI / 2)), lean: 0,
    }));
    grid(steps(ends.length - 1, 0, ends.length - 1), steps(2 * around, 1, -1), (u, v) => {
      const row = ends[Math.round(u)], t = v * v, up = (Math.sign(v) || 1) * row.thick * foil(t);
      const arch = tip ? 0 : row.chord * t * (camber * (1 - t) + 0.4 * twist);
      return [...place(row.x - up * Math.sin(row.lean), row.y + arch + up * Math.cos(row.lean), row.front + row.chord * t),
        row.x, t * row.chord, ...(tip ? [t, u / (ends.length - 1)] : paint(span, t, up, row.front + row.chord * t))];
    }, {}, tip?.finish);
    return { at, coat };

    function grid(us, vs, point, more = {}, other = finish) {
      shell.grid(us, vs, point, other, more);
    }
  }

  function wing(side) {
    const place = (x, y, z) => [side * x, y, z];
    place.back = [0, 0, 1];
    place.span = [side, 0, 0];
    const rows = spec.wing, [x0, front, back, y0, thick] = rows.at(-1), curve = spec.winglet ?? spec.rake;
    let tip;
    if (curve) {
      // narrowbodies turn up into winglets. the 777 runs on into a raked tip.
      const reach = spec.span / 2 - x0, power = curve.curve ?? 1;
      const along = [0, 0.06, 0.16, 0.3, 0.5, 0.72, 0.9, 0.97, 1];
      const spine = (s) => [x0 + reach * s ** power, y0 + curve.rise * s];
      tip = {
        finish: spec.rake ? "white" : "tip",
        rows: along.map((s) => {
          const [a, b] = [spine(Math.max(0, s - 0.02)), spine(Math.min(1, s + 0.02))];
          const chord = mix(back - front, curve.chord, s);
          return {
            x: spine(s)[0], y: spine(s)[1], front: front + curve.sweep * s, chord,
            thick: thick * mix(1, 0.25, s) * (s === 1 ? 0.2 : 1), lean: s ? Math.atan2(b[1] - a[1], b[0] - a[0]) : 0,
          };
        }),
      };
    }
    const parts = [...spec.flaps.map((part) => [...part, "flap"]), ...spec.ailerons.map((part) => [...part, "aileron"])];
    const { at } = surface({ rows, parts, place, finish: "wing", side, camber: jet ? 0.063 : 0.05, twist: spec.type === "A380-800" ? 0.066 : 0, tip, step: 1.6 });
    // the panels on top that stand up after the landing.
    for (const [from, to] of spec.spoilers) {
      const hinge = 0.6, end = 0.725, lift = (x, t, up) => {
        const p = at(x, t, 1);
        return [p[0], p[1] + up, p[2]];
      };
      const base = lift(from, hinge, 0), axis = new T.Vector3(...lift(to, hinge, 0)).sub(new T.Vector3(...base)).normalize().multiplyScalar(side);
      const which = joint("spoiler", base, { axis, side });
      // the words for the mechanics stand on the top only. the lower side is as plain as the lower side of the wing.
      for (const top of [true, false])
        shell.grid(ribs(rows, from, to, 1.3), steps(3, hinge, end), (x, t) => [...lift(x, t, top ? 0.012 : 0.002), x, t, x / x0, top ? t : 0.05], "wing", { joint: which, out: [0, top ? 1 : -1, 0], lamp: top ? 0 : 4 });
    }
    // the rails of the flaps hide in slim bodies under the wing. the rear part of a body hangs on
    // its flap and goes down with it, and no part of it comes through the top of the wing.
    const fairings = spec.fairings ?? spec.flaps.flatMap(([from, to], i) => (to - from < 3 ? [] : i ? [0.18, 0.5, 0.86] : [0.6]).map((s) => {
      const x = mix(from, to, s), [, , end] = rowAt(rows, x);
      return [x, end + (jet ? 0.55 : 0.3)];
    }));
    for (const [x, end] of fairings) {
      const [, a, b] = rowAt(rows, x), long = (b - a) * (jet ? 0.62 : 0.5), wide = jet ? long * 0.075 : 0.085;
      const y = at(x, 0.72, -1)[1] + 0.1 * wide;
      const flap = joints.findIndex((other) => other.kind === "flap" && other.side === side && x >= other.span[0] && x <= other.span[1]);
      const hinge = mix(a, b, joints[flap].hinge), under = ([z, half, mid, top, low]) => {
        const roof = Math.min(top, at(x, clamp((z - a) / (b - a)), 0)[1] - 0.004), middle = Math.min(mid, roof - 0.01);
        return [z, half, middle, roof, Math.min(low, middle - 0.01)];
      };
      shell.hull([
        [end - long, 0.02, y, y + 0.03, y - 0.02],
        [end - long * 0.72, wide * 0.85, y - wide * 0.4, y + wide * 0.4, y - wide * 1.5],
        [end - long * 0.4, wide, y - wide * 0.4, y + wide * 0.5, y - wide * 1.7],
        [end - long * 0.12, wide * 0.5, y - wide * 0.15, y + wide * 0.3, y - wide * 0.7],
        [end, 0.015, y, y + 0.02, y - 0.02],
      ].map(under), "white", { x: side * x, around: 8, dense: 2, joint: (_, up, z) => (z > hinge ? flap : 0) });
    }
  }

  function tail(side) {
    const place = (x, y, z) => [side * x, y, z];
    place.back = [0, 0, 1];
    place.span = [side, 0, 0];
    const rows = spec.tail;
    surface({ rows, parts: [[rows[0][0] + spec.body[0][1] + (jet ? 0.9 : 0.34), rows.at(-1)[0] - 0.06, spec.elevator, "elevator"]], place, finish: "tail", side, step: 2.2 });
  }

  function fin() {
    const place = (y, x, z) => [x, y, z];
    place.back = [0, 0, 1];
    place.span = [0, 1, 0];
    const rows = spec.fin.map(([y, front, back, thick]) => [y, front, back, 0, thick]);
    // the name on the fin of a dash 8 reads forward on both sides.
    const [[bottom, front], [high, , back]] = rows;
    const paint = (y, t, up, z) => {
      const share = (z - front) / (back - front);
      return [jet || up < 0 ? share : 1 - share, 1 - (y - bottom) / (high - bottom)];
    };
    surface({ rows, parts: [[rows[0][0] + 0.06, rows.at(-1)[0] - 0.04, spec.rudder, "rudder"]], place, finish: "fin", side: 1, step: 1.2, paint });
  }

  // a wall around the axis of an engine: distance back from the lip and radius.
  function ring(x, y, rows, finish, { tall = 1, floor, ...more } = {}) {
    shell.hull(rows.map(([z, r]) => [z, r, y, y + r * tall, y - r * tall]), finish, { x, floor, around: 32, dense: 1, ...more });
  }

  function jetEngine(side, pod) {
    const x = side * pod.x, { y, front, radius: r } = pod, cowl = pod.cowlLength ?? pod.length * 0.7, back = front + cowl;
    const tall = pod.height ? pod.height / (2 * r) : 1, floor = pod.clearance, wall = { tall, floor };
    ring(x, y, [[front + 0.055 * r, 0.925 * r], [front + 0.4 * r, 0.982 * r], [front + 1.2 * r, r], [front + 0.6 * cowl, 0.955 * r], [front + 0.9 * cowl, 0.81 * r], [back, 0.755 * r]], "pod", { ...wall, dense: 2 });
    // a lip of bare metal, the dark duct behind it and the thin edge at the back.
    ring(x, y, [[front + 0.055 * r, 0.925 * r], [front + 0.012 * r, 0.89 * r], [front, 0.855 * r], [front + 0.02 * r, 0.82 * r], [front + 0.13 * r, 0.785 * r]], "metal", { ...wall, out: [0, 0, -1] });
    ring(x, y, [[front + 0.13 * r, 0.785 * r], [front + 0.62 * r, 0.81 * r]], "steel", { ...wall, inside: true });
    ring(x, y, [[front + 0.62 * r, 0.81 * r], [front + 0.66 * r, 0.01]], "soot", { tall, out: [0, 0, -1] });
    ring(x, y, [[back, 0.755 * r], [back - 0.3 * r, 0.74 * r]], "soot", { ...wall, inside: true });
    ring(x, y, [[back - 0.3 * r, 0.74 * r], [back - 0.28 * r, 0.4 * r]], "soot", { ...wall, out: [0, 0, 1] });
    // the core and its plug.
    const end = front + pod.length;
    ring(x, y, [[back - 0.35 * r, 0.62 * r], [mix(back, end, 0.35), 0.52 * r], [mix(back, end, 0.7), 0.38 * r]], "steel");
    ring(x, y, [[mix(back, end, 0.7), 0.38 * r], [mix(back, end, 0.66), 0.3 * r]], "soot", { out: [0, 0, 1] });
    ring(x, y, [[mix(back, end, 0.62), 0.27 * r], [mix(back, end, 0.85), 0.16 * r], [end, 0.01]], "steel");
    // the pylon reaches from the top of the cowl to the underside of the wing.
    const mount = pod.mount ?? rowAt(spec.wing, pod.x)[3], [, lead, trail] = rowAt(spec.wing, pod.x), top = y + r * tall;
    shell.hull([
      [front + 0.22 * cowl, 0.03 * r, top - 0.1 * r, top - 0.02 * r, top - 0.3 * r],
      [mix(front + 0.3 * cowl, lead, 0.4), 0.13 * r, top, top + 0.1 * r, top - 0.5 * r],
      [lead + 0.02, 0.2 * r, mount - 0.1 * r, mount + 0.08 * r, y + 0.5 * r],
      [mix(lead, trail, 0.35), 0.19 * r, mount - 0.2 * r, mount + 0.02 * r, y + 0.55 * r],
      [mix(lead, trail, 0.7), 0.08 * r, mount - 0.12 * r, mount + 0.02 * r, mount - 0.3 * r],
      [mix(lead, trail, 0.86), 0.02 * r, mount - 0.05 * r, mount, mount - 0.1 * r],
    ], "white", { x, around: 12 });
    const which = joint("fan", [x, y, front + 0.5 * r], { side });
    fan(which, x, y, front + 0.5 * r, 0.8 * r, tall, pod.blades ?? 20);
  }

  function fan(which, x, y, z, r, tall, count) {
    ring(x, y, [[z - 0.34 * r, 0.01], [z - 0.2 * r, 0.14 * r], [z + 0.02 * r, 0.27 * r]], "gloss", { joint: which });
    // the white comma that shows whether the fan turns.
    shell.grid(steps(6), [0, 1], (u, v) => {
      const turn = 2.6 * u, way = 0.06 + 0.17 * u + 0.035 * v * Math.sin(Math.PI * Math.min(1, u * 1.4));
      return [x + r * way * Math.cos(turn), y + r * way * Math.sin(turn), z - r * (0.36 - 1.35 * way)];
    }, "white", { joint: which, out: [0, 0, -1] });
    for (let i = 0; i < count; i++) {
      const angle = (tau * i) / count;
      shell.grid(steps(4), [0, 1], (u, v) => {
        const at = r * mix(0.24, 0.985, u), chord = r * (0.13 + 0.13 * u), lean = mix(0.5, 1.05, u), across = chord * (v - 0.5) + 0.1 * r * u * u;
        const [dx, dy] = [across * Math.sin(lean), at];
        return [x + dx * Math.cos(angle) - dy * Math.sin(angle), y + tall * (dx * Math.sin(angle) + dy * Math.cos(angle)), z + across * Math.cos(lean)];
      }, "blade", { joint: which, out: [0, 0, -1] });
    }
  }

  // the nacelle of the dash 8 is a tall box with round edges behind a round nose, and its
  // intake hangs below the propeller like a chin.
  function propEngine(side) {
    const x = side * spec.track, round = { x, around: 32 };
    shell.hull([
      [-4.955, 0.365, 3.07, 3.44, 2.69],
      [-4.6, 0.415, 3.06, 3.52, 2.6],
      [-3.9, 0.455, 3.03, 3.66, 2.46],
      [-3.1, 0.47, 2.98, 3.74, 2.26],
      [-2.4, 0.47, 2.92, 3.76, 2.1],
      [0.75, 0.47, 2.85, 3.6, 2.09],
      [1.35, 0.455, 2.8, 3.46, 2.14],
      [1.62, 0.43, 2.76, 3.3, 2.18],
      [1.95, 0.37, 2.66, 2.98, 2.26],
      [2.35, 0.23, 2.55, 2.7, 2.37],
      [2.685, 0.02, 2.48, 2.5, 2.46],
    ], "pod", { ...round, square: 2.9, dense: 2, sheetFrom: -4.955 });
    shell.hull([
      [-4.72, 0.4, 2.33, 2.55, 2.12],
      [-4.3, 0.44, 2.34, 2.62, 2.09],
      [-3.4, 0.462, 2.42, 2.8, 2.086],
      [-2.2, 0.462, 2.55, 3.05, 2.088],
    ], "white", { ...round, square: 2.9, dense: 1 });
    shell.hull([
      [-4.7, 0.402, 2.33, 2.552, 2.118],
      [-4.82, 0.392, 2.33, 2.54, 2.13],
      [-4.86, 0.37, 2.33, 2.517, 2.152],
      [-4.83, 0.35, 2.33, 2.498, 2.172],
      [-4.7, 0.34, 2.33, 2.488, 2.182],
    ], "gloss", { ...round, square: 2.9, dense: 1, out: [0, 0, -1] });
    shell.hull([[-4.7, 0.34, 2.33, 2.488, 2.182], [-4.3, 0.33, 2.36, 2.5, 2.22], [-4.25, 0.01, 2.36, 2.37, 2.35]], "soot", { ...round, square: 2.9, dense: 1, out: [0, 0, -1] });
    // the exhaust leaves through a dark mouth on top of the tail.
    shell.hull([[1.36, 0.3, 3.24, 3.5, 3], [1.75, 0.31, 3.0, 3.24, 2.8], [2.05, 0.24, 2.84, 2.98, 2.7], [2.3, 0.02, 2.7, 2.72, 2.68]], "soot", { ...round, around: 12, dense: 1 });
    const hub = [x, 3.07, -5.175], which = joint("propeller", hub, { side });
    const spin = { joint: which, around: 20 };
    ring(x, 3.07, [[-6.015, 0.005], [-5.985, 0.06], [-5.9, 0.125], [-5.72, 0.205], [-5.45, 0.282], [-5.17, 0.33], [-4.975, 0.352], [-4.7, 0.34]], "gloss", spin);
    for (let blade = 1; blade <= 6; blade++) propeller(blade, which);
  }

  // one blade points up along y with its leading edge towards positive x, where the propeller
  // turns to. the shader gives it its pitch and its place around the hub.
  function propeller(blade, which) {
    const chords = [[0.13, 0.2], [0.2, 0.215], [0.35, 0.3], [0.5, 0.322], [0.62, 0.325], [0.75, 0.31], [0.86, 0.27], [0.93, 0.19], [0.98, 0.1], [1, 0.05]];
    const long = 2.055, more = { joint: which, blade };
    shell.grid([0.13, 0.22, 0.35, 0.5, 0.65, 0.78, 0.9, 0.97, 1], steps(8, 1, -1), (share, v) => {
      const [, chord] = rowAt(chords, share), t = v * v;
      const thick = chord * mix(0.26, 0.045, clamp((share - 0.13) / 0.5)) * foil(t) * (Math.sign(v) || 1);
      const twist = 0.42 * (1 - clamp((share - 0.17) / 0.83)) ** 1.6 - 0.12 - 0.06 * share;
      const x = chord - (0.09 + 0.1 * share) - t * chord, z = -thick - 0.02 * chord * t;
      return [x * Math.cos(twist) + z * Math.sin(twist), share * long, z * Math.cos(twist) - x * Math.sin(twist), share * long, t * chord, share, t];
    }, "blade", more);
    shell.turned([0, 0.27, 0], [0, 0.4, 0], [[0, 0.135], [0.1, 0.13], [0.1, 0.13], [0.125, 0.001]], "gloss", { ...more, around: 8, far: false });
  }

  // a leg folds at its top, slides in on itself under load, and carries its wheels.
  function leg(x, z, r, { bogie = [0], from, top, fold, strutTo, strutAt, doors = [] }) {
    const out = Math.sign(x) || 1, nose = !x;
    const upper = joint("leg", [x, top, z], { fold, x, z, r, nose });
    const lower = joint("slide", [x, top, z], { parent: upper });
    const long = top - r, neck = r + 0.36 * long, thick = r * (nose ? 0.17 : 0.2);
    const [inner, outer] = (nose ? spec.noseTyre : spec.mainTyre) ?? [r * 0.27, r * (jet ? 0.92 : 0.97)];
    shell.turned([x, top, z], [x, neck, z], [[0, thick * 1.5], [long * 0.24, thick * 1.35], [long * 0.34, thick], [top - neck - 0.03, thick], [top - neck - 0.03, thick * 1.12], [top - neck, thick * 1.12], [top - neck, thick * 0.6]], "strut", { joint: upper, around: 10 });
    // the inner tube reaches far into the outer one, so that no gap opens while the wheels hang in the air.
    shell.strut([x, Math.min(top - 0.1, neck + 0.62 * r), z], [x, r, z], thick * 0.66, "metal", { joint: lower, around: 8 });
    // a brace holds the leg to the body: one end moves with the leg, and the other one stays.
    if (strutTo) for (const k of from) {
      const a = [x + k * 0.05, strutAt ?? neck + 0.03, z - 0.02], b = [x + k * strutTo[0], strutTo[1], z + strutTo[2]];
      const joined = (...p) => (Math.hypot(...p.map((v, i) => v - a[i])) < Math.hypot(...p.map((v, i) => v - b[i])) ? upper : 0);
      shell.strut(a, b, thick * (strutAt ? 0.32 : 0.5), "strut", { joint: joined, around: 6 });
    }
    // the scissors behind the leg keep the wheels straight.
    const knee = z + thick * 3.4;
    shell.strut([x, neck + 0.06, z + thick * 0.7], [x, mix(r, neck, 0.55), knee], thick * 0.3, "strut", { joint: upper, around: 5, end: thick * 0.22, far: false });
    shell.strut([x, mix(r, neck, 0.55), knee], [x, r + 0.04, z + thick * 0.6], thick * 0.22, "strut", { joint: (_, y) => (y > mix(r, neck, 0.3) ? upper : lower), around: 5, end: thick * 0.3, far: false });
    if (bogie.length > 1) shell.strut([x, r, z + bogie[0]], [x, r, z + bogie.at(-1)], r * 0.17, "strut", { joint: lower, around: 8 });
    for (const offset of bogie) {
      const axle = joint("wheel", [x, r, z + offset], { parent: lower, r });
      shell.strut([x - inner, r, z + offset], [x + inner, r, z + offset], r * 0.13, "steel", { joint: lower, around: 8 });
      for (const side of [-1, 1]) {
        const wide = outer - inner, at = (w) => [x + side * w, r, z + offset], tyre = { joint: axle, around: 20 };
        shell.turned(at(inner), at(outer), [
          [0.1 * wide, 0.57 * r], [0, 0.7 * r], [0.05 * wide, 0.9 * r], [0.22 * wide, 0.985 * r], [0.5 * wide, r],
          [0.78 * wide, 0.985 * r], [0.95 * wide, 0.9 * r], [wide, 0.7 * r], [0.9 * wide, 0.57 * r],
        ], "rubber", tyre);
        const rim = { ...tyre, wheel: 0.57 * r };
        shell.turned(at(inner), at(outer), [[0.12 * wide, 0.01], [0.12 * wide, 0.57 * r]], "rim", { ...rim, out: [-side, 0, 0] });
        shell.turned(at(inner), at(outer), [[0.9 * wide, 0.57 * r], [0.88 * wide, 0.49 * r], [0.64 * wide, 0.42 * r], [0.62 * wide, 0.19 * r], [0.93 * wide, 0.16 * r], [0.95 * wide, 0.01]], "rim", { ...rim, out: [side, 0, 0] });
      }
    }
    for (const { hinge, along, tall, thin = 0.03, turn, fixed } of doors) {
      // a door hangs from its long edge.
      const which = fixed ? upper : joint("door", hinge, { turn });
      for (const face of [0, 1]) shell.grid([0, 1], [0, 1], (u, v) => [
        hinge[0] + (face ? thin * out : 0) + tall[0] * v, hinge[1] + tall[1] * v, hinge[2] + mix(along[0], along[1], u), u * (along[1] - along[0]), v * Math.hypot(...tall),
      ], (face ? 1 : -1) * out * Math.sign(turn ?? -out) < 0 ? "white" : "strut", { joint: which, out: [face ? out : -out, 0, 0] });
    }
  }

  function gear() {
    const r = spec.radius, nr = spec.noseRadius;
    if (!jet) {
      for (const side of [-1, 1]) {
        const x = side * spec.track;
        leg(x, spec.axle, r, {
          top: 2.3, fold: -1.62, from: [-1, 1], strutTo: [0.26, 2.48, -1.28], strutAt: r + 0.3,
          doors: [-1, 1].map((k) => ({ hinge: [x + k * 0.41, 2.27, spec.axle], along: [-0.92, 0.4], tall: [k * 0.05, -0.48], turn: -k * 1.5 })),
        });
      }
      leg(0, spec.nose, nr, {
        top: 1.05, fold: 1.75, from: [0], strutTo: [0, 1, 0.62],
        doors: [-1, 1].map((k) => ({ hinge: [k * 0.21, 0.85, spec.nose], along: [-0.5, 0.18], tall: [k * 0.12, -0.12], turn: -k * 0.8 })),
      });
      return;
    }
    for (const side of [-1, 1]) {
      const x = side * spec.track, top = rowAt(spec.wing, spec.track)[3] - 0.1;
      leg(x, spec.axle, r, { bogie: spec.bogie, top, fold: "side", from: [side], strutTo: [-0.42 * (top - r), top, 0.1], doors: [{ hinge: [x + side * (r * 0.95), top, spec.axle], along: [-0.55 * r, 0.75 * r], tall: [0, -(top - r) * 0.72], fixed: true }] });
      if (spec.bodyGear) leg(side * spec.bodyGear.track, spec.bodyGear.axle, r, { bogie: spec.bodyGear.bogie, top: spec.center - spec.fuselageRadius + 0.27, fold: -1.57, from: [0], strutTo: [0, spec.center - spec.fuselageRadius + 0.2, 1.4] });
    }
    const top = spec.center - spec.fuselageRadius + 0.27, long = top - nr;
    leg(0, spec.nose, nr, { top, fold: 1.62, from: [0], strutTo: [0, top - 0.05, 0.5 * long], doors: [-1, 1].map((k) => ({ hinge: [k * nr * 1.25, top - 0.26, spec.nose], along: [-1.5 * nr, 1.1 * nr], tall: [0, -0.55 * long], turn: -k * 1.5 })) });
  }

  // small things that you see from beside the aircraft.
  function details() {
    const roof = Math.max(...spec.body.map((row) => row[3])), floor = Math.min(...spec.body.map((row) => row[4]));
    const scale = spec.length / 38.7;
    const blade = (z, y, up, long) => shell.hull([
      [z, 0.012, y, y + 0.03 * up, y - 0.05 * up], [z + 0.3 * long, 0.022, y + 0.5 * up * long, y + 0.8 * up * long, y - 0.05 * up],
      [z + 0.72 * long, 0.018, y + 0.6 * up * long, y + 1.15 * up * long, y - 0.04 * up], [z + long, 0.006, y + 0.6 * up * long, y + 1.1 * up * long, y + 0.2 * up * long],
    ].map(([a, b, c, d, e]) => (up > 0 ? [a, b, c, d, e] : [a, b, c, e, d])), "white", { around: 6, dense: 1 });
    if (jet) {
      for (const z of [-6.8 * scale, 4.4 * scale]) blade(z, roof - 0.02, 1, 0.36);
      blade(-2.5 * scale, floor + 0.02, -1, 0.3);
    } else {
      for (const z of [-9.4, -5.2, 3.2]) blade(z, roof - 0.01, 1, 0.3);
      for (const z of [-9.9, -8.1, -3.4]) blade(z, floor + 0.01, -1, 0.24);
      // the probes that feel the air stand on both sides of the nose.
      for (const side of [-1, 1]) for (const [z, y, x] of [[-14.42, 1.52, 1.02], [-14.2, 1.3, 1.03]]) {
        shell.strut([side * (x - 0.03), y, z], [side * (x + 0.1), y - 0.02, z - 0.02], 0.014, "steel", { around: 5, far: false });
        shell.strut([side * (x + 0.1), y - 0.02, z + 0.02], [side * (x + 0.1), y - 0.02, z - 0.2], 0.013, "steel", { around: 5, end: 0.008, far: false });
      }
      // two flat keels under the tail.
      for (const side of [-1, 1]) for (const up of [-1, 1]) shell.grid(steps(8), steps(2), (u, v) => {
        const z = mix(0.8, 4.44, u), y = mix(1.36, 1.24, u), root = 1.35 * Math.sqrt(Math.max(0, 1 - ((2.04 - y) / 1.35) ** 2)) - 0.04;
        const reach = 0.4 * Math.min(1, u * 1.6) ** 0.8;
        return [side * (root + reach * v), y - reach * v * 0.62 + 0.014 * up * (1 - v), z, z, v * reach];
      }, "white", { out: [side * 0.5 * up, up, 0] });
    }
    const lens = (at, to, radius, finish, lamp) => shell.turned(at, to, [[0, radius], [0.5 * radius, radius * 0.94], [radius, radius * 0.72], [1.42 * radius, 0.002]], finish, { around: 10, lamp });
    lens([0, roof - 0.015, -3.3 * scale], [0, roof + 1, -3.3 * scale], 0.095, "white", 3);
    const [under, at] = spec.bellyBeacon ?? [floor, -1.2 * scale];
    lens([0, under + 0.015, at], [0, under - 1, at], 0.095, "white", 3);
  }

  // a pilot sees only the nose of the body. the rest of it is a section that comes last.
  const around = 48, split = Math.min(4, spec.body.length - 2);
  shell.hull(spec.body, "body", { around, dense: 2, to: split });
  for (const side of [-1, 1]) {
    yield;
    wing(side);
    yield;
    tail(side);
    if (jet) for (const pod of spec.engines ?? [spec.engine]) yield jetEngine(side, pod);
    else propEngine(side);
  }
  fin();
  yield;
  if (spec.fence) fences();
  if (!jet) {
    // the fairing that carries the wing, the ridge ahead of the fin and the body on top of it.
    shell.hull([[-4.0, 0.25, 3.2, 3.36, 2.9], [-3.4, 0.95, 3.2, 3.68, 2.7], [-2.6, 1.3, 3.2, 3.9, 2.6], [0.3, 1.33, 3.2, 3.97, 2.6], [1.3, 1.12, 3.2, 3.78, 2.6], [2.3, 0.3, 3.2, 3.4, 2.9]], "white", { around: 28, square: 2.4, dense: 2 });
    shell.hull([[5.3, 0.02, 3.3, 3.39, 3.2], [7.4, 0.08, 3.3, 3.68, 3.1], [9.4, 0.13, 3.3, 4.1, 3], [11, 0.18, 3.4, 4.6, 3], [11.7, 0.2, 3.6, 4.9, 3]], "white", { around: 14, dense: 2 });
    shell.hull([[12.635, 0.01, 7.9, 7.91, 7.89], [12.72, 0.12, 7.9, 8.04, 7.77], [13.05, 0.24, 7.92, 8.21, 7.62], [13.7, 0.3, 7.94, 8.3, 7.56], [15, 0.27, 7.96, 8.31, 7.62], [15.9, 0.15, 7.99, 8.25, 7.75], [16.415, 0.02, 8.02, 8.09, 7.96]], "trim", { around: 18, dense: 2 });
  } else if (spec.dorsal) {
    const [[y, front]] = spec.fin;
    shell.hull([[front - 3.9, 0.02, y + 0.6, y + 0.78, y + 0.4], [front - 2.2, 0.07, y + 0.6, y + 0.98, y + 0.2], [front - 0.9, 0.12, y + 0.6, y + 1.28, y + 0.2], [front + 0.4, 0.18, y + 0.7, y + 1.75, y + 0.2], [front + 1.8, 0.24, y + 0.9, y + 2.45, y + 0.2]], "white", { around: 14, dense: 2 });
  }
  details();
  yield;
  shell.section("back");
  shell.hull(spec.body, "body", { around, dense: 2, from: split });
  const [end, r, y] = spec.body.at(-1);
  shell.turned([0, y, end], [0, y, end + 1], [[0, r], [0.4 * r, 0.8 * r], [0.4 * r, 0.8 * r], [0.1 * r, 0.7 * r], [0, 0.001]], "soot", { around: 18 });
  shell.section("gear");
  yield;
  gear();
  yield;
  return { joints, ...shell.geometry(["body", "back", "gear"]) };

  // the plates across the wing tips of the a380.
  function fences() {
    const x = spec.span / 2, rows = spec.fence;
    for (const side of [-1, 1]) for (const face of [-1, 1]) shell.grid(steps(rows.length - 1, 0, rows.length - 1), eased(4), (u, t) => {
      const [y, front, back] = rows[Math.round(u)], z = mix(front, back, t);
      // the outside of each fence carries white calligraphy. the flag faces the cabin.
      const share = face > 0 ? (side > 0 ? 1 - t : t) : 1 + t;
      return [side * (x - (face > 0 ? 0 : 0.085)), y, z, z - front, y, 0.008 + 0.492 * share, 0.99 - 0.33 * u];
    }, "fence", { out: [side * face, 0, 0] });
  }
}
