// when a vehicle of a line can be closer to a place than reach: pairs of times since it left the first stop. a frame
// asks for the few vehicles in these times, and not for every one of the city.
export function timesNear(line, place, reach) {
  const times = [], { points, stops, speed, dwell } = line;
  const arrival = (m) => {
    let i = stops.length - 1;
    while (i > 0 && stops[i].m > m) i--;
    return stops[i].seconds + Math.max(0, m - stops[i].m) / speed;
  };
  let from = -1, to;
  for (let i = 1; i <= points.length; i++) {
    let near = false;
    if (i < points.length) {
      const a = points[i - 1], b = points[i], dx = b.x - a.x, dz = b.z - a.z;
      const t = Math.min(1, Math.max(0, ((place.x - a.x) * dx + (place.z - a.z) * dz) / (dx * dx + dz * dz)));
      near = Math.hypot(place.x - a.x - t * dx, place.z - a.z - t * dz) < reach;
      if (near) {
        if (from < 0) from = a.m;
        to = b.m;
      }
    }
    if (near || from < 0) continue;
    // it may wait at a stop where the piece ends. two pieces with a stop between them share that wait.
    const start = arrival(from), end = arrival(to) + dwell;
    if (times.length && start <= times.at(-1)) times[times.length - 1] = end;
    else times.push(start, end);
    from = -1;
  }
  return times;
}
