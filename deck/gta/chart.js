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
    if (start < 7 || end > w - (y < 212 ? 62 : 7) || y < 16 || y > h - 37) return false;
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
