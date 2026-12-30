import { paintCell } from "./town-map.js";
import { approaches } from "./gardiner.js";
import { place } from "./location.js";
// local x is south, local z is west. every view of the map faces north.
import { eventColor } from "./events.js";
import { flightChart } from "./flight-deck.js";
import { shortName as abbreviate } from "./route.js";
import { ground } from "./map-streets.js";
import { say } from "./words.js";
const landmarks = place.landmarks ?? [
  [-209, -357, "CN Tower"],
  [-92, -192, "Rogers Centre"],
  [-53.11, -1179.74, "Island ferry"],
  ...approaches.map(({ x, z, name }) => [x, z, name]),
  ...place.sights.map((site) =>
    site.skyline ? [...site.facade, site.label ?? site.title, site] : [site.road.x, site.road.z, site.label ?? site.title],
  ),
  [-3020.84, 183.1, "ROM"],
  [-897.44, -1640.67, "St. Lawrence"],
];
// the financial district fits into a few blocks. reserve its individual
// labels for street zoom or a selected place, keeping the city overview clear.
const overview = landmarks.filter(([, , , site]) => !site);

// horizontal metres in the corner map and the driver's gps. keep low-speed
// manoeuvres steady, then ease into a wider view between 10 and 150 km/h.
function drivingSpan(speed) {
  const t = Math.max(0, Math.min(1, (Math.abs(speed) * 3.6 - 10) / 140));
  return 180 + 480 * t * t * (3 - 2 * t);
}

// metres from the middle of a street that still count as on it.
const beside = 32;

