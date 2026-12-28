function clock(ms) {
  const ticks = Math.floor(ms / 100);
  return (
    Math.floor(ticks / 600) + ":" + String(Math.floor(ticks / 10) % 60).padStart(2, "0") + "." + (ticks % 10)
  );
}

// use road nodes so a repeat attempt on the same block can beat a local best.
export function startTrial(city, route, pose, storage) {
  const key = [city, "trial/v1", route.points[0], route.points.at(-1)].join("/");
  const length = route.remaining[0];
  let started,
    lastX = pose.x,
    lastZ = pose.z,
    travelled = 0,
    result;
  const end = (message) => (result = { title: "Run ended", detail: message });
  return (car, left, error, now) => {
    if (result) return result;
    const step = Math.hypot(car.x - lastX, car.z - lastZ);
    if (step > 80 || car.walking || car.room) return end("Left the course");
    lastX = car.x;
    lastZ = car.z;
    if (started == null) {
      if (Math.abs(car.speed) < 0.8) return { timer: "Ready" };
      started = now;
    }
    travelled += step;
    const elapsed = Math.round(now - started);
    if (left >= 24 || error >= 24) return { timer: clock(elapsed) };
    // reject jumps between nearby legs of a long route, even at the finish.
    if (travelled + 45 < length * 0.85 || elapsed <= 0) return end("Missed part of the route");
    const title = "Finish · " + clock(elapsed);
    try {
      const best = Number(storage.getItem(key));
      if (best > 0 && best <= elapsed) return (result = { title, detail: "Best · " + clock(best) });
      storage.setItem(key, String(elapsed), (prior, time) =>
        Number.isSafeInteger(prior) && prior > 0 ? Math.min(prior, time) : time);
      return (result = { title, detail: "New personal best" });
    } catch {
      return (result = { title, detail: "Storage unavailable" });
    }
  };
}
