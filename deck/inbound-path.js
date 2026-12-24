// the way of the scheduled service that lands at billy bishop while the player is on the street:
// a glide of three degrees over the lake, a soft flare, and the roll with brakes and propellers.
// one number, the seconds since the touchdown, tells everything, so every view shows one flight.
export const strip = { from: [1470.3, 952.5], to: [1080.3, -196.8] };

const [ax, az] = strip.from, [bx, bz] = strip.to, long = Math.hypot(bx - ax, bz - az);
const ux = (bx - ax) / long, uz = (bz - az) / long, course = Math.atan2(ux, -uz);
// metres, seconds and metres a second.
const touch = 265, pace = 61.5, sink = 3.2, soft = 0.75, round = 2.2, brake = 2.6, late = 1.2;

// the aircraft is in the sky for this long before it touches the runway.
export const ahead = 95;
// it stands still at the end of the roll.
export const stopped = pace / brake + late;

const smooth = (from, to, x) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

// a place beside the runway: metres along it from its threshold, and metres to the right.
export const beside = (along, right) => [ax + ux * along - uz * right, az + uz * along + ux * right];

// the pose at one moment, with the names that the simulation gives them. the wind is the way of
// the air in metres a second.
export function inboundPose(time, wind) {
  const t = Math.min(time, stopped), air = t < 0, after = Math.max(0, t), eased = late * (1 - Math.exp(-after / late));
  const along = touch + pace * t - brake * (after * after / 2 - late * after + late * eased);
  const speed = air ? pace : Math.max(0, pace - brake * (after - eased));
  // over the grass the sink grows softer from second to second.
  const y = air ? -sink * t - (sink - soft) * round * (1 - Math.exp(t / round)) : 0;
  const verticalSpeed = air ? -(sink - (sink - soft) * Math.exp(t / round)) : 0;
  // against a wind from the side the nose points into it until the wheels are close.
  const across = wind ? -wind.x * uz + wind.z * ux : 0, crab = -Math.asin(Math.max(-0.3, Math.min(0.3, across / pace))) * (1 - smooth(-4.5, -0.4, t));
  // small gusts that the pilot flies out, and none of them at the runway.
  const alive = 1 - smooth(-7, -1, t), gust = Math.sin(t * 0.83 + 1) * 0.6 + Math.sin(t * 1.9) * 0.4;
  const pitch = air ? 0.014 + 0.07 * Math.exp(t / 2.4) + 0.004 * alive * Math.sin(t * 1.27) : 0.084 * Math.exp(-after / 0.9);
  const [x, z] = beside(along, 0);
  return {
    x, y, z,
    heading: course + crab,
    pitch,
    bank: 0.02 * alive * gust,
    speed: t >= stopped ? 0 : speed,
    // the propellers push back for some seconds after the touchdown.
    throttle: air ? 0.36 * (1 - smooth(-3, 0, t)) + 0.05 : 0.05 + 0.4 * smooth(0.8, 2, after) * (1 - smooth(9, 13, after)),
    verticalSpeed,
    state: air ? 2 : 4,
    gear: smooth(-66, -58, t),
    aileron: 0.24 * alive * Math.sin(t * 2.3 + 0.6),
    elevator: air ? 0.1 * Math.exp(t / 1.6) : -0.05 * Math.exp(-after),
    rudder: air ? 0.3 * crab * smooth(-5, -2, t) : 0,
    gLoad: 1 + 0.03 * alive * gust,
  };
}

const order = ["x", "y", "z", "heading", "pitch", "bank", "speed", "throttle", "verticalSpeed", "state", "turnback", "type", "runway", "gear", "rate", "maxRate", "aileron", "elevator", "rudder", "gLoad"];
// the same line of text that the simulation publishes for the flight of the player.
export function inboundText(time, wind) {
  const pose = { ...inboundPose(time, wind), turnback: 0, type: 0, runway: 0, rate: 1, maxRate: 1 };
  return order.map((name) => +pose[name].toFixed(5)).join();
}

// the ear is far away. what it hears now left the aircraft some time ago.
export function heardAt(time, x, y, z) {
  let sent = time;
  for (let i = 0; i < 4; i++) {
    const p = inboundPose(sent);
    sent = time - Math.hypot(p.x - x, p.y - y, p.z - z) / 343;
  }
  return sent;
}
