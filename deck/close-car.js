// a car that stops behind the player may stand where the camera hangs. from inside, its
// wheels and its bonnet would fill the picture, so it is not drawn. x, y, z is the middle of
// the car on the road, dx and dz point ahead.
const long = 3, wide = 1.5, high = 2.6;
export function holds({ position: eye }, x, y, z, dx, dz) {
  const u = eye.x - x, v = eye.z - z;
  return Math.abs(eye.y - y) < high && Math.abs(u * dx + v * dz) < long && Math.abs(u * dz - v * dx) < wide;
}
