import * as T from "./three.js";
import { place } from "./location.js";
import { timeText } from "./clock.js";

const tau = Math.PI * 2;
export const cabinColours = { sedan: "#8bf6ed", trail: "#ffbd76", gt: "#ff644b" };
const modelBadges = { sedan: "M3", trail: "AMG G 63", gt: "911 GT3" };
const red = "#ff5345";
const white = "#f0f8ff";

function canvas(width, height) {
  const img = document.createElement("canvas");
  img.width = width;
  img.height = height;
  return img.getContext("2d");
}

function display(ctx) {
  const map = new T.CanvasTexture(ctx.canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 2;
  return new T.MeshBasicMaterial({ map, toneMapped: false });
}

function text(ctx, label, x, y, size, color, weight = 500, align = "center", maxWidth) {
  ctx.fillStyle = color;
  ctx.font = weight + " " + size + "px 'Helvetica Neue',Arial,sans-serif";
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(label, x, y, maxWidth);
}

function arc(ctx, r, a, b, color, width) {
  ctx.beginPath();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.arc(0, 0, r, a, b);
  ctx.stroke();
}

const angle = (ratio) => (0.375 + 0.75 * ratio) * tau;

function dial(ctx, x, rpm, ceiling, redline = 0) {
  ctx.save();
  ctx.translate(x, 184);
  const gradient = ctx.createRadialGradient(0, 0, 49, 0, 0, 152);
  gradient.addColorStop(0, "#03080d");
  gradient.addColorStop(0.93, "#172231");
  gradient.addColorStop(1, "#344556");
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(0, 0, 150, 0, tau);
  ctx.fill();
  arc(ctx, 153, 0, tau, "#5d788d", 3);
  arc(ctx, 140, angle(0), angle(1), "#344354", 8);
  if (rpm) arc(ctx, 140, angle(redline / ceiling), angle(1), red, 8);
  const ticks = rpm ? ceiling / 200 : ceiling / 5;
  for (let i = 0; i <= ticks; ++i) {
    const v = i / ticks;
    const a = angle(v);
    const major = i % (rpm ? 5 : 8) === 0;
    const color = rpm && v >= redline / ceiling ? red : white;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = color;
    ctx.fillRect(major ? 116 : 127, major ? -2.5 : -1, major ? 20 : 9, major ? 5 : 2);
    ctx.restore();
    if (major)
      text(
        ctx,
        Math.round(i * (rpm ? 0.2 : 5)),
        92 * Math.cos(a),
        92 * Math.sin(a),
        rpm ? 26 : 21,
        color,
        600,
      );
  }
  text(ctx, rpm ? "RPM" : "km/h", 0, 67, 23, "#b0c7d8", 700);
  if (rpm) text(ctx, "×1000", 0, 90, 17, "#b0c7d8");
  ctx.restore();
}

function needle(ctx, x, value, color) {
  ctx.save();
  ctx.translate(x, 184);
  const a = angle(Math.min(1, Math.max(0, value)));
  arc(ctx, 140, angle(0), a, color, 8);
  ctx.rotate(a);
  ctx.shadowColor = color;
  ctx.shadowBlur = 10;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-30, -6);
  ctx.lineTo(138, -1.5);
  ctx.lineTo(138, 1.5);
  ctx.lineTo(-30, 6);
  ctx.fill();
  ctx.shadowBlur = 0;
  arc(ctx, 9, 0, tau, "#343d49", 15);
  arc(ctx, 16, 0, tau, "#bbcdda", 3);
  ctx.restore();
}

function clusterFace(ctx, redline, ceiling) {
  const bg = ctx.createLinearGradient(0, 0, 0, 368);
  bg.addColorStop(0, "#172536");
  bg.addColorStop(0.45, "#060b12");
  bg.addColorStop(1, "#010307");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 992, 368);
  dial(ctx, 188, false, 320);
  dial(ctx, 804, true, ceiling, redline);
  text(ctx, "km/h", 455, 206, 31, "#aac1d6");
  ctx.fillStyle = "#536f85";
  ctx.fillRect(506, 188, 2, 35);
}

