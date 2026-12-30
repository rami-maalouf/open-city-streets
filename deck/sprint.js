import { place } from "./location.js";
import { progress } from "./progress.js";
// races are timed in simulation ticks. a replay is just a sampled trajectory,
// so it never takes part in physics or knocks down the player's street furniture.
import { distance } from "./routes.js";

export const clock = (ticks) => {
  const cs = Math.floor((Math.max(0, ticks) * 100) / 60);
  const pair = (n) => String(n).padStart(2, "0");
  return Math.floor(cs / 6000) + ":" + pair(Math.floor(cs / 100) % 60) + "." + pair(cs % 100);
};

function valid(record) {
  return Number.isFinite(record?.ticks) && record.ticks > 0 &&
    Array.isArray(record.frames) && record.frames.length >= 2 &&
    record.frames.every(frame => Array.isArray(frame) && frame.length === 4 && frame.every(Number.isFinite));
}

export function fasterRecord(previous, guest) {
  return valid(previous) && previous.ticks <= guest.ticks ? previous : guest;
}

export function readRecord(course) {
  try {
    const record = JSON.parse(progress.getItem(storageKey(course)));
    return valid(record) ? record : null;
  } catch {
    return null;
  }
}

function storageKey(course) {
  return place.key + "/v1/" + course.id + "/" + Math.round(course.route.length);
}

export function sprint(course, previous, pace) {
  const { route } = course;
  const reference = previous || pace;
  const splits = [];
  const attempt = {
    splits,
    course,
    passed: 0,
    elapsed: 0,
    phase: "ready",
    best: previous,
    record: false,
    reference,
    delta: null,
  };
  let first,
    lastFrame = -Infinity,
    index = 0;
  // cap the replay buffer even if the player leaves an event running indefinitely.
  const frames = [];
  function sample(pose, force = false) {
    if (frames.length >= 18000 || (!force && attempt.elapsed - lastFrame < 5)) return;
    frames.push([attempt.elapsed, pose.x, pose.z, pose.heading]);
    lastFrame = attempt.elapsed;
  }
  function update(pose) {
    if (attempt.phase === "complete" || pose.walking) return;
    if (attempt.phase === "ready") {
      if (Math.abs(pose.speed) < 0.08) return;
      first = pose.ticks;
      attempt.phase = "racing";
    }
    attempt.elapsed = Math.max(0, pose.ticks - first);
    sample(pose);
    const goal = route.at(route.gates[attempt.passed]);
    if (distance(goal, [pose.x, pose.z]) > 11) return;
    const benchmark = reference?.splits?.[attempt.passed];
    if (Number.isFinite(benchmark)) attempt.delta = attempt.elapsed - benchmark;
    splits.push(attempt.elapsed);
    attempt.passed++;
    if (attempt.passed !== route.gates.length) return;
    attempt.phase = "complete";
    sample(pose, true);
    if (attempt.elapsed > 0 && (!previous || attempt.elapsed < previous.ticks)) {
      attempt.record = true;
      attempt.best = { ticks: attempt.elapsed, frames, splits };
      try {
        progress.setItem(storageKey(course), JSON.stringify(attempt.best), fasterRecord);
      } catch {
        /* session only */
      }
    }
  }
  function ghost(t = attempt.elapsed) {
    if (!reference || attempt.phase !== "racing") return null;
    const { frames } = reference;
    if (t > frames.at(-1)[0]) return null;
    while (index > 0 && frames[index][0] > t) index--;
    while (index < frames.length - 2 && frames[index + 1][0] < t) index++;
    const [a, x, z, h] = frames[index],
      [b, u, v, k] = frames[index + 1];
    const f = (t - a) / Math.max(1, b - a);
    return [x + f * (u - x), z + f * (v - z), h + f * Math.atan2(Math.sin(k - h), Math.cos(k - h))];
  }
  return Object.assign(attempt, { update, ghost });
}
