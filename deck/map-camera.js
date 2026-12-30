// map space is north up. local x increases southward and z westward.
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

export function mapCamera(bounds, repaint, { contain = false } = {}) {
  const [north, east, south, west] = bounds;
  let w = 1,
    h = 1,
    x = 0,
    z = 0,
    scale = 1,
    framed,
    revision = 0;
  const fitScale = ([n, e, s, wz]) => Math.min(Math.max(1, w - 20) / (wz - e), Math.max(1, h - 20) / (s - n));
  // keep the whole region in frame at minimum zoom, even after an off-centre pinch.
  function axis(value, low, high, size) {
    const margin = contain ? Math.min((high - low) / 2, Math.max(0, size - 20) / (2 * scale)) : 0;
    return clamp(value, low + margin, high - margin);
  }
  function center(u, v, s) {
    framed = null;
    scale = clamp(s, fitScale(bounds), 3);
    x = axis(u, north, south, h);
    z = axis(v, east, west, w);
    revision++;
    repaint();
  }
  function fit(area = bounds) {
    const [n, e, s, w] = area;
    center((n + s) / 2, (w + e) / 2, fitScale(area));
  }
  // an area with room around it for the pins, the names and the buttons on the right side. land that is larger than the
  // picture fills it to the edge.
  function frame([n, e, s, wz], land = bounds, { side = 34, right = 78, top = 40, below = 40, most = 1.1 } = {}) {
    const next = clamp(Math.min((w - side - right) / (wz - e || 1), (h - top - below) / (s - n || 1)), fitScale(bounds), most);
    const held = (n, lo, hi, half) => (hi - lo > 2 * half ? clamp(n, lo + half, hi - half) : n);
    center(
      held((n + s) / 2 + (below - top) / 2 / next, land[0], land[2], (h / 2 - 3) / next),
      held((e + wz) / 2 - (right - side) / 2 / next, land[1], land[3], (w / 2 - 3) / next),
      next,
    );
    // keep a selected course in view on rotation until the player pans or zooms.
    framed = () => frame([n, e, s, wz], land, { side, right, top, below, most });
  }
  function point(u, v) {
    return { x: x + (v - h / 2) / scale, z: z - (u - w / 2) / scale };
  }
  // move the world point below the old pinch midpoint to the new midpoint.
  function move(factor, u = w / 2, v = h / 2, du = 0, dv = 0) {
    const anchor = point(u, v);
    const next = clamp(scale * factor, fitScale(bounds), 3);
    center(anchor.x - (v + dv - h / 2) / next, anchor.z + (u + du - w / 2) / next, next);
  }
  return {
    center,
    fit,
    frame,
    move,
    point,
    fitScale,
    get revision() {
      return revision;
    },
    get scale() {
      return scale;
    },
    X: (p) => w / 2 + (z - p) * scale,
    Y: (p) => h / 2 + (p - x) * scale,
    resize(width, height) {
      if (!width || !height || (w === width && h === height)) return;
      const fitted = contain && scale === fitScale(bounds);
      w = width;
      h = height;
      if (framed) framed();
      else if (fitted) fit();
      else center(x, z, scale);
    },
  };
}

export function mapGestures(canvas, { signal, enabled = () => true, move, pick }) {
  const touches = new Map();
  let origin,
    drag = false;
  const position = (event) => {
    const r = canvas.getBoundingClientRect();
    return { u: event.clientX - r.left, v: event.clientY - r.top };
  };
  function release(event) {
    touches.delete(event.pointerId);
    if (!touches.size) canvas.removeAttribute("data-dragging");
  }
  canvas.addEventListener(
    "pointerdown",
    (event) => {
      if (!enabled() || event.button !== 0 || touches.size >= 2) return;
      canvas.setPointerCapture(event.pointerId);
      origin = position(event);
      touches.set(event.pointerId, origin);
      drag = touches.size > 1;
    },
    { signal },
  );
  canvas.addEventListener(
    "pointermove",
    (event) => {
      const prev = touches.get(event.pointerId);
      if (!prev || !enabled()) return;
      const next = position(event);
      if (!drag && Math.hypot(next.u - origin.u, next.v - origin.v) < 5) return;
      drag = true;
      canvas.dataset.dragging = "";
      touches.set(event.pointerId, next);
      const du = next.u - prev.u,
        dv = next.v - prev.v;
      if (touches.size === 1) return move(1, prev.u, prev.v, du, dv);
      const other = [...touches.values()].find((p) => p !== next);
      const distance = (p) => Math.hypot(p.u - other.u, p.v - other.v);
      if (distance(prev) > 1 && distance(next) > 1)
        move(distance(next) / distance(prev), (prev.u + other.u) / 2, (prev.v + other.v) / 2, du / 2, dv / 2);
    },
    { signal },
  );
  canvas.addEventListener(
    "pointerup",
    (event) => {
      if (!touches.has(event.pointerId)) return;
      const { u, v } = position(event);
      release(event);
      if (!drag && enabled() && Math.hypot(u - origin.u, v - origin.v) < 5) pick(u, v, event);
    },
    { signal },
  );
  for (const type of ["pointercancel", "lostpointercapture"])
    canvas.addEventListener(type, release, { signal });
  canvas.addEventListener(
    "wheel",
    (event) => {
      if (!enabled()) return;
      event.preventDefault();
      event.stopPropagation();
      const { u, v } = position(event);
      const pixels =
        event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1);
      move(Math.exp(clamp(-pixels * (event.ctrlKey ? 0.012 : 0.0035), -1.3, 1.3)), u, v);
    },
    { signal, passive: false },
  );
}

// preview the precise car position above the road, even at high magnification.
export function drawRoadPin(ctx, x, y, valid = true) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = valid ? "#83f4d1" : "#ffc18c";
  ctx.strokeStyle = "#071727";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-3, -5, -12, -13, -12, -20);
  ctx.arc(0, -20, 12, Math.PI, 2 * Math.PI);
  ctx.bezierCurveTo(12, -13, 3, -5, 0, 0);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -20, 4.5, 0, 2 * Math.PI);
  ctx.fillStyle = "#102436";
  ctx.fill();
  ctx.restore();
}
