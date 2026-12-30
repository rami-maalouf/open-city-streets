// the buildings facing sterling street and ring road. the roofs, footprints
// and heights still come from the survey, including the recessed entrances.
export function hallWalls({ name, contours, solid, surface, floor, roof }) {
  const wilson = name === "L.R. Wilson Hall", south = name === "South Campus Hall";
  if (!wilson && !south && name !== "Mills Memorial Library") return false;
  const top = roof - floor;
  for (const ring of contours) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const span = a.distanceTo(b);
      if (span < 0.01) continue;
      const dx = (b.x - a.x) / span, dz = (b.y - a.y) / span;
      const p = (u, y, out) => [a.x + u * dx - out * dz, floor + y, a.y + u * dz + out * dx];
      const strip = (h, k, color, out = 0, x = 0, end = span) =>
        solid.face(p(x, h, out), p(end, h, out), p(end, k, out), p(x, k, out), color);
      function windows(material, h, k, levels, pitch) {
        const count = Math.max(1, Math.round(span / pitch));
        surface(material).face(p(0, h, 0), p(span, h, 0), p(span, k, 0), p(0, k, 0), 0xffffff, count, levels);
        return count;
      }
      strip(-3, 0.45, 0x807972);
      if (wilson) {
        // limestone podium, glazed mezzanine and three storeys of metal fins.
        if (span < 2) strip(0.45, 4.2, 0xc9bba3);
        else windows("stone", 0.45, 4.2, 1, 4);
        windows("glass", 4.2, 6.6, 1, 2.4);
        const bays = windows("glass", 6.6, top, 3, 2.8);
        for (let j = 0; j < bays; j++) {
          const start = span * j / bays;
          strip(6.6, top, j % 3 ? 0xe3e1dc : 0xb6bdc1, 0.08, start, start + 0.49 * span / bays);
        }
        for (let j = 0; j <= 3; j++) {
          const h = 6.6 + j * (top - 6.6) / 3;
          strip(h - (j ? 0.18 : 0.55), h + 0.05, 0x424147, 0.12);
        }
      } else if (south) {
        // brick piers step out around the hall beneath a white parapet.
        if (span < 2) strip(0.45, top - 1, 0x865442);
        else windows("brick", 0.45, top - 1, 3, 4.6);
        strip(top - 1, top + 0.18, 0xedece6);
        strip(top - 1.12, top - 1, 0x524844, 0.035);
      } else {
        // mills library has a glass stair tower and dark screens between
        // the concrete piers on its east face.
        const east = a.y < 42339 && b.y < 42339;
        const tower = east && Math.abs((a.x + b.x) / 2 - 42011.2) < 1 && span > 5;
        if (tower) windows("glass", 0.45, top, 5, 1.5);
        else if (span < 2) strip(0.45, top, 0xbdb3a1);
        else {
          const bays = windows("tower", 0.45, top, 5, 3.2);
          if (east && span > 10) {
            for (let j = 0; j < bays; j++)
              strip(1.2, top - 2.1, 0x786757, 0.05, j * span / bays, (j + 0.54) * span / bays);
            for (let y = 1.2; y < top - 2; y += 0.42) strip(y, y + 0.07, 0xbda782, 0.09);
          }
        }
        strip(top - 0.32, top + 0.14, 0xd5d0c1, 0.11);
      }
    }
  }
  return true;
}

// place the doors at the ends of the three mapped approach paths. the
// canopies project above the walk while the jambs stay against the wall.
export function hallEntrances(group, box, panel, height, mac) {
  function doors(title, x, z, angle, width, accent, canopy = 2.6) {
    const y = height(x, z);
    const at = (u, v, h) => [x + u * Math.cos(angle) + v * Math.sin(angle), y + h,
      z - u * Math.sin(angle) + v * Math.cos(angle)];
    const block = (u, v, h, w, d, tall, color) => box(...at(u, v, h), w, tall, d, color, angle);
    block(0, 0.12, -0.22, width, 0.46, 3.82, 0x414853);
    const count = Math.max(4, Math.round(width / 1.25)), bay = (width - 0.4) / count;
    for (let j = 0; j < count; j++) {
      const u = (j + 0.5 - count / 2) * bay;
      block(u, 0.39, 0.12, bay - 0.08, 0.09, 2.44, 0x355063);
      block(u, 0.39, 2.64, bay - 0.08, 0.09, 0.72, 0x7796a3);
      block(u, 0.47, 1.14, bay - 0.08, 0.04, 0.07, 0x9fa7ad);
      block(u + (j % 2 ? -1 : 1) * (bay / 2 - 0.17), 0.5, 0.86, 0.05, 0.09, 0.58, 0xddd9ce);
    }
    for (const side of [-1, 1]) block(side * width / 2, 0.2, -0.25, 0.3, 0.7, 3.72, 0xccc5b4);
    block(0, canopy / 2, 3.42, width + 0.62, canopy + 0.1, 0.24, 0x343e45);
    block(0, canopy, 3.5, width + 0.66, 0.22, 0.78, accent);
    block(0, canopy / 2, -0.15, width, canopy, 0.1, 0xbfb7ab);
    const sign = document.createElement("canvas");
    sign.width = 1024;
    sign.height = 128;
    const c = sign.getContext("2d");
    c.fillStyle = "#" + accent.toString(16).padStart(6, "0");
    c.fillRect(0, 0, 1024, 128);
    c.fillStyle = "#fff";
    c.font = "600 82px system-ui";
    c.textAlign = "center";
    c.fillText(title, 512, 94, 944);
    panel(group, sign, width + 0.56, 0.77, ...at(0, canopy + 0.13, 3.89), angle);
  }
  if (mac) {
    doors("Mills Memorial Library", 42011.1, 42328.2, 3.09, 5.36, 0xb42b5d);
    doors("L.R. Wilson Hall", 42060.4, 42291, -1.54, 7.6, 0x353b41);
  } else {
    const angle = 2.02;
    doors("South Campus Hall", 19061.9, 92467.3, angle, 4.2, 0x282d32, 6.4);
    const y = height(19050, 92476.9);
    for (const [x, z, w, d, h] of [[19047, 92470, 20, 18, 4], [19052, 92468, 2.7, 2.7, 7]]) {
      box(x, y + 11.9, z, w, h, d, 0x905941, angle);
      box(x, y + 11.9 + h, z, w + 0.12, 1, d + 0.12, 0xecece8, angle);
    }
    for (let j = -3; j <= 3; j++) {
      const u = j * 2.1;
      box(19047 + u * Math.cos(angle) + 9 * Math.sin(angle), y + 12.4,
        92470 - u * Math.sin(angle) + 9 * Math.cos(angle), 1.93, 3.1, 0.12, 0x395468, angle);
    }
  }
}
