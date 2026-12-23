// a lot's local positive z points toward the street. anchor at the front sill
// so adjacent doors step down the hill and each foundation reaches the ground.
const colors = [
  0xb7c6b8, 0xe8d4b9, 0xd4b297, 0xe4e0d6, 0xe8c99d, 0x96abb9, 0xacc3be, 0xb87962, 0xddd8bf, 0x9cabad,
  0xf1ded3, 0xb9b4b1, 0xdac9b0, 0x8896a1, 0xf1e7d0,
];
const row = [
  [0xc5b5a3, 0x574238],
  [0xb5c88f, 0x46564c],
  [0xeadca1, 0x933f35],
  [0xd8b8b3, 0x735047],
  [0xb5c7dd, 0x3b5972],
  [0xa5c5c8, 0x4d6c75],
  [0xe7c070, 0x8a4434],
];
// the ground floor is plaster, scored like blocks of stone. null stands for the colour of the house.
const foots = [0xb9b2a5, null, 0xd9d2c4, 0x9a958c, null, 0xc9b79c, 0xe3ddd0];
const white = 0xffffff,
  roof = 0x544e50;

export function house({ face }, height, lot, detailed) {
  const [x, z, width, depth, h, angle, sister, area, setback] = lot;
  const c = Math.cos(angle),
    s = Math.sin(angle),
    w = width / 2;
  const fx = x - (s * depth) / 2,
    fz = z + (c * depth) / 2;
  const y = height(fx, fz) + 0.33;
  const at = (u, v, q = 0) => [fx + c * u - s * q, y + v, fz + s * u + c * q];
  const seed = Math.abs(Math.round(x * 41 + z * 129));
  const [clapboard, accent] = sister
    ? row[sister - 1]
    : [colors[seed % colors.length], [0x465461, 0x4e6265, 0x663f39, 0x394847][seed % 4]];
  const trim = seed % 7 === 0 && !sister ? 0xc7c2b7 : 0xfff4de;
  const stone = foots[seed % foots.length] ?? clapboard;
  const gable = !!sister || (area === 1 && width < 10 && seed % 4 !== 0) || (seed % 6 === 1 && width < 10);
  const floors = sister ? 2 : Math.max(2, Math.round((h - 2.65) / 3.15));
  const top = sister ? 9.4 : gable ? h - 1.8 : h;
  const base = sister ? 2.73 : 2.52;
  const pitch = (top - base) / floors;
  const bottom = Math.min(-2, height(x + (s * depth) / 2, z - (c * depth) / 2) - y - 3.3);
  function panel(left, right, a, b, q, tint, slot = 0) {
    face(at(left, a, q), at(right, a, q), at(right, b, q), at(left, b, q), tint, slot);
  }
  function side(u, left, right, a, b, tint, slot = 0) {
    face(at(u, a, left), at(u, a, right), at(u, b, right), at(u, b, left), tint, slot);
  }
  function cap(a, b, v, back, front, tint) {
    face(at(a, v, front), at(b, v, front), at(b, v, back), at(a, v, back), tint);
  }
  function rail(a, b, u, v, q, thick, tint) {
    face(at(a, u, q), at(b, v, q), at(b, v + thick, q), at(a, u + thick, q), tint);
  }
  panel(-w, w, bottom, base, 0, stone, 2);
  panel(-w, w, base, top, 0, clapboard, 1);
  panel(w, -w, bottom, top, -depth, clapboard, 1);
  for (const sign of [-1, 1]) {
    side(w * sign, 0, -depth, bottom, base, stone, 2);
    side(w * sign, 0, -depth, base, top, clapboard, 1);
  }
  if (!gable) cap(-w, w, top, -depth, 0, roof);
  else {
    const peak = top + (sister ? 3.36 : w * 0.73);
    const apex = at(0, peak);
    face(at(-w, top), at(w, top), apex, apex, clapboard, 1);
    const back = at(0, peak, -depth);
    face(at(w, top, -depth), at(-w, top, -depth), back, back, clapboard);
    for (const sign of [-1, 1]) {
      const edge = (w + 0.16) * sign;
      face(at(edge, top, 0.44), at(edge, top, -depth), back, at(0, peak, 0.44), roof, 2);
      if (detailed) {
        rail(edge, 0, top - 0.05, peak - 0.05, 0.46, 0.2, trim);
        rail(sign * (w - 0.1), 0, top - 0.12, peak - 0.27, 0.08, 0.09, accent);
        rail(sign * w, 0, top - 0.26, peak - 0.62, 0.06, 0.12, trim);
      }
    }
    if (detailed) {
      panel(-0.14, 0.14, peak - 0.5, peak + 0.54, 0.51, trim);
      panel(-0.76, 0.76, top + 0.19, top + 1.76, 0.16, trim);
      panel(-0.56, 0.56, top + 0.29, top + 1.6, 0.18, white, 10 + (seed % 5));
      panel(-0.8, 0.8, top + 1.57, top + 1.7, 0.19, accent);
      if (sister === 3)
        for (const k of [-1, 1])
          face(
            at(k * 0.81, top + 0.35, 0.14),
            at(k * (w - 0.7), top + 0.35, 0.14),
            at(k * 0.81, top + 1.74, 0.14),
            at(k * 0.81, top + 1.74, 0.14),
            accent,
          );
    }
  }
  if (!detailed) {
    for (let i = 0; i < floors; i++)
      for (let u = -w + 1; u < w - 0.45; u += 2.5)
        panel(
          u - 0.68,
          u + 0.68,
          base + i * pitch + 0.32,
          base + (i + 1) * pitch - 0.24,
          0.05,
          white,
          8 + ((i + seed) % 8),
        );
    return;
  }
  // carry the garage threshold to the sidewalk. darker strips at the foot
  // of the wall anchor the entrances on steep cross-slopes.
  const apron = (u, q) => {
    const [a, , b] = at(u, 0, q);
    return [a, height(a, b) + 0.21, b];
  };
  const apronEnd = Math.max(1.3, setback - 3.1);
  for (const [a, b, color] of [
    [0, 0.46, 0x756c61],
    [0.46, apronEnd, 0xa39888],
  ]) {
    face(apron(-w, a), apron(w, a), apron(w, b), apron(-w, b), color);
  }
  // stepped stone plinth, timber garage and a recessed entrance.
  const doorOnRight = sister ? (sister < 3 ? 1 : -1) : seed % 2 ? 1 : -1;
  const door = doorOnRight * (w - 1.05),
    garage = -doorOnRight * 0.9;
  const half = Math.min(1.89, w - 1.02);
  panel(garage - half, garage + half, -0.12, 2.3, 0.07, trim, 3);
  panel(door - 0.77, door + 0.77, 0.84, 3.52, 0.05, trim);
  panel(door - 0.64, door + 0.64, 1, 3.36, 0.08, white, 4 + (seed % 4));
  panel(-w, w, base - 0.24, base, 0.03, accent);
  panel(-w, w, base, base + 0.13, 0.045, trim);
  for (let i = 0; i < 6; i++) {
    const q = 1.83 - i * 0.27,
      v = (i + 1) / 6;
    panel(door - 0.76, door + 0.76, v - 0.38, v, q, stone);
    cap(door - 0.76, door + 0.76, v, q - 0.28, q, 0xe0d8c9);
  }
  for (const sign of [-1, 1]) {
    const u = door + sign * 0.78;
    side(u, 0, 1.89, -0.26, 0.48, stone);
    face(at(u, 0.48, 1.89), at(u, 0.48, 0), at(u, 1.35, 0), at(u, 0.68, 1.89), sister ? accent : trim);
    panel(u - 0.08, u + 0.08, 0, 0.91, 1.86, trim);
    const edge = sign * w;
    panel(edge - 0.095, edge + 0.095, base, top, 0.04, trim);
    // side windows are visible from cross streets and on stepped lots.
    for (let j = 0; j < Math.min(4, Math.floor(depth / 3)); j++)
      for (let i = 0; i < floors; i++)
        side(
          edge + sign * 0.025,
          -1.2 - j * 3,
          -2.37 - j * 3,
          base + i * pitch + 0.64,
          base + (i + 1) * pitch - 0.46,
          white,
          8 + ((i + j + seed) % 8),
        );
  }
  function window(u, level, span, offset, id) {
    const half = span * 0.5;
    const foot = base + level * pitch + 0.45,
      crown = base + (level + 1) * pitch - 0.36;
    panel(u - half, u + half, foot, crown, offset, white, 8 + ((id + level + seed) % 8));
    panel(u - half - 0.065, u + half + 0.065, foot - 0.11, foot, offset + 0.04, trim);
    panel(u - half - 0.09, u + half + 0.09, crown, crown + 0.13, offset + 0.04, trim);
  }
  const bays = width > 11 ? 2 : 1;
  const r = Math.min(1.88, w * 0.5);
  for (let i = 0; i < bays; i++) {
    const u = bays === 2 ? (i ? 1 : -1) * w * 0.53 : -doorOnRight * w * 0.38;
    const inner = r * 0.63;
    const points = [
      [u - r, 0.07],
      [u - inner, 0.98],
      [u + inner, 0.98],
      [u + r, 0.07],
    ];
    const rim = (v) => face(...points.map(([a, q]) => at(a, v, q)), trim);
    rim(base);
    rim(top);
    for (let j = 0; j < 3; j++) {
      const [a, p] = points[j],
        [b, q] = points[j + 1];
      const band = (low, high, col, slot = 0, extra = 0, pad = 0) => {
        const dx = (b - a) * pad,
          dz = (q - p) * pad;
        face(
          at(a + dx, low, p + dz + extra),
          at(b - dx, low, q - dz + extra),
          at(b - dx, high, q - dz + extra),
          at(a + dx, high, p + dz + extra),
          col,
          slot,
        );
      };
      for (let k = 0; k < floors; k++) {
        const v = base + pitch * k;
        band(v, v + 0.17, trim);
        band(v + 0.17, v + 0.48, clapboard);
        band(v + 0.48, v + pitch - 0.4, trim);
        band(v + 0.48, v + pitch - 0.4, white, 8 + ((seed + j + k) % 8), 0.027, 0.066);
        band(v + pitch - 0.4, v + pitch - 0.22, accent);
        band(v + pitch - 0.22, v + pitch, trim);
        if (sister) {
          band(v + 0.18, v + 0.38, accent, 0, 0.025, 0.14);
          band(v + 0.21, v + 0.35, trim, 0, 0.04, 0.17);
        }
      }
    }
  }
  for (let k = 0; k < floors; k++) {
    if (bays === 1) window(door, k, 1.28, 0.15, k);
    else window(0, k, 1.65, 0.16, k);
    if (k > 0) panel(-w, w, base + k * pitch - 0.1, base + k * pitch + 0.06, 0.09, trim);
  }
  // cornice, fascia and dentils. the ledge projects over the upper bay.
  cap(-w - 0.09, w + 0.09, top - 0.22, 0, 1.1, accent);
  cap(-w - 0.09, w + 0.09, top, 0.0, 1.1, trim);
  panel(-w - 0.09, w + 0.09, top - 0.21, top, 1.1, trim);
  panel(-w - 0.09, w + 0.09, top - 0.3, top - 0.2, 1.09, accent);
  if (sister || seed % 4 === 0)
    for (let u = -w + 0.17; u < w; u += 0.39) panel(u - 0.072, u + 0.072, top - 0.43, top - 0.22, 1.08, trim);
}
