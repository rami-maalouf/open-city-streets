// one wooden house of the hills. a lot's local positive z points toward the street: u goes to the
// right of somebody who looks at the front, v up from its sill and q out to the street.
// the shell is the large shape. the parts are the carpentry that only somebody close by can see.
const white = 0xffffff, step = 0xd8d0c2, wood = 0x7a5a40;
const bodies = [
  0xc4d0c2, 0xe9dcc6, 0xd9b99a, 0xe8e5dc, 0xeccf98, 0x8fa5b5, 0xa9c6c0, 0xb87b62, 0xe3dfca, 0x9fb09a, 0xe6c3b4,
  0xc5c1bd, 0x6f8794, 0xe0d2bc, 0x8b9aa3, 0xf3ebd9, 0xc3b8d2, 0xe2b866, 0x7f9c97, 0xd8a08e, 0x6d706f,
];
const trims = [0xfbf6ea, 0xf4efe0, 0xfffaf0, 0xeae6da];
const accents = [0x465461, 0x4e6265, 0x74463f, 0x394847, 0x8d7c5a];
// the ground floor is plaster, scored like blocks of stone. null stands for the colour of the house.
const foots = [0xc4beb2, null, 0xddd7c9, 0xa39e95, null, 0xcfc0a8, 0xe6dfd4];
const roofs = [0x544e50, 0x8f8b84, 0x6d6560, 0xb4b0a8];
// the row on steiner street from its lower end, after a photograph: boards, trim, accent, stairs.
const ladies = [
  [0x9fb08e, 0xe9ead9, 0x56664a, 0xa5ab98],
  [0xa9ab96, 0xdfddcd, 0x4e5a48, 0xb4b1a4],
  [0xbdbba2, 0xebe8d8, 0x66704f, 0xc9c6b6],
  [0xeee0b4, 0xf7f1de, 0xb04a3a, 0xa33c34],
  [0xd3d7e2, 0xf2f2f5, 0x8f97b4, 0xb9c4da],
  [0xc9dfe6, 0xf1f5f6, 0x7d9fb2, 0xa9cbd8],
  [0xb3a692, 0xf3f0ea, 0xb8904a, 0xb7a893],
];
const BOARDS = 1, BLOCKS = 2, GARAGE = 3, DOOR = 4, WINDOW = 8, SCALES = 16;

