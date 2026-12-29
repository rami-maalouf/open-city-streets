// follow the actual shoreline and islands at street zoom. the coarse colour
// texture alone puts a blurred strip of land over the water along the quays.
export function shoreline(coast) {
  const lake = new Path2D();
  for (const ring of coast) {
    lake.moveTo(-ring[1], ring[0]);
    for (let i = 2; i < ring.length; i += 2) lake.lineTo(-ring[i + 1], ring[i]);
    lake.closePath();
  }
  return (ctx, x, z, scale) => {
    ctx.save();
    ctx.globalCompositeOperation = "destination-over";
    ctx.setTransform(scale, 0, 0, scale, z * scale, -x * scale);
    ctx.fillStyle = "#174968";
    ctx.fill(lake, "evenodd");
    ctx.restore();
  };
}

// centres of highway shields on the mapped carriageways, in world metres.
// leave the signs off the street map and keep town names legible at every zoom.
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

export function chartLabels(c, { X, Y, scale, pins, w, h }) {
  if (!pins || scale >= 0.052) return;
  c.save();
  c.textAlign = "center";
  c.textBaseline = "middle";
  const occupied = [...pins];
  function fits(x, y, width) {
    const start = x - width / 2,
      end = start + width;
    if (start < 7 || end > labelLimit(w, h, y) || y < 16 || y > h - 37) return false;
    if (occupied.some((p) => Math.abs(p.y - y) < 24 && start < p.end + 6 && end > p.start - 6)) return false;
    occupied.push({ start, end, y });
    return true;
  }
  const x = X(-30300),
    y = Y(19000);
  if (fits(x, y, 125)) {
    c.fillStyle = "#a9d3de";
    c.font = "italic 13px Georgia,serif";
    c.fillText("L a k e   O n t a r i o", x, y);
  }
  c.font = "bold 10px system-ui";
  for (const [id, u, v] of shields) {
    const x = X(v),
      y = Y(u),
      width = id === "QEW" ? 34 : id.length === 1 ? 18 : 27;
    if (!fits(x, y, width)) continue;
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
export function destinations(ctx, { X, Y, w, h, scale }, places, selected, player, short, detail) {
  const hits = [];
  const px = X(player.z), py = Y(player.x);
  ctx.save();
  ctx.font = "600 12px system-ui";
  for (const pin of selected ? [selected, ...places] : places) {
    const active = pin === selected;
    if (active && hits.length) continue;
    if (detail && !active && short[pin.name] === "Toronto") continue;
    const x = X(pin.z), y = Y(pin.x);
    const limit = labelLimit(w, h, y);
    if (x < 6 || x > limit || y < 16 || y > h - 30) continue;
    const label = (scale < 0.012 && short[pin.name]) || pin.name;
    const length = ctx.measureText(label).width;
    const here = Math.hypot(px - x, py - y) < 16;
    const gap = here ? 18 : 11;
    const sides = [x + gap, x - gap - length];
    if (short[pin.name] && scale < 0.012) sides.reverse();
    const tx = sides.find((left) => {
      if (left < 6 || left + length > limit || (left < 38 && y < 42)) return false;
      if (Math.abs(py - y) < 18 && px > left - 15 && px < left + length + 15) return false;
      const start = Math.min(x - 6, left - 4), end = Math.max(x + 6, left + length + 4);
      return !hits.some((mark) => Math.abs(y - mark.y) < 23 && start < mark.end && end > mark.start);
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
  function label(text, x, y) {
    ctx.lineWidth = 4;
    ctx.strokeText(text, x, y);
    ctx.fillText(text, x, y);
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
  if (w > ctx.measureText(credit).width + 106) label(credit, w - 12, h - 14);
  ctx.restore();
}
