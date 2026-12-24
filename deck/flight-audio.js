// the cockpit hears more airflow. a seat beside the wing hears more of the low engine note.
const exterior = { engine: 1, wind: 1, cutoff: 1 };
const cockpit = { engine: 0.46, wind: 0.7, cutoff: 0.55 };
const windowSeat = { engine: 0.69, wind: 0.48, cutoff: 0.39 };

// away belongs to an ear on the ground: how far the sound came, and how much higher it arrives.
export function flightMix(p, view, before, away) {
  const seat = view === "driver" ? cockpit : view === "window" ? windowSeat : exterior;
  if (away) return distant(flightMix(p, undefined, before), away);
  const power = p.throttle;
  const running = p.state !== 5;
  const ground = p.state === 1 || p.state === 4;
  const speed = running ? p.speed : 0;
  const cruise = Math.min(1, speed / (p.jet ? 141 : 112));
  return {
    pitch: p.jet ? 62 + 115 * power : 40 + 60 * power + Math.min(1, speed / 90) * 5,
    cutoff: seat.cutoff * (p.jet ? 480 + 870 * power : 205 + 460 * power),
    engine: running ? seat.engine * (p.jet ? 0.009 + 0.014 * power : 0.015 + 0.032 * power) : 0,
    intake: running ? seat.engine * (p.jet ? 0.18 : 0.09) * power : 0,
    wind: seat.wind * 0.24 * cruise,
    // removing this layer as the wheels leave the runway makes rotation audible.
    rumble: ground ? Math.min(1, speed / 70) * (seat === exterior ? 0.42 : 0.29) : 0,
    exposure: seat.engine,
    liftoff: before?.state === 1 && p.state === 2,
    // the landed pose already has zero sink rate. use the last airborne sample.
    touchdown: before?.state === 2 && p.state === 4 ? Math.min(1, Math.max(0, -before.verticalSpeed / 5)) : null,
  };
}

// the air takes the high tones first, and the wind and the wheels of an aircraft do not carry far.
function distant(mix, { far, shift }) {
  const near = Math.min(1, (110 / Math.max(1, far)) ** 0.95), higher = Math.min(1.4, Math.max(0.7, shift));
  return {
    ...mix,
    pitch: mix.pitch * higher,
    cutoff: (mix.cutoff * higher) / (1 + far / 1100),
    engine: mix.engine * near,
    intake: mix.intake * near,
    wind: mix.wind * near * 0.4,
    rumble: mix.rumble * near * 0.3,
    exposure: near,
    liftoff: false,
  };
}
