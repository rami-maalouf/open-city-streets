import { place } from "./location.js";
import { progress } from "./progress.js";
// use the same 60 hz clock as the driving simulation and sprint events.
const duration = 90 * 60;
const comboWindow = 3 * 60;
const storageKey = place.key + "/v1/stunt-90";

export function stuntBest() {
  try {
    const value = Number(progress.getItem(storageKey));
    return Number.isSafeInteger(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

function records(raw, sizes, visit) {
  for (const entry of raw.split(";")) {
    const parts = entry.split(",");
    if (!sizes.includes(parts.length) || parts.some((v) => !v.trim())) continue;
    const values = parts.map(Number);
    if (!Number.isSafeInteger(values[0]) || values[0] < 0 || !values.every(Number.isFinite)) continue;
    visit(...values);
  }
}

// bay gives the place where a parked car stood at first, by its id.
export function stunt(bay = () => null) {
  const attempt = {
    phase: "ready",
    elapsed: 0,
    remaining: duration,
    score: 0,
    best: stuntBest(),
    record: false,
    combo: 1,
    message: "",
    update,
    advance,
  };
  const posts = new Set();
  const cars = new Set();
  const origins = new Map();
  let start,
    lastTick = -Infinity,
    lastAward = -Infinity,
    awarded = 0;
  let lastBroken = "",
    lastParked = "";
  let previous,
    slideTicks = 0,
    nextDrift = 18;

  // idle frames can advance the timer but cannot generate driving points.
  function advance(ticks) {
    if (attempt.phase !== "racing" || !Number.isFinite(ticks)) return;
    attempt.elapsed = Math.min(duration, Math.max(attempt.elapsed, Math.floor(ticks - start)));
    attempt.remaining = duration - attempt.elapsed;
    const age = attempt.elapsed - lastAward;
    if (age > comboWindow) attempt.combo = 1;
    if (age >= 90) attempt.message = "";
    if (attempt.remaining) return;
    attempt.phase = "complete";
    attempt.best = Math.max(attempt.best, stuntBest());
    if (attempt.score <= attempt.best) return;
    attempt.record = true;
    attempt.best = attempt.score;
    try {
      progress.setItem(storageKey, String(attempt.best), (prior, score) =>
        Number.isSafeInteger(prior) ? Math.max(prior, score) : score);
    } catch {
      // the result still belongs to this attempt if storage is unavailable.
    }
  }

  function award(name, base) {
    const gap = attempt.elapsed - lastAward;
    attempt.combo = gap <= comboWindow ? Math.min(attempt.combo + 1, 4) : 1;
    const points = base * attempt.combo;
    attempt.score += points;
    awarded = gap === 0 ? awarded + points : points;
    attempt.message = (gap === 0 ? "Chain" : name) + " +" + awarded;
    lastAward = attempt.elapsed;
  }

  function impacts(broken, parked) {
    // exact publishes cumulative snapshots. count each id once, even if a
    // moving car keeps generating poses for several seconds after a shunt.
    if (broken !== lastBroken) {
      // older recordings lack the last two contact normal fields.
      records(broken, [3, 5], (id) => {
        if (posts.has(id)) return;
        posts.add(id);
        if (attempt.phase === "racing") award("Post down", 100);
      });
      lastBroken = broken;
    }
    if (parked !== lastParked) {
      records(parked, [4], (id, x, z) => {
        if (cars.has(id)) return;
        const origin = bay(id) ?? origins.get(id);
        if (!origin) origins.set(id, [x, z]);
        if (attempt.phase === "racing") {
          if (!origin || Math.hypot(x - origin[0], z - origin[1]) < 0.45) return;
          award("Car shunt", 200);
        }
        cars.add(id);
      });
      lastParked = parked;
    }
  }

  function slide(pose) {
    // match the tyre smoke threshold. reject scrapes, parked spins and stale
    // frames instead of extrapolating a slide through a missed interval.
    if (!(Math.abs(pose.speed) > 4 && pose.slip > 0.35) || pose.impact > 0.1) {
      previous = null;
      slideTicks = 0;
      nextDrift = 18;
      return;
    }
    if (previous) {
      const dt = pose.ticks - previous.ticks;
      const travel = Math.hypot(pose.x - previous.x, pose.z - previous.z);
      if (dt <= 15 && travel >= dt * 0.05 && travel <= dt) {
        slideTicks += dt;
        // a short controlled slide qualifies after 0.3 s. longer slides
        // pay again every half second, irrespective of the rendering rate.
        if (slideTicks >= nextDrift) {
          award("Drift", 75);
          nextDrift += 30;
        }
      } else {
        slideTicks = 0;
        nextDrift = 18;
      }
    }
    previous = { x: pose.x, z: pose.z, ticks: pose.ticks };
  }

  function update(pose, broken = "", parked = "") {
    if (attempt.phase === "complete" || pose.walking || !Number.isFinite(pose.ticks)) return;
    if (pose.ticks < lastTick) return;
    if (attempt.phase === "ready" && Math.abs(pose.speed) >= 0.08) {
      start = pose.ticks;
      attempt.phase = "racing";
    }
    advance(pose.ticks);
    if (attempt.phase === "complete") return;
    impacts(broken, parked);
    if (pose.ticks > lastTick && attempt.phase === "racing") slide(pose);
    lastTick = pose.ticks;
  }

  return attempt;
}
