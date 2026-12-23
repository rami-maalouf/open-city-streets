use super::*;
use crate::dynamics::{Motion, Spec, Surface};
use crate::road::steering_rate;

impl Driver {
    pub fn chassis_pose(&self) -> String {
        let side = self.velocity.dot(right(self.forward()));
        let drift = math::atan2(side, self.velocity.dot(self.forward()).abs().max(8.));
        format!(
            "{:.5},{:.5},{drift:.5},{:.3},{:.3},{:.0},{:.4},{:.4},{:.3}",
            self.rack,
            self.yaw_rate,
            self.transfer,
            self.side_load,
            self.motor.car().rpm,
            self.velocity.x,
            self.velocity.y,
            self.handbrake
        )
    }

    fn select_gear(&mut self, spec: Spec, along: f32, pedal: f32, dt: f32) {
        self.shift = (self.shift - dt).max(0.);
        if along.abs() < 0.1 {
            if pedal != 0. {
                self.gear = if pedal < 0. { -1 } else { 1 };
            }
            self.shift = 0.;
        } else if self.gear > 0 && self.shift == 0. {
            let gear = (self.gear - 1) as usize;
            let next = self
                .motor
                .car()
                .gears_at(gear, along, self.throttle, self.brake > 0.);
            if next != gear {
                self.gear = next as i32 + 1;
                self.shift = spec.shift_time;
            }
        }
    }

    fn limit(&self, spec: Spec) -> f32 {
        if self.gear < 0 {
            12.
        } else {
            spec.gear_limits[(self.gear - 1) as usize]
        }
    }

    pub(super) fn update_rpm(&mut self, dt: f32) {
        let spec = Spec::road(self.motor.car());
        let speed = self.velocity.dot(self.forward()).abs();
        let target = if speed < 0.1 && self.throttle == 0. {
            IDLE
        } else {
            spec.engine(speed, self.limit(spec), self.throttle).0
        };
        self.rpm = approach(self.rpm, target, 27000. * dt);
    }

    fn drive_force(&mut self, spec: Spec, speed: f32, dt: f32) -> f32 {
        let low = (1. - speed.abs() / spec.gear_limits[1]).max(0.);
        let rise = 0.04 + 0.11 * low;
        let traction = (1. - 2. * (self.rear_slip - 0.85).max(0.)).max(0.);
        let pull = spec.engine(speed, self.limit(spec), self.throttle).1;
        self.drive_request = (traction * pull).min(self.drive_request + spec.launch * dt / rise);
        let phase = self.shift / spec.shift_time;
        let engagement = 1. - spec.shift_cut * 4. * phase * (1. - phase);
        let (sign, max) = if self.gear < 0 {
            (-1., 9.)
        } else {
            (1., spec.max)
        };
        let governor = ((max - sign * speed) * 2.).clamp(0., 1.);
        self.drive_request * engagement * sign * governor * (1. - 0.28 * self.motor.damage)
    }

    fn grade(&self) -> f32 {
        if !crate::location::REGIONAL || self.highway != 0 || !self.visit.room.is_empty() {
            return 0.;
        }
        let a = self.position + self.forward() * 3.;
        let b = self.position - self.forward() * 3.;
        let slope = (crate::location::terrain(a.x, a.y) - crate::location::terrain(b.x, b.y)) / 6.;
        9.81 * slope.clamp(-0.26, 0.26)
    }