// life has the streets around the player, see deck/life.js, and town those of the whole city.
export function navigation(button, { bounds, life, town }, { signal, schedule } = {}) {
  const [north, east, south, west] = bounds;
  const width = west - east,
    height = south - north;
  function street(pose) {
    if (place.regionMap && pose.street && (pose.x < north || pose.x > south || pose.z < east || pose.z > west))
      return pose.street;
    if (pose.carriageway && !place.regional)
      return place.regionMap?.directions[pose.carriageway - 1] ?? approaches[pose.carriageway - 1].name;
    const { x: px, z: pz } = pose;
    let best = beside ** 2,
      label = place.district;
    for (const { streets, names } of life.over(px - beside, pz - beside, px + beside, pz + beside)) {
      if (!streets) continue;
      const { x, z, start, box, name } = streets;
      for (let i = 0; i < streets.count; i++) {
        const k = i * 4;
        if (px < box[k] - beside || pz < box[k + 1] - beside || px > box[k + 2] + beside || pz > box[k + 3] + beside) continue;
        for (let n = start[i] + 1; n < start[i + 1]; n++) {
          const dx = x[n] - x[n - 1], dz = z[n] - z[n - 1];
          const t = Math.max(0, Math.min(1, ((px - x[n - 1]) * dx + (pz - z[n - 1]) * dz) / (dx * dx + dz * dz || 1)));
          const d = (x[n - 1] + t * dx - px) ** 2 + (z[n - 1] + t * dz - pz) ** 2;
          if (d >= best) continue;
          best = d;
          label = abbreviate(names[name[i]]);
        }
      }
    }
    return label;
  }
  const canvas = button.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const address = button.querySelector(".street");
  let last;
  let opened = false;
  let transform;
  // the live hud changes throughout a frame. measuring its layout here for
  // every map draw forces a full style update during the driving loop.
  let w, h;
  if (signal) {
    const size = new ResizeObserver(([{ contentRect }]) => {
      w = Math.round(contentRect.width);
      h = Math.round(contentRect.height);
      schedule();
    });
    size.observe(canvas);
    signal.addEventListener("abort", () => size.disconnect(), { once: true });
  }
  const targets = [],
    pins = [];
  let flyer;
  // the corner of the screen shows the streets that are here anyway.
  function around({ X, Y, scale, w, h }, { x, z }) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(X(west), Y(north), width * scale, height * scale);
    ctx.clip();
    ctx.fillStyle = ground;
    ctx.fillRect(0, 0, w, h);
    const u = h / 2 / scale, v = w / 2 / scale;
    for (const cell of life.over(x - u, z - v, x + u, z + v)) paintCell(ctx, cell, X, Y, scale);
    ctx.restore();
  }
  function draw(pose, nav, dt, pin, craft) {
    const full = button.getAttribute("aria-expanded") === "true";
    if (last?.full !== full || !signal) {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
    }
    if (!w || !h) return false;
    // what only the open map and a plane need leaves with them.
    if (opened && !full) town.close();
    opened = full;

    const explorer = full ? draw.explorer : null;
    const camera = explorer?.camera;
    // bring a newly selected tower into view even on an already panned map.
    // subsequent drags and pinch gestures keep their own centre.
    if (camera && nav.sight?.skyline && nav.sight !== last?.sight) {
      camera.center(...nav.sight.facade, Math.max(0.8, camera.scale));
    }
    const mapTarget = nav.sight?.road ?? nav.mapTarget;
    if (camera && place.regionMap && mapTarget && mapTarget !== last?.mapTarget) {
      const { x, z } = mapTarget;
      if (camera.scale < 0.09 || camera.X(z) < 40 || camera.Y(x) < 40 || camera.X(z) > w - 40 || camera.Y(x) > h - 40)
        camera.center(x, z, nav.sight ? 0.4 : 0.17);
    }
    const regionalRoute = (place.regionMap ? draw.explorer : explorer)?.route;
    const revision = (place.regionMap ? draw.explorer : explorer)?.revision;
    const target = full ? width : pose.walking ? 118 : drivingSpan(pose.speed);
    let span = target;
    if (!full && !pose.walking && last && !last.full && !last.walking && pose.ticks >= last.ticks) {
      // widen promptly under power and keep the next turn in view while braking.
      const rate = target > last.span ? 3.6 : 2.4;
      span += (last.span - target) * Math.exp(-rate * dt);
      if (Math.abs(span - target) < 0.3) span = target;
    }
    const zooming = span !== target;
    const streets = full ? town.version : life.version;
    if (
      last &&
      last.span === span &&
      last.streets === streets &&
      last.revision === revision &&
      last.regionalRoute === regionalRoute &&
      last.route === nav.route &&
      last.pins === nav.pins &&
      last.sight === nav.sight &&
      last.pin === pin &&
      last.craft === craft &&
      last.selected === nav.selected &&
      last.mapTarget === mapTarget &&
      !nav.rivals &&
      !last.rivals &&
      last.gate === nav.next &&
      w === last.w &&
      h === last.h &&
      full === last.full &&
      pose.walking === last.walking &&
      Math.hypot(pose.x - last.x, pose.z - last.z) < 0.15 &&
      Math.abs(pose.heading - last.heading) < 0.01
    )
      return zooming;
    last = {
      ...pose,
      span,
      streets,
      revision,
      regionalRoute,
      w,
      h,
      full,
      route: nav.route,
      gate: nav.next,
      pins: nav.pins,
      sight: nav.sight,
      selected: nav.selected,
      mapTarget,
      rivals: nav.rivals,
      pin,
      craft,
    };
    if (full && nav.selected) {
      const route = nav.selected.route;
      nav = { ...nav, route, along: 0, goal: route.at(route.length), next: null };
    }
    say(address, street(pose));
    const dpr = Math.min(2, devicePixelRatio);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const scale = camera?.scale ?? (full ? Math.min((w - 20) / width, (h - 20) / height) : w / span);
    const detail = !camera || scale >= (place.regionMap ? 0.075 : camera.fitScale(bounds) * 0.58);
    const left = camera ? camera.X(west) : full ? (w - width * scale) / 2 : w / 2 - (west - pose.z) * scale;
    const top = camera ? camera.Y(north) : full ? (h - height * scale) / 2 : h / 2 - (pose.x - north) * scale;
    transform = { left, top, scale };
    const X = (z) => left + (west - z) * scale,
      Y = (x) => top + (x - north) * scale;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#0a111c";
    ctx.fillRect(0, 0, w, h);
    const viewport = { X, Y, scale, w, h, dpr };
    const overlaps = left < w && top < h && X(east) > 0 && Y(south) > 0;
    const beyond = left >= -1 || top >= -1 || X(east) <= w + 1 || Y(south) <= h + 1;
    const reserved = explorer?.base(ctx, viewport, detail) ?? [];
    if (!explorer && place.regionMap && beyond) draw.explorer?.mini(ctx, { ...viewport, mini: true });
    if (detail && overlaps) {
      if (full) town.paint(ctx, viewport);
      else around(viewport, pose);
      place.regionMap?.drawExpressways(ctx, viewport);
      if (!place.regionMap && beyond) {
        ctx.strokeStyle = "#eebd80";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(left, top, width * scale, height * scale);
        ctx.setLineDash([]);
      }
    }
    ctx.lineJoin = "round";
    ctx.textAlign = "center";
    if (regionalRoute && (!detail || !nav.selected)) {
      ctx.beginPath();
      const { points, index } = regionalRoute;
      const end = full ? points.length : Math.min(points.length, index + 180);
      for (let i = full ? 0 : Math.max(0, index - 50); i < end; i++) {
        const [x, z] = points[i];
        ctx.lineTo(X(z), Y(x));
      }
      ctx.strokeStyle = "#071a2c";
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.strokeStyle = "#6affd5";
      ctx.lineWidth = 4;
      ctx.stroke();
    } else if (nav.route && (detail || place.regionMap)) {
      const { points, lengths } = nav.route;
      ctx.lineJoin = ctx.lineCap = "round";
      ctx.beginPath();
      const [ax, az] = nav.route.at(nav.along);
      ctx.moveTo(X(az), Y(ax));
      for (let j = 1; j < points.length; j++) {
        if (lengths[j] < nav.along) continue;
        ctx.lineTo(X(points[j][1]), Y(points[j][0]));
        if (!full && lengths[j] - nav.along > Math.max(450, span)) break;
      }
      ctx.strokeStyle = "#0d3344";
      ctx.lineWidth = full ? 6 : 5;
      ctx.stroke();
      ctx.strokeStyle = full && nav.selected ? eventColor(nav.selected) : "#61f3da";
      ctx.lineWidth = full ? 3.5 : 3;
      ctx.stroke();
      for (const goal of detail ? [nav.goal, nav.next] : []) {
        if (!goal) continue;
        ctx.fillStyle = goal === nav.goal ? "#ffc053" : "#49dfc8";
        ctx.beginPath();
        ctx.arc(X(goal[1]), Y(goal[0]), 5, 0, 2 * Math.PI);
        ctx.fill();
        ctx.strokeStyle = "#fcfefa";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    function labelAt(text, x, y, colour) {
      ctx.fillStyle = colour;
      ctx.strokeStyle = "#0b1726";
      ctx.lineWidth = 3;
      ctx.strokeText(text, x, y);
      ctx.fillText(text, x, y);
    }
    const sight = full && nav.sight;
    const markers = sight || scale >= 0.5 ? landmarks : overview;
    // what the open map shows shares its place with nothing: the player, the buttons, the pins and every name.
    const taken = [];
    const take = (u, v, half, up, down) => taken.push([u - half, v - up, u + half, v + down]);
    const clear = (u, v, half, up, down) =>
      !taken.some(([l, t, r, b]) => u + half > l && u - half < r && v + down > t && v - up < b);
    if (full) {
      take(X(pose.z), Y(pose.x), 15, 15, 15);
      if (explorer) {
        if (h < 275) take(w - 83, 30, 83, 30, 33);
        else take(w - 32, 96, 32, 96, 96);
      }
      for (const { start, end, y } of reserved) take((start + end) / 2, y, (end - start) / 2, 11, 11);
      if (nav.goal && detail && nav.route) take(X(nav.goal[1]), Y(nav.goal[0]), 8, 8, 8);
    }
    // names and pins stay on the drawn land.
    const from = Math.max(6, left), to = Math.min(w - 6, left + width * scale);
    const high = Math.max(4, top), low = Math.min(h - 6, top + height * scale);
    placePins();
    const spots = markers.filter(([x, z, , site]) => {
      if (!detail || X(z) < 0 || X(z) > w || Y(x) < 0 || Y(x) > h) return false;
      return !sight || (site ? site === sight : x === sight.road.x && z === sight.road.z);
    });
    if (full) for (const [x, z] of spots) take(X(z), Y(x), 4, 4, 4);
    targets.length = 0;
    const nameless = [];
    for (const [x, z, title, site] of spots) {
      const u = X(z), v = Y(x);
      if (sight) {
        ctx.beginPath();
        ctx.arc(u, v, 10, 0, Math.PI * 2);
        ctx.fillStyle = "#ffcf7955";
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#ffcf79";
        ctx.stroke();
      }
      const dot = () => {
        if (pins.some((p) => Math.hypot(p.px - u, p.py - v) < p.radius + 3)) return;
        ctx.beginPath();
        ctx.arc(u, v, 3, 0, Math.PI * 2);
        ctx.fillStyle = "#ffcf79";
        ctx.fill();
      };
      if (!full) {
        dot();
        continue;
      }
      ctx.font = w < 480 ? "600 11px system-ui" : "600 12px system-ui";
      const half = ctx.measureText(title).width / 2;
      const inside = (n) => Math.max(from + half, Math.min(to - half, n));
      // above, below, right, left, and then one line farther away.
      const around = sight
        ? [[u, v - 19], [u, v + 26]]
        : [[u, v - 10], [u, v + 17], [u + half + 9, v + 4], [u - half - 9, v + 4], [u, v - 26], [u, v + 33]];
      const spot = around.find(([a, b]) => b - 9 >= high && b + 3 <= low && clear(inside(a), b, half + 3, 11, 4)) ?? (sight && around[0]);
      dot();
      // on a small map a place without room for its name keeps its dot, and the dot answers a tap.
      if (!spot) {
        nameless.push({ px: u, py: v + 4, half: 6, x, z, title, site });
        continue;
      }
      const px = inside(spot[0]), py = spot[1];
      take(px, py, half + 3, 11, 4);
      targets.push({ px, py, half, x, z, title, site });
      labelAt(title, px, py, "#ffdc97");
    }
    // a name wins a tap over a dot beside it.
    targets.push(...nameless);
    if (full && detail && overlaps && (scale > 0.5 || (w > 490 && h > 390))) {
      ctx.font = "500 12px system-ui";
      const visible = (s) => X(s.z) > 30 && X(s.z) < w - 30 && Y(s.x) > 18 && Y(s.x) < h - 18;
      const names = new Map((place.streets ?? []).map((name) => [name, []]));
      // close to the ground every street has its name.
      if (camera && scale > 0.5) {
        for (const { streets, names: list } of town.over(X, Y, scale, w, h)) {
          const { x, z, start, name, count = 0 } = streets ?? {};
          for (let i = 0; i < count; i++) {
            const label = abbreviate(list[name[i]]);
            if (!label) continue;
            if (!names.has(label)) names.set(label, []);
            for (let n = start[i] + 1; n < start[i + 1]; n++) {
              const s = { x: x[n - 1], z: z[n - 1], dx: x[n] - x[n - 1], dz: z[n] - z[n - 1] };
              if (visible(s)) names.get(label).push({ ...s, square: s.dx ** 2 + s.dz ** 2 });
            }
          }
        }
      }
      // the names of two streets keep their distance.
      const written = [];
      for (const [name, near] of names) {
        const road = near.length ? near : (town.labels.get(name) ?? []).filter(visible);
        if (!road.length) continue;
        const half = ctx.measureText(name).width / 2;
        road.sort((a, b) => b.square - a.square);
        for (const { x, z, dz, dx } of road) {
          const px = X(z + dz * 0.5),
            py = Y(x + dx * 0.5);
          if (
            px - half < from ||
            px + half > to ||
            py - 11 < high ||
            py + 4 > low ||
            written.some(([u, v]) => Math.abs(px - u) < 105 && Math.abs(py - v) < 32) ||
            !clear(px, py, half + 4, 12, 5)
          )
            continue;
          written.push([px, py]);
          take(px, py, half + 4, 12, 5);
          labelAt(name, px, py, "#e1ebf4");
          break;
        }
      }
    }

    function placePins() {
      pins.length = 0;
      const discs = [];
      for (const course of (full ? nav.pins : nav.events) || []) {
        const i = nav.events.indexOf(course);
        const { x, z } = course.grid;
        const u = X(z),
          v = Y(x),
          selected = nav.selected === course;
        const color = eventColor(course);
        if (!full) {
          if (nav.rivals || u < 0 || u > w || v < 0 || v > h || Math.hypot(u - w / 2, v - h / 2) < 14) continue;
          circle(u, v, 4, color);
          continue;
        }
        if (!detail || u < 0 || u > w || v < 0 || v > h) continue;
        const radius = w < 500 ? 10 : 13;
        // the nearest free place, so that a pin leaves its start only when another one stands there.
        // a crowd without a free place keeps its pins on their starts.
        let px = u,
          py = v,
          free = false;
        search: for (let d = 0; d <= 84; d += 7) {
          for (let a = 0; a < 16; a++) {
            const angle = (a * Math.PI) / 8;
            px = u + Math.cos(angle) * d;
            py = v + Math.sin(angle) * d;
            if (px < Math.max(from, radius + 3) || py < Math.max(high, radius + 3) || px > Math.min(to, w - radius - 3) || py > Math.min(low, h - radius - 3)) continue;
            if (clear(px, py, radius + 2, radius + 2, radius + 2)) {
              free = true;
              break search;
            }
          }
        }
        if (!free) [px, py] = [u, v];
        take(px, py, radius + 3, radius + 3, radius + 3);
        pins.push({ px, py, radius, event: course });
        ctx.save();
        if (nav.selected && !selected) ctx.globalAlpha = 0.47;
        if (Math.hypot(px - u, py - v) > radius) {
          ctx.beginPath();
          ctx.moveTo(u, v);
          ctx.lineTo(px, py);
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.5;
          ctx.stroke();
          circle(u, v, 3, color);
          take(u, v, 4, 4, 4);
        }
        ctx.restore();
        discs.push(() => {
          ctx.save();
          if (nav.selected && !selected) ctx.globalAlpha = 0.47;
          if (selected) circle(px, py, radius + 3, "#fff");
          circle(px, py, radius, color);
          ctx.fillStyle = "#092035";
          ctx.font = "bold " + (w < 500 ? 10 : 12) + "px system-ui";
          ctx.fillText(String(i + 1).padStart(2, "0"), px, py + 4);
          ctx.restore();
        });
      }
      // the numbers come last, so that the start of one race never covers the number of another.
      for (const disc of discs) disc();
    }
    function circle(x, y, r, color) {
      ctx.fillStyle = color;
      ctx.strokeStyle = "#071320";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    for (const rival of nav.rivals || []) circle(X(rival.z), Y(rival.x), 4.5, rival.color);
    if (pin) {
      // a call from outside the corner map waits at its edge.
      const u = X(pin.z) - w / 2,
        v = Y(pin.x) - h / 2,
        far = full ? 1 : Math.max(1, Math.abs(u) / (w / 2 - 10), Math.abs(v) / (h / 2 - 10));
      circle(w / 2 + u / far, h / 2 + v / far, full ? 8 : 6, "#ffb02e");
    }
    if (craft) drawCraft(craft, full);
    if (pose.walking) {
      const px = X(pose.carZ),
        py = Y(pose.carX);
      ctx.strokeStyle = "#ffdc97";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(X(pose.z), Y(pose.x));
      ctx.lineTo(px, py);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#ffdc97";
      ctx.beginPath();
      ctx.arc(px, py, 6, 0, Math.PI * 2);
      ctx.fill();
      if (Math.hypot(px - X(pose.z), py - Y(pose.x)) > 24) {
        ctx.font = "600 12px system-ui";
        labelAt("Car", px, py - 10, "#ffdc97");
      }
    }
    ctx.save();
    ctx.translate(X(pose.z), Y(pose.x));
    ctx.rotate(pose.heading);
    ctx.beginPath();
    ctx.moveTo(11, 0);
    ctx.lineTo(-8, -8);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#051321";
    ctx.stroke();
    ctx.fillStyle = "#6dffe0";
    ctx.fill();
    ctx.restore();
    if (explorer) {
      ctx.font = "bold 11px system-ui";
      explorer.paint(ctx, viewport);
    } else {
      // draw north as a path. resolving a system font here also forces style calculation.
      ctx.beginPath();
      ctx.moveTo(w - 20, 18.2);
      ctx.lineTo(w - 20, 11.8);
      ctx.lineTo(w - 14, 18.2);
      ctx.lineTo(w - 14, 11.8);
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = "#0b1726";
      ctx.stroke();
      ctx.lineWidth = 1.7;
      ctx.strokeStyle = "#fff";
      ctx.stroke();
    }
    return zooming;
  }
  // the scheduled aircraft, or the way to it at the edge of the map.
  function drawCraft({ x, z, heading, name }, full) {
    const { left, top, scale } = transform, inset = full ? 30 : 12;
    const u = Math.min(w - inset, Math.max(inset, left + (west - z) * scale)), v = Math.min(h - inset, Math.max(inset, top + (x - north) * scale));
    flyer = { u, v };
    ctx.save();
    ctx.translate(u, v);
    ctx.rotate(heading);
    ctx.scale(full ? 1.15 : 0.8, full ? 1.15 : 0.8);
    ctx.beginPath();
    // the nose, the wing and the tail, as from above.
    for (const [a, b] of [[12, 0], [9, 2], [3, 2], [-1, 12], [-4, 12], [-3, 2], [-8, 1.6], [-10, 5], [-12, 5], [-11, 0], [-12, -5], [-10, -5], [-8, -1.6], [-3, -2], [-4, -12], [-1, -12], [3, -2], [9, -2]]) ctx.lineTo(a, b);
    ctx.closePath();
    ctx.lineJoin = "round";
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = "#071320";
    ctx.stroke();
    ctx.fillStyle = "#8bd8ff";
    ctx.fill();
    ctx.restore();
    if (!full) return;
    ctx.save();
    ctx.font = "600 12px system-ui";
    ctx.textAlign = u > w - 90 ? "right" : u < 90 ? "left" : "center";
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#071320";
    const y = v > h - 60 ? v - 22 : v + 30;
    ctx.strokeText(name, u, y);
    ctx.fillStyle = "#c9ecff";
    ctx.fillText(name, u, y);
    ctx.restore();
  }
  draw.location = (cx, cy) => {
    if (!transform) return null;
    const { left, top, scale } = transform;
    const rect = canvas.getBoundingClientRect();
    if (last?.craft && flyer && Math.hypot(cx - rect.left - flyer.u, cy - rect.top - flyer.v) < 26) return { craft: true };
    for (const { px, py, radius, event } of pins)
      if (Math.hypot(cx - rect.left - px, cy - rect.top - py) <= radius + 2) return { event };
    for (const { px, py, half, x, z, title, site } of targets) {
      const dx = cx - rect.left,
        dy = cy - rect.top;
      if (
        (Math.abs(dx - px) < half + 2 && Math.abs(dy - py + 4) < 8) ||
        Math.hypot(dx - left - (west - z) * scale, dy - top - (x - north) * scale) < 6
      )
        return site ? { point: [site.road.x, site.road.z], name: site.title, site } : { point: [x, z], name: title };
    }
    const x = (cy - rect.top - top) / scale + north,
      z = west - (cx - rect.left - left) / scale;
    if (x < north || x > south || z < east || z > west) return null;
    return { point: [x, z], name: "Waypoint" };
  };
  let chart;
  // the map of a flight is drawn before it begins.
  draw.chart = (region, pictures) => { chart = flightChart(button, town, region, pictures); };
  draw.releaseChart = () => { chart = null; };
  draw.flight = (p) => {
    const fromGround = Boolean(last);
    last = null;
    opened = true;
    chart(p, fromGround, draw.explorer);
  };
  return draw;
}
