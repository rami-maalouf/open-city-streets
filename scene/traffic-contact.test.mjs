import { test } from "bun:test";
import assert from "node:assert/strict";
import { chassis } from "../deck/vehicle-data.js";
import { contact, transfer } from "../deck/traffic-contact.js";

const driver = { carX: 0, carZ: 0, carHeading: 0, speed: 19, vehicle: "gt" };
const traffic = { x: 0, z: -4.05, dx: 0, dz: -1, speed: 5, style: 1 };

test("a rear end transfers speed and reports only the first contact", () => {
  const car = { ...traffic };
  const events = [];
  transfer(driver, [car], 1 / 60, (c) => events.push(c));
  assert.equal(events.length, 1);
  assert.equal(events[0][3], -1);
  assert.equal(events[0][5], -5);
  assert.ok(car.speed > 11 && car.speed < 14);
  transfer(driver, [car], 1 / 60, (c) => events.push(c));
  assert.equal(events.length, 1);
});

test("adjacent lanes, spectators, raised road and a departing car do not hit", () => {
  const fail = () => assert.fail("unexpected collision");
  for (const extra of [{ walking: true }, { spectating: true }, { roadY: 11.35 }, { roadY: 0 }, { speed: 4 }])
    transfer({ ...driver, ...extra }, [{ ...traffic }], 1 / 60, fail);
  assert.equal(contact(driver, { ...traffic, x: 2.1 }), undefined);
  assert.equal(contact(driver, { ...traffic, z: -4.7 }), undefined);
  assert.ok(Math.abs(contact(driver, { ...traffic, z: -4.5 }).depth - 0.184) < 0.001);
});

test("a side impact displaces a cross street driver then recentres the car", () => {
  const car = { ...traffic, dx: 1, dz: 0, z: -2.85 };
  transfer(driver, [car], 1 / 60, () => {});
  assert.ok(car.recovery.vz < -1);
  for (let i = 0; i < 600; i++) {
    car.z = -2.85;
    transfer(null, [car], 1 / 60, () => {});
    if (i === 15) assert.ok(car.z < -3.4);
  }
  assert.ok(!car.recovery);
});

test("a heavy car transfers more momentum while a corner hit spends some on yaw", () => {
  const centred = contact(driver, traffic);
  const offset = contact(driver, { ...traffic, x: 1.14 });
  const heavy = contact({ ...driver, vehicle: "trail" }, traffic);
  const suv = contact(driver, { ...traffic, style: 3 });
  assert.equal(centred.lever, 0);
  assert.ok(Math.abs(centred.push - (1.12 * 14 * 1435) / (1435 + 1730)) < 0.001);
  assert.ok(offset.lever < -0.5 && offset.push < centred.push);
  assert.ok(heavy.push > centred.push && suv.push < centred.push);
  assert.equal(suv.suv, true);
});

test("during a slide the normal speed includes sideways travel and angular velocity", () => {
  const side = { ...traffic, x: 1.7, z: -1, speed: driver.speed };
  const c = contact({ ...driver, velocityX: 4, velocityZ: -19, yaw: 1 }, side);
  assert.ok(c.closing > 4 && c.closing < 5);
  const reports = [];
  transfer({ ...driver, velocityX: 4, velocityZ: -19, yaw: 1 }, [side], 1 / 60, (e) => reports.push(e));
  assert.equal(reports.length, 1);
  assert.equal(reports[0][7], c.lever);
  assert.equal(side.speed, driver.speed);
  assert.ok(side.recovery.vx > 0);
});

test("a glancing blow rotates the other chassis and conserves the normal impulse", () => {
  for (const side of [-1, 1]) {
    const car = { ...traffic, x: side * 1.14 };
    const c = contact(driver, car);
    assert.ok(c.otherArm * side > 0.5);
    const expected =
      (1.12 * 14) / (1 / 1435 + 1 / 1730 + c.lever ** 2 / 2010 + c.otherArm ** 2 / chassis.sedan.inertia);
    assert.ok(Math.abs(c.push * 1730 - expected) < 1e-4);
    let report;
    transfer(driver, [car], 1 / 60, (event) => (report = event));
    assert.equal(report[8], c.otherArm);
    assert.equal(report[9], 0);
    assert.ok(car.recovery.spin * side > 1);
    for (let i = 0; i < 12; i++) {
      car.x = side * 1.14;
      car.z = traffic.z;
      transfer(null, [car], 1 / 60, assert.fail);
    }
    assert.ok(car.recovery.angle * side > 0.09);
    assert.ok(Math.abs(car.recovery.angle) < 0.35);
    for (let i = 0; i < 600; i++) transfer(null, [car], 1 / 60, assert.fail);
    assert.equal(car.recovery, undefined);
  }
});

test("a stopped car is not rotated by a centred rear strike", () => {
  const car = { ...traffic, speed: 0 };
  transfer(driver, [car], 1 / 60, () => {});
  assert.equal(car.recovery.spin, 0);
  assert.ok(car.speed > 0);
});

test("traffic returns to its lane at the same rate on phones and high refresh screens", () => {
  function after(fps) {
    const car = { ...traffic, x: 1, speed: 1 };
    transfer(driver, [car], 1 / fps, () => {});
    for (let i = 0; i < fps / 2; i++) {
      car.x = 1;
      car.z = traffic.z;
      transfer(null, [car], 1 / fps, assert.fail);
    }
    return car.recovery;
  }
  const reference = after(60);
  for (const hz of [24, 30, 90, 120, 144]) {
    const next = after(hz);
    for (const term of ["x", "z", "vx", "vz", "angle", "spin"]) {
      assert.ok(Math.abs(reference[term] - next[term]) < 1e-6);
    }
  }
});

test("rivals touch on the same slope but never through a deck", () => {
  const rival = { ...traffic, roadY: 2.5 };
  assert.ok(contact({ ...driver, roadY: 2.3 }, rival));
  assert.equal(contact({ ...driver, roadY: 11.3 }, rival), undefined);
  assert.equal(contact({ ...driver, roadY: 2.5, carriageway: 1 }, rival), undefined);
});
