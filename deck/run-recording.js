const stride = 5;

function snapshot({ x, z, heading, speed, steering, brakeLight, finishTicks = null, roadY, roadPitch }) {
  const frame = { x, z, heading, speed, steering, brakeLight, finishTicks };
  if (roadY != null) Object.assign(frame, { roadY, roadPitch });
  return frame;
}

function blend(a, b, fraction) {
  const value = { ...a };
  if (!fraction) return value;
  for (const key of Object.keys(a)) {
    if (key === "gear" || key === "finishTicks" || typeof a[key] !== "number") continue;
    const delta = b[key] - a[key];
    const angle = key === "heading" || key === "carHeading";
    value[key] += fraction * (angle ? Math.atan2(Math.sin(delta), Math.cos(delta)) : delta);
  }
  return value;
}

export function runRecording(minutes = 10) {
  const duration = minutes * 60 * 60;
  // one frame per time bucket, plus room for both ends and a final partial bucket.
  const capacity = duration / stride + 2;
  const frames = [];
  let first = 0,
    count = 0;
  const index = (i) => (first + i) % capacity;
  const at = (i) => frames[index(i)];

  function capture(ticks, pose, rivals, hour, weather, broken, parked, final = false) {
    ticks = Math.round(ticks);
    const previous = count && at(count - 1).ticks;
    if (!Number.isFinite(ticks) || ticks < previous) return;
    if (count && !final && Math.floor(previous / stride) === Math.floor(ticks / stride)) return;
    if (count && ticks === previous) count--;
    while (count && (count === capacity || ticks - at(0).ticks > duration)) {
      frames[first] = null;
      first = index(1);
      count--;
    }
    frames[index(count++)] = {
      ticks,
      pose: { ...pose },
      rivals: (rivals ?? []).map(snapshot),
      hour,
      weather,
      broken,
      parked,
    };
  }

  function sample(ticks) {
    if (!count) return null;
    ticks = Math.max(at(0).ticks, Math.min(ticks, at(count - 1).ticks));
    // playback can scrub in either direction across the ring.
    let lo = 0,
      hi = count;
    while (lo + 1 < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (at(mid).ticks <= ticks) lo = mid;
      else hi = mid;
    }
    const a = at(lo),
      b = hi < count ? at(hi) : a;
    const fraction = b === a ? 0 : (ticks - a.ticks) / (b.ticks - a.ticks);
    const rivals = a.rivals.map((car, i) => {
      const next = b.rivals[i] ?? car;
      // a rival can cross the line between recorded frames.
      if (next.finishTicks !== null && ticks >= next.finishTicks) return { ...next };
      const t = next.finishTicks === null ? fraction : (ticks - a.ticks) / (next.finishTicks - a.ticks);
      return blend(car, next, t);
    });
    const delta = b.hour - a.hour;
    const hour = a.hour + (delta - 24 * Math.round(delta / 24)) * fraction;
    return {
      pose: blend(a.pose, b.pose, fraction),
      rivals,
      hour: hour < 0 ? hour + 24 : hour >= 24 ? hour - 24 : hour,
      weather: a.weather,
      broken: a.broken,
      parked: a.parked,
    };
  }
  return {
    capture,
    sample,
    get start() {
      return count ? at(0).ticks : 0;
    },
    get end() {
      return count ? at(count - 1).ticks : 0;
    },
  };
}
