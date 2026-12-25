// the player's car on dry pavement, read from the tables that the racing guide uses.
// rivals drive this same envelope, so a race is settled by the line and the braking, not by a faster car.
import { crewChassis } from "./crew-data.js";
import { chassis } from "./vehicle-data.js";

const cars = { ...chassis, ...crewChassis };

// which car somebody drives: a crew car, the track edition or one of the regular cars.
export const carId = ({ character, track, vehicle }) => character ?? (track ? "track" : vehicle);

// the garage reports the track edition as `gt` with the track flag set.
export function vehicleTune(vehicle, track = false) {
  return cars[track ? "track" : vehicle] ?? cars.gt;
}

// sample the full-pedal wheel force from the very same gearbox as the
// simulation. the table includes rotating inertia and upshift torque cuts.
export function pull(car, speed) {
  const x = Math.max(0, Math.min(2 * speed, car.pull.length - 1));
  const i = Math.min(car.pull.length - 2, Math.floor(x));
  return (car.pull[i] + (car.pull[i + 1] - car.pull[i]) * (x - i)) / 1000;
}

// a small margin for corrections, and what the tyres lose when weight moves sideways.
export function usableGrip(car, traction = 1) {
  const roll = (car.height * car.grip * traction) / (2 * car.halfWidth * 9.81);
  return 0.945 * (1 - 0.32 * roll ** 2);
}

export const rolling = (car, speed) => 0.19 + car.drag * speed ** 2;

// weight moves rearward under power. bound each driven axle by its own share
// of the remaining grip, including the g 63 front drive.
export function driveGrip(car, available) {
  const transfer = (available * car.height) / (9.81 * car.axle);
  const rear = (available * (1 - car.front)) / Math.max(0.1, 1 - car.frontDrive - transfer);
  const front = car.frontDrive ? (available * car.front) / (car.frontDrive + transfer) : Infinity;
  return Math.min(rear, front, available);
}

// forward acceleration in metres per second squared at a speed, after rolling loss and drag.
export function forwardAccel(car, torque, speed, traction = 1) {
  const drive = Math.min(pull(car, speed) * torque, driveGrip(car, car.grip * traction));
  return Math.max(0, drive - rolling(car, speed));
}

// the speed at which drag and rolling loss balance the drive force, or the car's own limit.
export function topSpeed(car, torque = 1, traction = 1) {
  const cap = car.top / 3.6;
  for (let v = 0; v < cap; v += 0.05) {
    if (forwardAccel(car, torque, v, traction) <= 0) return v;
  }
  return cap;
}

export function brakeDecel(car, scale = 1, traction = 1) {
  return 0.925 * Math.min(car.brake, 0.98 * car.grip * traction) * scale;
}

// lateral grip in metres per second squared that a clean lap can use.
export function lateralLimit(car, scale = 1, traction = 1) {
  return usableGrip(car, traction) * car.grip * scale * traction;
}