    pub(super) fn drive(&mut self, axis: Vec2, brake: Brake, paved: bool, dt: f32) {
        let handbrake = brake == Brake::Hand;
        let mut spec = Spec::road(self.motor.car());
        spec.grip *= self.traction;
        spec.downforce *= self.traction;
        let gravity = self.grade();
        let mut turf = [false; 4];
        if self.highway == 0
            && self.visit.room.is_empty()
            && self
                .ground
                .around(self.position)
                .is_some_and(|near| near.parks().next().is_some())
        {
            // use the four tyre positions, so one wheel cutting the grass
            // can tug on the chassis without reducing grip on the other side.
            let forward = self.forward();
            for (i, patch) in turf.iter_mut().enumerate() {
                let axle = if i < 2 { 1. - spec.front } else { -spec.front };
                let side = if i % 2 == 0 { -1. } else { 1. };
                let hub = self.position
                    + forward * (spec.wheelbase * axle)
                    + right(forward) * (side * spec.half_track);
                *patch = grass(&self.ground, hub);
            }
        }
        let steer = axis.x * (0.84 + 0.16 * axis.x.abs());
        // four 240 hz steps match the circuit. contacts with buildings,
        // kerbs and other vehicles are still resolved against the street map.
        let dt = dt * 0.25;
        for _ in 0..4 {
            let facing = self.forward();
            let side = right(facing);
            let speed = self.velocity.dot(facing);
            let across = self.velocity.dot(side);
            let pace = self.velocity.length();

            // hold the opposite pedal to brake through zero before reversing.
            let stopping = axis.y * speed < 0. && speed.abs() > 0.05;
            if stopping && axis.y < 0. {
                self.reverse_delay = 0.16;
            } else if axis.y >= 0. {
                self.reverse_delay = 0.;
            } else {
                self.reverse_delay = (self.reverse_delay - dt).max(0.);
            }
            let braking = stopping || self.reverse_delay > 0. || brake == Brake::Service;
            let pressure = if brake == Brake::Service {
                1.
            } else if braking {
                axis.y.abs()
            } else {
                0.
            };
            self.brake = if handbrake { 1. } else { pressure };
            let pedal = if braking || handbrake { 0. } else { axis.y };
            self.throttle = pedal.abs();
            self.select_gear(spec, speed, pedal, dt);
            let lock = if handbrake { (pace / 2.5).min(1.) } else { 0. };
            self.handbrake = approach(self.handbrake, lock, if handbrake { 12. } else { 5.5 } * dt);

            // an opposite command during rear lock should traverse the rack
            // quickly enough to catch the slide before the tyres reattach.
            let skid = ((self.rear_slip - 0.94) / 1.25).clamp(0., 1.);
            let rate = steering_rate(self.steering, steer, pace)
                + if self.yaw_rate * steer < 0. && across * steer > 0. {
                    7.5 * skid
                } else {
                    0.
                };
            self.steering = approach(self.steering, steer, rate * dt);
            let mut motion = Motion {
                speed,
                lateral: across,
                yaw: self.yaw_rate,
                steer: self.steering,
                wheel: self.rack,
                ay: self.side_load,
                transfer: self.transfer,
                rear_slip: self.rear_slip,
                handbrake: self.handbrake,
                gravel: 0.,
            };
            let mut contact = spec;
            // the curb crossing takes one impulse. loose ground beyond it
            // primarily affects how well a tyre can turn or brake.
            if !paved && !turf.contains(&true) {
                contact.grip *= 1. - 0.26 * self.steering.abs().max(pressure);
            }
            self.rack = motion.rack_angle(contact, contact.steer_limit(pace));
            // a free rack aligns with the rolling direction at the front hubs.
            // caster helps the car settle after rear lock. a held wheel takes
            // precedence, even if the driver is deliberately continuing a slide.
            if speed > 3. && self.rear_slip > 0.94 {
                let front = across + self.yaw_rate * spec.wheelbase * (1. - spec.front);
                let slip = math::atan2(front, speed);
                let released = (1. - self.steering.abs() / 0.65).max(0.);
                let correction = if across * self.steering > 0. {
                    // restore the travel normally taken out at speed while
                    // turning into a skid. never exceed the physical stops.
                    spec.lock * self.steering - self.rack
                } else {
                    (slip - self.rack) * released * released
                };
                self.rack = (self.rack + correction * skid).clamp(-spec.lock, spec.lock);
            }
            motion.wheel = self.rack;
            let rolling = contact.resistance(speed).min(speed.abs() / dt);
            let pressure = if handbrake && pace < 2.5 {
                1.
            } else {
                pressure
            };
            let brake = contact
                .brake_force(speed, pressure)
                .min((speed.abs() / dt - rolling).max(0.));
            let engine = self.drive_force(contact, speed, dt);
            let forces =
                motion.forces(contact, self.rack, engine, brake, self.side_load, |x, y| {
                    let index = 2 * usize::from(x < 0.) + usize::from(y > 0.);
                    Surface {
                        grass: if turf[index] { 1. } else { 0. },
                        ..Default::default()
                    }
                });

            // keep velocity in world space. a sliding car can point away
            // from its direction of travel until the tyres catch again.
            let ax = forces.forward - rolling * speed.signum() - gravity * (pace * 2.).min(1.);
            self.velocity += (facing * ax + side * forces.side) * dt;
            let old_yaw = self.yaw_rate;
            self.yaw_rate += spec.mass * forces.moment / spec.inertia * dt;
            self.heading += (old_yaw + self.yaw_rate) * 0.5 * dt;
            self.transfer += (forces.forward - self.transfer) * dt * 16.;
            self.side_load += (forces.side - self.side_load) * dt * 16.;
            self.rear_slip = forces.rear_slip;
            if self.velocity.length_squared() < 0.0025 && pedal == 0. {
                self.velocity = Vec2::ZERO;
                self.yaw_rate = 0.;
                self.transfer = 0.;
                self.side_load = 0.;
                self.rear_slip = 0.;
            }
        }
    }
}