// open tells how many metres of the left and the right wall stand free, from the front, and whether a street passes there.
export function house(shell, parts, height, lot, near, open) {
  const [x, z, width, depth, h, angle, sister, area, setback] = lot;
  const c = Math.cos(angle), s = Math.sin(angle), w = width / 2;
  const fx = x - (s * depth) / 2, fz = z + (c * depth) / 2, y = height(fx, fz) + 0.33;
  const at = (u, v, q) => [fx + c * u - s * q, y + v, fz + s * u + c * q];
  const ground = (u, q = 0) => height(fx + c * u - s * q, fz + s * u + c * q) + 0.21 - y;
  const seed = Math.abs(Math.round(x * 41 + z * 129));
  const pick = (list, k) => list[Math.floor(seed / k) % list.length];

  const [body, trim, accent, stairs] = ladies[sister - 1] ?? [pick(bodies, 1), pick(trims, 7), pick(accents, 3)];
  const foot = (!sister && pick(foots, 5)) || body, roof = pick(roofs, 11), blocks = seed % 3 ? BLOCKS : BOARDS;
  const gabled = !!sister || (width < 10 && [seed % 6 === 1, seed % 4 !== 0, seed % 6 === 1, seed % 3 === 0][area]);
  const floors = sister ? 2 : Math.max(2, Math.round((h - 2.65) / 3.15));
  const top = sister ? 9.4 : gabled ? h - 1.8 : h, base = sister ? 2.73 : 2.52, pitch = (top - base) / floors;
  const low = Math.min(-2, height(x + (s * depth) / 2, z - (c * depth) / 2) - y - 3.3, ground(-w) - 0.5, ground(w) - 0.5);
  const over = gabled ? (sister || width > 6 ? 1.02 : 0.45) : 0, peak = top + (sister ? 3.5 : w * 0.9);

  // a wall in plan, from left to right for somebody who stands outside of it.
  function wall([u0, q0], [u1, q1]) {
    const long = Math.hypot(u1 - u0, q1 - q0), du = (u1 - u0) / long, dq = (q1 - q0) / long;
    const spot = (t, v, out) => at(u0 + du * t - dq * out, v, q0 + dq * t + du * out);
    const put = (face, a, b, v0, v1, out, tint, slot, shade, light) =>
      face(spot(a, v0, out), spot(b, v0, out), spot(b, v1, out), spot(a, v1, out), tint, slot, shade, light);
    const box = (face, a, b, v0, v1, from, to, tint) => {
      put(face, a, b, v0, v1, to, tint);
      face(spot(a, v0, from), spot(a, v0, to), spot(a, v1, to), spot(a, v1, from), tint);
      face(spot(b, v0, to), spot(b, v0, from), spot(b, v1, from), spot(b, v1, to), tint);
      // nobody sees the top of what is high above the street, or the underside of what is low.
      if (v1 < 3.6) face(spot(a, v1, to), spot(b, v1, to), spot(b, v1, from), spot(a, v1, from), tint);
      if (v0 > 1.2) face(spot(a, v0, from), spot(b, v0, from), spot(b, v0, to), spot(a, v0, to), tint, 0, 0.5, 0.5);
    };
    // an opening goes back into the house, and gets darker where less of the sky comes in.
    const recess = (a, b, v0, v1, deep, tint, slot) => {
      shell(spot(a, v0, 0), spot(a, v0, -deep), spot(a, v1, -deep), spot(a, v1, 0), trim, 0, 0.75, 0.45);
      shell(spot(b, v0, -deep), spot(b, v0, 0), spot(b, v1, 0), spot(b, v1, -deep), trim, 0, 0.75, 0.45);
      shell(spot(a, v1, -deep), spot(b, v1, -deep), spot(b, v1, 0), spot(a, v1, 0), trim, 0, 0.25, 0.5);
      put(shell, a, b, v0, v1, -deep, tint, slot, 0.85, 0.4);
    };
    return { long, spot, put, box, recess };
  }
  const front = wall([-w, 0], [w, 0]), back = wall([w, -depth], [-w, -depth]);
  const sides = [wall([-w, -depth], [-w, 0]), wall([w, 0], [w, -depth])];

  // the roof, and the walls that are the same from near and far.
  back.put(shell, 0, width, low, top, 0, body, BOARDS);
  for (const on of sides) {
    on.put(shell, 0, depth, low, base, 0, foot, blocks);
    on.put(shell, 0, depth, base, top, 0, body, BOARDS);
  }
  if (gabled) {
    const ridge = at(0, peak, over + 0.3), rear = at(0, peak, -depth);
    shell(at(-w, top, over), at(w, top, over), at(0, peak, over), at(0, peak, over), body, SCALES);
    shell(at(w, top, -depth), at(-w, top, -depth), rear, rear, body, BOARDS);
    for (const k of [-1, 1]) {
      const eave = k * (w + 0.2), drop = top - ((peak - top) * 0.2) / w;
      shell(at(eave, drop, over + 0.3), at(eave, drop, -depth), rear, ridge, roofs[sister ? 0 : (seed >> 2) % 3], BLOCKS);
    }
    shell(at(-w, top, 0), at(w, top, 0), at(w, top, over), at(-w, top, over), trim, 0, 0.3, 0.5);
  } else shell(at(-w, top, 0), at(w, top, 0), at(w, top, -depth), at(-w, top, -depth), roof);

  const glass = (n) => WINDOW + ((seed + 64 + Math.round(n)) % 8);
  if (!near) {
    front.put(shell, 0, width, low, base, 0, foot, blocks);
    front.put(shell, 0, width, base, top, 0, body, BOARDS);
    front.put(shell, 0, width, top - 0.5, top, 0.1, trim);
    front.put(shell, w - 1.2, w + 1.2, 0, 2.2, 0.06, white, GARAGE);
    for (let i = 0; i < floors; i++)
      for (let t = 1; t < width - 0.45; t += 2.5)
        front.put(shell, t - 0.68, t + 0.68, base + i * pitch + 0.6, base + (i + 1) * pitch - 0.5, 0.06, white, glass(i + t * 2));
    return;
  }

  // a window with its casing. close by, the sill and the head stand out.
  function sash(on, t, span, v0, v1, n) {
    const r = span / 2;
    on.put(shell, t - r - 0.11, t + r + 0.11, v0 - 0.05, v1 + 0.11, 0.03, trim);
    on.put(shell, t - r, t + r, v0, v1, 0.06, white, glass(n));
    on.box(parts, t - r - 0.17, t + r + 0.17, v0 - 0.14, v0 - 0.03, 0, 0.17, trim);
    on.box(parts, t - r - 0.19, t + r + 0.19, v1 + 0.09, v1 + 0.23, 0, 0.2, trim);
  }
  const storey = (k) => [base + k * pitch + 0.8, base + (k + 1) * pitch - 0.52];

  // on a steep street the door stands at the upper end and the garage at the lower one. a deep
  // garden has room for stairs up to the first floor, elsewhere the door is a step above the pavement.
  const slope = ground(w) - ground(-w), side = sister ? -1 : Math.abs(slope) > 0.6 ? Math.sign(slope) : seed % 2 ? 1 : -1;
  const wide = width > 11, yard = setback - 4.4;
  const door = wide ? 0 : side * (w - 1.15), path = ground(door), stoop = yard > 2.4 && base - path > 1.3;
  const sill = stoop ? base : Math.max(path + 0.06, Math.min(path + 0.4, base - 2.5)), head = sill + 2.52;
  const cars = [];
  for (const k of wide ? [-1, 1] : [-side]) {
    const r = Math.min(1.45, wide ? w * 0.28 : w - 1.95), u = k * (w - 0.55 - r);
    const slab = [ground(u - r), ground(u + r)];
    if (r > 1.05) cars.push([w + u - r, w + u + r, Math.min(...slab) - 0.06, Math.min(base - 0.3, Math.max(...slab) + 2.2)]);
  }
  const holes = [[w + door - 0.72, w + door + 0.72, sill, head], ...cars].sort((a, b) => a[0] - b[0]);
  function solid(v0, v1, tint, slot) {
    let from = 0;
    for (const [a, b, bottom, lintel] of holes) {
      const lower = Math.max(v0, bottom), upper = Math.min(v1, lintel);
      if (upper <= lower) continue;
      front.put(shell, from, a, v0, v1, 0, tint, slot);
      if (lower > v0) front.put(shell, a, b, v0, lower, 0, tint, slot);
      if (upper < v1) front.put(shell, a, b, upper, v1, 0, tint, slot);
      from = b;
    }
    front.put(shell, from, width, v0, v1, 0, tint, slot);
  }
  solid(low, base, foot, blocks);
  solid(base, top, body, BOARDS);
  front.box(shell, 0, width, base - 0.2, base + 0.06, 0, 0.13, trim);

  const [a, b] = [w + door - 0.72, w + door + 0.72];
  front.recess(a, b, sill, head, 0.95, trim);
  front.put(shell, a + 0.16, b - 0.16, sill, sill + 2.08, -0.92, white, DOOR + (seed % 4), 0.9, 0.6);
  front.put(shell, a + 0.16, b - 0.16, sill + 2.14, head - 0.06, -0.92, white, glass(3), 0.6, 0.5);
  shell(at(door - 0.72, sill, 0), at(door + 0.72, sill, 0), at(door + 0.72, sill, -0.95), at(door - 0.72, sill, -0.95), step, 0, 1, 0.6);
  for (const [t0, t1] of [[a - 0.2, a], [b, b + 0.2]]) front.box(parts, t0, t1, sill, head, 0, 0.1, trim);
  front.box(shell, a - 0.26, b + 0.26, head, head + 0.24, 0, 0.26, trim);
  for (const [t0, t1, bottom, lintel] of cars) {
    front.recess(t0, t1, bottom, lintel, 0.4, pick([white, trim, wood, body, white], 13), GARAGE);
    front.put(shell, t0 - 0.13, t1 + 0.13, lintel, lintel + 0.17, 0.05, trim);
    for (const t of [t0 - 0.13, t1]) front.put(shell, t, t + 0.13, bottom, lintel, 0.05, trim);
    // a street that falls away leaves room for a low window above the garage.
    if (base - lintel > 1.25) for (const t of [t0 + 0.7, t1 - 0.7]) sash(front, t, 0.8, lintel + 0.35, base - 0.45, t);
  }
  // the pier between them has a window with a grille, or the door to the garden.
  const gap = wide ? null : side > 0 ? [cars[0]?.[1] ?? 0.4, a] : [b, cars[0]?.[0] ?? width - 0.4];
  if (gap && gap[1] - gap[0] > 1.6 && !stoop) {
    const t = (gap[0] + gap[1]) / 2, floor = ground(t - w);
    if (seed % 3) sash(front, t, 0.85, floor + 1.05, Math.min(base - 0.5, floor + 2), 5);
    else front.put(shell, t - 0.45, t + 0.45, floor, Math.min(base - 0.3, floor + 2.05), 0.04, white, DOOR + ((seed + 1) % 4));
  }

  // the bay, a stack of windows on three faces that stands on a corbel.
  const r = Math.max(0.9, Math.min(1.85, wide ? w * 0.36 : (width - 2.6) / 2));
  const bays = (wide ? [-1, 1] : [-side]).map((k) => k * (w - r - (wide ? 0.5 : 0.3)));
  const outline = [];
  for (const u of bays) {
    const inner = r * 0.62, plan = [[u - r, 0], [u - inner, 0.95], [u + inner, 0.95], [u + r, 0]];
    outline.push(...plan);
    for (let j = 0; j < 3; j++) {
      const on = wall(plan[j], plan[j + 1]), edge = j === 1 ? 0.13 : 0.09;
      const [p, q] = [plan[j], plan[j + 1]], under = ([a, b]) => at(u + (a - u) * 0.72, base - 0.42, b * 0.15);
      shell(under(p), under(q), at(q[0], base + 0.12, q[1]), at(p[0], base + 0.12, p[1]), trim, 0, 0.45, 0.8);
      for (let k = 0; k < floors; k++) {
        const v = base + k * pitch, [v0, v1] = storey(k);
        on.put(shell, 0, on.long, v + 0.12, v + pitch, 0, trim);
        on.put(shell, edge, on.long - edge, v + 0.24, v0 - 0.12, 0.02, sister ? accent : body);
        if (sister) on.put(shell, edge + 0.09, on.long - edge - 0.09, v + 0.33, v0 - 0.21, 0.035, trim);
        // the middle is wide enough for a pair.
        const panes = on.long > 1.9 ? 2 : 1, each = (on.long - edge * (panes + 1)) / panes;
        for (let i = 0; i < panes; i++) {
          const t = edge + i * (each + edge);
          on.put(shell, t, t + each, v0, v1, 0.04, white, glass(j + k * 3 + i));
        }
        on.box(parts, 0, on.long, v0 - 0.11, v0 - 0.02, 0, 0.11, trim);
        on.box(parts, 0, on.long, v1 + 0.08, v1 + 0.22, 0, 0.15, trim);
        on.put(parts, 0, on.long, v1 + 0.24, v1 + 0.34, 0.02, accent);
      }
    }
    shell(...plan.map(([a, b]) => at(a, top, b)), roof);
  }
  // single windows above the door and between two bays.
  const singles = wide ? (w > 6.8 ? [-2.1, 0, 2.1] : [0]) : [door];
  for (const u of singles)
    for (let k = 0; k < floors; k++) {
      const [v0, v1] = storey(k);
      if (Math.abs(u - door) > 1.5 || head + 0.3 < v0) sash(front, w + u, wide && w <= 6.8 ? 1.6 : 1.15, v0, v1, k * 5 + u);
    }
  for (const t of [0, width - 0.17]) front.put(shell, t, t + 0.17, base, top, 0.035, trim);

  // a ledge on brackets follows the bays. under a gable it runs straight.
  function ledge(plan, brackets) {
    for (let j = 1; j < plan.length; j++) {
      const on = wall(plan[j - 1], plan[j]);
      on.put(shell, 0, on.long, top - 0.62, top, 0.045, trim);
      on.put(shell, 0, on.long, top - 0.2, top - 0.12, 0.06, accent);
      on.box(shell, -0.14, on.long + 0.14, top - 0.12, top + 0.1, 0, brackets, trim);
      const many = Math.max(1, Math.round(on.long / 0.62));
      for (let i = 0; i < many; i++) {
        const t = ((i + 0.5) * on.long) / many;
        on.box(parts, t - 0.06, t + 0.06, top - 0.58, top - 0.12, 0.04, brackets * 0.72, trim);
      }
    }
  }
  if (!gabled) ledge([[-w, 0], ...outline, [w, 0]], 0.52);
  else {
    ledge([[-w, over], [w, over]], 0.3);
    for (const k of [-1, 1]) {
      // the boards along the edge of the roof, one before the other.
      for (const [out, wideness, drop, tint] of [[0.31, 0.34, 0, trim], [0.34, 0.1, 0.12, accent]]) {
        const eave = k * (w + 0.2), foot = top - ((peak - top) * 0.2) / w - drop;
        shell(at(eave, foot - wideness, over + out), at(0, peak - drop - wideness, over + out), at(0, peak - drop, over + out), at(eave, foot, over + out), tint);
      }
      // the corner of the gable hangs over and rests on a scroll of wood.
      const t = w + k * (w - 0.16);
      front.box(shell, t - 0.09, t + 0.09, top - 1.25, top - 0.6, 0, over * 0.45, trim);
      front.box(shell, t - 0.09, t + 0.09, top - 0.62, top - 0.3, 0, over, trim);
      if (sister) front.box(parts, t - 0.05, t + 0.05, top, top + 0.75, over + 0.05, over + 0.15, trim);
    }
    const gable = wall([-w, over], [w, over]), rise = Math.min(1.35, (peak - top) * 0.42);
    front.box(parts, w - 0.05, w + 0.05, peak - 0.1, peak + 0.85, over + 0.2, over + 0.3, trim);
    for (const k of [-1, 1]) sash(gable, w + k * 0.4, 0.62, top + 0.42, top + 0.42 + rise, k + 9);
    gable.box(parts, w - 1, w + 1, top + 0.66 + rise, top + 0.78 + rise, 0, 0.26, trim);
    if (sister % 3 === 1 || seed % 5 === 0)
      for (const k of [-1, 1]) {
        const tip = gable.spot(w + k * 0.98, top + 0.3 + (peak - top) * 0.52, 0.03);
        shell(gable.spot(w + k * 0.98, top + 0.26, 0.03), gable.spot(w + k * (w - 0.85), top + 0.26, 0.03), tip, tip, accent);
      }
  }

  // the way in: stairs between solid sides up to a porch on columns, or one step.
  const shelf = (a, b, v, q0, q1, tint, shade, light) => shell(at(a, v, q1), at(b, v, q1), at(b, v, q0), at(a, v, q0), tint, 0, shade, light);
  if (!stoop) {
    if (sill - path > 0.12) front.box(shell, a - 0.1, b + 0.1, path - 0.3, sill - 0.17, 0, 0.34, step);
  } else {
    const porch = 0.95, rise = sill - ground(door, porch + 2.4), many = Math.round(rise / 0.18), run = Math.min(yard + 0.2, porch + many * 0.28) - porch;
    front.box(shell, a - 0.2, b + 0.2, low + 1, sill, 0, porch, step);
    shell(at(door - 0.72, sill - rise, porch + run), at(door + 0.72, sill - rise, porch + run), at(door + 0.72, sill - 0.1, porch), at(door - 0.72, sill - 0.1, porch), step, 0, 0.8, 0.8);
    for (let i = 0; i < many; i++) {
      const v = sill - (i + 1) * (rise / many), q = porch + (i * run) / many, out = q + run / many;
      const [l, m] = [door - 0.72, door + 0.72], up = v + rise / many;
      parts(at(l, v, q), at(m, v, q), at(m, up, q), at(l, up, q), step, 0, 0.6, 0.75);
      parts(at(l, v, out), at(m, v, out), at(m, v, q), at(l, v, q), step);
    }
    for (const k of [-1, 1]) {
      const u = door + k * 0.82, tall = 0.82, end = porch + run, out = [u - 0.1, u + 0.1];
      for (const e of out) shell(at(e, low + 1, porch), at(e, low + 1, end), at(e, sill - rise + tall, end), at(e, sill + tall, porch), stairs ?? foot, 0, 0.8, 1);
      shell(at(out[0], sill - rise + tall, end), at(out[1], sill - rise + tall, end), at(out[1], sill + tall, porch), at(out[0], sill + tall, porch), trim);
      wall([out[0] - 0.05, end], [out[1] + 0.05, end]).box(shell, 0, 0.3, sill - rise - 0.3, sill - rise + tall + 0.2, -0.3, 0, trim);
      // the columns, and what they carry.
      front.box(shell, w + u - 0.09, w + u + 0.09, sill, sill + 2.55, porch - 0.2, porch - 0.02, trim);
      front.box(parts, w + u - 0.14, w + u + 0.14, sill + 2.33, sill + 2.55, porch - 0.25, porch + 0.03, trim);
    }
    front.box(shell, a - 0.24, b + 0.24, sill + 2.55, sill + 2.95, 0, porch + 0.06, trim);
    front.put(shell, a - 0.18, b + 0.18, sill + 2.67, sill + 2.77, porch + 0.075, accent);
    if (seed % 2 && sister !== 6) {
      const roofline = sill + 2.95, tip = roofline + 0.62;
      for (const q of [porch + 0.1, 0]) shell(at(door - 1, roofline, q), at(door + 1, roofline, q), at(door, tip, q), at(door, tip, q), body, SCALES);
      for (const k of [-1, 1]) shell(at(door + k * 1.08, roofline, porch + 0.2), at(door + k * 1.08, roofline, 0), at(door, tip + 0.06, 0), at(door, tip + 0.06, porch + 0.2), trim);
    } else {
      // a balcony on the porch.
      const floor = sill + 2.95;
      for (const v of [floor + 0.08, floor + 0.66]) front.box(shell, a - 0.2, b + 0.2, v, v + 0.09, porch - 0.12, porch, trim);
      for (let i = 0; i <= 10; i++) front.box(parts, a - 0.18 + i * 0.178, a - 0.12 + i * 0.178, floor + 0.17, floor + 0.66, porch - 0.09, porch - 0.03, trim);
      for (const k of [-1, 1]) front.box(shell, w + door + k * 0.85 - 0.07, w + door + k * 0.85 + 0.07, floor, floor + 0.95, porch - 0.13, porch + 0.01, trim);
    }
  }

  // the garden in front: a drive to the garage, and earth between low walls beside it.
  const reach = Math.max(1.3, setback - 3.1), pave = (u, q) => at(u, ground(u, q), q);
  for (const [q0, q1, tint] of [[0, 0.46, 0x827a6f], [0.46, reach, 0xa39888]]) shell(pave(-w, q0), pave(w, q0), pave(w, q1), pave(-w, q1), tint);

  // a free side has windows too. beside a street it has a ground floor with garages.
  for (const [k, on] of sides.entries()) {
    const { free, street } = open[k];
    if (free < 3) continue;
    const every = street ? 2.9 : 3.7, many = Math.floor((free - 1) / every), first = (free - (many - 1) * every) / 2;
    for (let j = 0; j < many; j++) {
      const away = first + j * every, t = k ? away : depth - away;
      for (let i = 0; i < floors; i++) sash(on, t, street ? 1.2 : 0.95, ...storey(i), i * 3 + j + k);
      const floor = Math.min(ground(k ? w : -w, -away - 1.2), ground(k ? w : -w, -away + 1.2)), room = base - floor;
      if (street && room > 2.3 && (j + seed) % 3 === 1) {
        const lintel = Math.min(floor + 2.25, base - 0.3);
        on.put(shell, t - 1.33, t + 1.33, floor - 0.1, lintel + 0.15, 0.03, trim);
        on.put(shell, t - 1.2, t + 1.2, floor - 0.1, lintel, 0.06, pick([white, trim, wood, body], 13), GARAGE, 1, 0.6);
      } else if (room > 1.9 && (street || (j + seed) % 2)) sash(on, t, 1, floor + 1, Math.min(base - 0.45, floor + 2.1), j);
    }
    on.put(shell, 0, depth, top - 0.45, top, 0.06, trim);
    on.box(shell, 0, depth, base - 0.2, base + 0.06, 0, 0.1, trim);
    for (const t of [0, depth - 0.17]) on.put(shell, t, t + 0.17, base, top, 0.035, trim);
    if (!gabled) on.box(shell, 0, depth, top - 0.12, top + 0.1, 0, 0.32, trim);
  }
}
