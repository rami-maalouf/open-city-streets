// the view of somebody who stands on the grass beside the runway and follows the aircraft with a
// long lens. it finds a light over the lake first and then zooms in. the lens grows wider again
// while the aircraft comes closer, and near the ground it leaves room above for the towers.
const eye = 1.75;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (from, to, x) => {
  const t = clamp((x - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

export function createSpotter(camera) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let pan, tilt, lens, time = 0;
  function update({ x, y, z, heading }, { length, center }, dt, [px, pz], zoom) {
    const aspect = Math.max(0.3, camera.aspect), tall = clamp((1.21 - aspect) / 0.76, 0, 1);
    const dx = x - px, dz = z - pz, flat = Math.hypot(dx, dz), height = y + center - eye, far = Math.hypot(flat, height);
    const share = (0.2 + 0.16 * tall) / zoom;
    const least = 0.075 + 0.17 * smooth(2100, 4600, far) + (y > 0 ? 0 : 0.075) + 0.18 * tall;
    const wanted = clamp(2 * Math.atan(length / (2 * share * far * aspect)), least, 0.76 + 0.4 * tall);
    const bearing = Math.atan2(dx, -dz), wide = Math.atan(Math.tan(wanted / 2) * aspect);
    // more room in front of the aircraft than behind it.
    const goal = bearing + 0.3 * wide * Math.sin(heading - bearing) * (1 - tall * 0.5);
    const low = 1 - smooth(5, 75, y), rise = Math.atan2(height, flat) + Math.atan((0.06 + 0.4 * low) * Math.tan(wanted / 2));
    if (pan === undefined) [pan, tilt, lens] = [goal, rise, wanted];
    pan = goal - damp(wrap(goal - pan), 0, 8, dt);
    tilt = damp(tilt, rise, 7, dt);
    lens = damp(lens, wanted, 3, dt);
    // a hand holds the camera.
    time += dt;
    const shake = reduced.matches ? 0 : lens * 0.0032;
    camera.position.set(px, eye, pz);
    camera.rotation.set(
      tilt + shake * (Math.sin(time * 1.7) + 0.6 * Math.sin(time * 4.3 + 1)),
      -pan + shake * (Math.sin(time * 1.3 + 2) + 0.6 * Math.sin(time * 3.7)),
      shake * 0.5 * Math.sin(time * 0.9), "YXZ",
    );
    camera.fov = (lens * 180) / Math.PI;
    camera.near = 1;
  }
  update.reset = () => void (pan = undefined);
  return update;
}
