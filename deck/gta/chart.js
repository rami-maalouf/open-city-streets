// stable anchors on the mapped carriageways while the survey is loading.
const shields = [
  ["401", 18757, 53952],
  ["401", -21996, -25819],
  ["401", -30723, -67489],
  ["QEW", 24102, 26905],
  ["QEW", 46435, 21661],
  ["400", -57230, 20225],
  ["404", -37576, 113],
  ["407", -15204, 13718],
  ["407", -30695, -23529],
  ["403", 10428, 25275],
  ["403", 39457, 40660],
  ["6", 21575, 58190],
  ["8", 22750, 85645],
  ["410", -12656, 32373],
  ["427", -3491, 15312],
];

// use the same signs as the 3d roads when the fixed overview anchors fall
// outside the window. reserve these spaces before drawing the street names.
export function chartMarks(c, { X, Y, scale, pins, w, h }, signs) {
  const marks = [];
  function place(id, x, y, width, lake = false) {
    const start = x - width / 2, end = start + width;
    if (start < 8 || end > labelLimit(w, h, y) || y < 18 || y > h - 37 || (start < 35 && y < 42)) return false;
    if (pins.some((p) => Math.abs(p.y - y) < 24 && start < p.end + 6 && end > p.start - 6)) return false;
    if (marks.some((m) => Math.hypot(m.x - x, m.y - y) < (m.id === id ? 245 : 72))) return false;
    marks.push({ id, x, y, width, start, end, lake });
    return true;
  }
  c.save();
  if (scale < 0.053) {
    c.font = "italic 13px Georgia,serif";
    const title = w < 500 ? "Lake Ontario" : "L a k e   O n t a r i o";
    const width = c.measureText(title).width + 8;
    for (const [x, z] of [[19000, -30300], [28000, -43000], [25000, -16000], [12600, -12000], [8260, -5200]])
      if (place(title, X(z), Y(x), width, true)) break;
  }
  c.font = "bold 10px system-ui";
  function shield([id, u, v]) {
    const x = X(v), y = Y(u);
    if (x < 0 || x > w || y < 0 || y > h) return;
    place(id, x, y, Math.ceil(c.measureText(id).width) + 10);
  }
  for (const anchor of shields) shield(anchor);
  if (signs && scale >= 0.006) for (const sign of signs) shield(sign);
  c.restore();
  return marks;
}

export function chartLabels(c, marks) {
  c.save();
  c.textAlign = "center";
  c.textBaseline = "middle";
  for (const { id, x, y, width, lake } of marks) {
    if (lake) {
      c.fillStyle = "#a9d3de";
      c.font = "italic 13px Georgia,serif";
      c.fillText(id, x, y);
      continue;
    }
    c.font = "bold 10px system-ui";
    c.beginPath();
    c.roundRect(x - width / 2, y - 8, width, 16, 4);
    c.lineWidth = 1.2;
    c.strokeStyle = "#102134";
    c.fillStyle = id === "QEW" ? "#ffdc88" : "#e0e7ea";
    c.fill();
    c.stroke();
    c.fillStyle = "#152639";
    c.fillText(id, x, y + 0.4);
  }
  c.restore();
}

// in short windows the zoom buttons run horizontally across the top.
function labelLimit(w, h, y) {
  if (h < 275) return w - (y < 63 ? 166 : 7);
  return w - (y < 192 ? 64 : 7);
}

// reserve labels before laying down street names and highway shields. the same
// rectangles are the hit targets, even when the text falls left of its dot.
export function destinations(ctx, { X, Y, w, h, scale, pins = [] }, places, selected, player, short, detail) {
  const hits = [];
  const px = X(player.z), py = Y(player.x);
  ctx.save();
  ctx.font = "600 12px system-ui";
  const candidates = selected ? [selected, ...places.filter((pin) => pin !== selected)] : places;
  for (const pin of candidates) {
    const active = pin === selected;
    if (detail && !active && short[pin.name] === "Toronto") continue;
    const x = X(pin.z), y = Y(pin.x);
    const limit = labelLimit(w, h, y);
    if (x < 6 || x > limit || y < 16 || y > h - 30) continue;
    const full = w < 500 && scale >= 0.08 && !short[pin.name] ? pin.name.split(" · ").pop() : pin.name;
    const label = (scale < 0.012 && short[pin.name]) || full;
    if (hits.some((mark) => mark.label === label)) continue;
    const length = ctx.measureText(label).width;
    const here = Math.hypot(px - x, py - y) < 16;
    const gap = here ? 18 : 11;
    const sides = [x + gap, x - gap - length];
    // leave the denser west side of the lake free on small screens.
    if (short[pin.name] && scale < 0.012 && (w >= 500 || label !== "Toronto")) sides.reverse();
    const tx = sides.find((left) => {
      if (left < 6 || left + length > limit || (left < 38 && y < 42)) return false;
      if (Math.abs(py - y) < 18 && px > left - 15 && px < left + length + 15) return false;
      const start = Math.min(x - 6, left - 4), end = Math.max(x + 6, left + length + 4);
      if (pins.some((mark) => Math.abs(y - mark.y) < 19 && start < mark.end && end > mark.start)) return false;
      return !hits.some((mark) => Math.abs(y - mark.y) < (w < 500 ? 19 : 23) && start < mark.end && end > mark.start);
    });
    if (tx == null) continue;
    hits.push({ pin, x, y, tx, active, here, label, start: Math.min(x - 6, tx - 4), end: Math.max(x + 6, tx + length + 4) });
  }
  ctx.restore();
  return hits;
}

export function drawDestinations(ctx, { w, h, scale }, hits, credit) {
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.font = "600 12px system-ui";
  ctx.strokeStyle = "#07131f";
  ctx.lineJoin = "round";
  function label(text, x, y, width = w) {
    ctx.lineWidth = 4;
    ctx.strokeText(text, x, y, width);
    ctx.fillText(text, x, y, width);
  }
  for (const { x, y, tx, active, here, label: name } of hits) {
    ctx.fillStyle = active ? "#78ffda" : "#fff3dc";
    if (!here) {
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, active ? 6 : 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    label(name, tx, y);
  }
  const step = 10 ** Math.floor(Math.log10(82 / scale));
  const units = step * (5 * step * scale < 82 ? 5 : 2 * step * scale < 82 ? 2 : 1);
  ctx.fillStyle = "#f3f8ff";
  ctx.font = "bold 11px system-ui";
  label("N", 14, 19);
  label(units >= 1000 ? units / 1000 + " km" : units + " m", 14, h - 21);
  ctx.fillRect(14, h - 12, units * scale, 2);
  ctx.textAlign = "right";
  ctx.font = "500 10px system-ui";
  const room = w - Math.max(48, units * scale) - 36;
  if (room > 0) label(credit, w - 12, h - 14, room);
  ctx.restore();
}