// repaint the scales only on car changes and reuse both canvases.
export function cluster() {
  let previousLimit;
  const face = canvas(992, 368);
  const ctx = canvas(992, 368);
  const material = display(ctx);
  material.name = "instrument-cluster";
  let lastSpeed, lastRpm, lastGear, lastColor, lastModel;
  function update(pose, night, accent) {
    const speed = Math.round(Math.abs(pose.speed) * 3.6);
    const limit = pose.redline || 8000;
    const ceiling = Math.ceil(limit / 1000 + 0.5) * 1000;
    if (limit !== previousLimit) {
      previousLimit = limit;
      clusterFace(face, limit, ceiling);
      lastModel = null;
    }
    const rpm = Math.round(pose.rpm / 50) * 50;
    const gear = pose.gear < 0 ? "R" : pose.gear ? "D" + pose.gear : "N";
    material.color.setScalar(1 - 0.27 * night);
    const model = pose.character?.toUpperCase() ?? modelBadges[pose.vehicle] ?? modelBadges.sedan;
    if (lastSpeed === speed && lastRpm === rpm && lastGear === gear && lastColor === accent && lastModel === model) return;
    lastModel = model;
    lastSpeed = speed;
    lastRpm = rpm;
    lastGear = gear;
    lastColor = accent;
    ctx.drawImage(face.canvas, 0, 0);
    needle(ctx, 188, speed / 320, accent);
    needle(ctx, 804, rpm / ceiling, rpm >= limit * 0.92 ? red : accent);
    text(ctx, model, 496, 39, 28, white, 700);
    text(ctx, speed, 496, 119, 123, white, 650);
    text(ctx, gear, 552, 206, 46, gear === "R" ? "#ffc172" : accent, 650);
    material.map.needsUpdate = true;
  }
  return { material, update };
}

export function dashboardGPS(source) {
  const ctx = canvas(600, 320);
  const material = display(ctx);
  material.name = "centre-display";
  const street = source?.closest(".atlas")?.querySelector(".street");
  let previous;
  function update(pose, hour, night, accent) {
    material.color.setScalar(1 - 0.33 * night);
    const minutes = Math.floor(hour * 60);
    const label = pose.replay ? "Event replay" : pose.indoor ? "Parking" : street?.textContent || place.city;
    const bucket = Math.floor(performance.now() / (pose.indoor || pose.replay ? 100 : 50));
    const width = source?.width;
    if (
      previous?.bucket === bucket &&
      previous.minutes === minutes &&
      previous.label === label &&
      previous.width === width
    )
      return;
    previous = { bucket, minutes, label, width };
    const clock = timeText(hour);
    ctx.fillStyle = "#0d1926";
    ctx.fillRect(0, 0, 600, 320);
    // a race replay and a garage hide the street atlas. show current driver
    // telemetry here rather than leaving a stale map of the last turn.
    if (pose.indoor || pose.replay) {
      for (const [i, key] of ["throttle", "brake", "slip"].entries()) {
        const y = i * 66 + 124;
        text(ctx, key.toUpperCase(), 34, y, 24, white, 600, "left");
        ctx.fillStyle = "#213449";
        ctx.fillRect(211, y - 9, 352, 18);
        ctx.fillStyle = key === "brake" ? red : accent;
        ctx.fillRect(211, y - 9, 352 * Math.min(1, Math.abs(pose[key]) || 0), 18);
      }
    } else if (source?.width && source.height) {
      const k = Math.max(600 / source.width, 252 / source.height);
      const w = source.width * k;
      const h = source.height * k;
      ctx.drawImage(source, (600 - w) / 2, 192 - h / 2, w, h);
    }
    ctx.fillStyle = "#080f18";
    ctx.fillRect(0, 0, 600, 66);
    text(ctx, clock, 574, 35, 35, white, 500, "right");
    text(ctx, label, 70, 35, 34, white, 500, "left", 371);
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(19, 37);
    ctx.lineTo(53, 16);
    ctx.lineTo(40, 55);
    ctx.lineTo(35, 39);
    ctx.fill();
    material.map.needsUpdate = true;
  }
  return { material, update };
}
