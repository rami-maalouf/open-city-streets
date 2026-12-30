use super::district::BOUNDS;
use super::ground::{Ground, Prop};
use super::location::{HEADING, START};
use crate::dynamics::Spec;
use crate::road_data::{G63, M3};
use exact_game::*;
use std::fmt::Write;

#[derive(Clone, Copy, PartialEq)]
pub(crate) enum Brake {
    Released,
    Service,
    Hand,
}

#[path = "drive.rs"]
mod drive;
#[path = "gardiner.rs"]
mod gardiner;
#[path = "places.rs"]
mod places;
#[path = "powertrain.rs"]
mod powertrain;

const CAR_RADIUS: f32 = 0.98;
const AXLE: f32 = 1.26;
const CAR_LENGTH: f32 = 2. * (AXLE + CAR_RADIUS);
const CURB_SPEED_RETAINED: f32 = 0.8;
const WALK_RADIUS: f32 = 0.35;
const WALK_SPEED: f32 = 1.8;
const RUN_SPEED: f32 = 5.6;

const IDLE: f32 = 900.;
// the present counts to its end, so that the newest tower of the map stands while the car does.
const PRESENT: f32 = 2027.;
// toronto became a city in this year. nobody drives further back.
const FIRST: f32 = 1834.;
// the brick streets of scene/past.mjs reach this far.
const KING_AND_BAY: Vec2 = Vec2::new(-745., -949.);
const OLD_CITY: f32 = 2300.;

#[derive(Clone, Copy, Default, Data)]
struct Parked {
    position: Vec2,
    heading: f32,
    velocity: Vec2,
    spin: f32,
}

impl Parked {
    fn moving(&self) -> bool {
        self.velocity != Vec2::ZERO || self.spin != 0.
    }

    // share the normal impulse between the striker and the parked vehicle.
    // the lever arm at an off-centre contact turns part of it into yaw.
    fn shunt(
        &mut self,
        id: u32,
        point: Vec2,
        normal: Vec2,
        incoming: Vec2,
        striker: Spec,
        lever: f32,
    ) -> f32 {
        let arm = right(point - self.position).dot(normal);
        let closing = ((self.velocity - incoming).dot(normal) + arm * self.spin).max(0.);
        if closing < 0.45 {
            return closing;
        }
        let target = parked_spec(id);
        let inverse = 1. / striker.mass
            + 1. / target.mass
            + lever * lever / striker.inertia
            + arm * arm / target.inertia;
        let impulse = 1.10 * closing / inverse;
        self.velocity -= normal * (impulse / target.mass);
        self.spin = (self.spin - arm * impulse / target.inertia).clamp(-3.5, 3.5);
        impulse / striker.mass
    }
}

#[derive(Resource)]
pub(super) struct Driver {
    pub position: Vec2,
    pub heading: f32,
    pub car: Vec2,
    pub car_heading: f32,
    pub walking: bool,
    pub highway: u8,
    pub steering: f32,
    pub slip: f32,
    pub impact: f32,
    pub rpm: f32,
    pub gear: i32,
    pub throttle: f32,
    pub brake: f32,
    pub broken: String,
    pub visit: places::Visit,
    pub ground: Ground,
    // a start that waits for its ground before the car can stand there.
    unproven: bool,
    motor: powertrain::Powertrain,
    // the props that fell, and the parked cars that somebody pushed. both are in the order of
    // their numbers, and everything else stands where the map has it.
    knocked_down: Vec<u32>,
    pushed: Vec<(u32, Parked)>,
    velocity: Vec2,
    slide_steer: f32,
    yaw_rate: f32,
    traction: f32,
    transfer: f32,
    side_load: f32,
    rear_slip: f32,
    drive_request: f32,
    rack: f32,
    handbrake: f32,
    shift: f32,
    reverse_delay: f32,
    curb_reset_distance: f32,
}

impl Default for Driver {
    fn default() -> Self {
        Self {
            position: START,
            heading: HEADING,
            car: START,
            car_heading: HEADING,
            walking: false,
            highway: 0,
            steering: 0.,
            slip: 0.,
            impact: 0.,
            rpm: IDLE,
            gear: 1,
            throttle: 0.,
            brake: 0.,
            broken: String::new(),
            visit: places::Visit::default(),
            ground: Ground::default(),
            unproven: false,
            motor: powertrain::Powertrain::default(),
            knocked_down: Vec::new(),
            pushed: Vec::new(),
            velocity: Vec2::ZERO,
            slide_steer: 0.,
            yaw_rate: 0.,
            traction: 1.,
            transfer: 0.,
            side_load: 0.,
            rear_slip: 0.,
            drive_request: 0.,
            rack: 0.,
            handbrake: 0.,
            shift: 0.,
            reverse_delay: 0.,
            curb_reset_distance: 0.,
        }
    }
}

fn forward(heading: f32) -> Vec2 {
    Vec2::new(math::sin(heading), -math::cos(heading))
}

fn body_points(position: Vec2, heading: f32, spec: Spec) -> [Vec2; 5] {
    let arm = forward(heading) * (spec.half_length - spec.half_width);
    [
        position - arm,
        position - arm * 0.5,
        position,
        position + arm * 0.5,
        position + arm,
    ]
}

fn parked_spec(id: u32) -> Spec {
    Spec::road(if id % 4 == 0 { G63 } else { M3 })
}

fn right(direction: Vec2) -> Vec2 {
    Vec2::new(-direction.y, direction.x)
}

fn approach(value: f32, target: f32, step: f32) -> f32 {
    value + (target - value).clamp(-step, step)
}

impl Driver {
    // a malformed or obstructed start falls back to the regular bremner spawn.
    #[cfg(test)]
    pub fn at_grid(grid: &str) -> Self {
        Self::start(grid, "")
    }

    pub fn start(grid: &str, vehicle: &str) -> Self {
        let mut driver = Self::default();
        driver.configure(vehicle);
        let mut fields = grid.split(',').map(str::parse::<f32>);
        let (Some(Ok(x)), Some(Ok(z)), Some(Ok(heading)), None) =
            (fields.next(), fields.next(), fields.next(), fields.next())
        else {
            return driver;
        };
        let point = Vec2::new(x, z);
        // toronto streams the regional streets too. settle checks the actual
        // pavement and the full car once the grid's collision cells arrive.
        let mapped = in_district(point) || (!super::location::REGIONAL && in_driving_bounds(point));
        if mapped && heading.is_finite() {
            driver.position = point;
            driver.car = point;
            driver.heading = heading;
            driver.car_heading = heading;
            driver.unproven = true;
            driver.settle();
        }
        driver
    }

    // read the map that the page sent, and wait for the part around the player. false while
    // the ground is missing, so the world holds still.
    pub fn grounded(&mut self, messages: &[String]) -> bool {
        self.ground.open();
        self.ground.receive(messages);
        self.settle();
        let here = match self.highway {
            0 => self.ground.covers(self.position) && self.ground.covers_year(self.position),
            // a road on a bridge has its own floor, and in a region also land below it.
            _ => self.ground.stands(self.position),
        };
        here || !self.visit.room.is_empty()
    }

    // a start can lie where the simulation has no map yet. look at it once the map is here.
    fn settle(&mut self) {
        if !self.unproven || !self.ground.covers(self.position) {
            return;
        }
        self.unproven = false;
        if !on_road(&self.ground, self.position)
            || self
                .body_contact(self.position, self.heading, None)
                .is_some()
        {
            *self = Self {
                ground: std::mem::take(&mut self.ground),
                motor: std::mem::take(&mut self.motor),
                ..Self::default()
            };
        }
    }

    pub(crate) fn can_visit(&self, point: Vec2, car: Vec2) -> bool {
        in_district(point)
            && (4.0..=250.0).contains(&point.distance(car))
            && self.street_contact(point, WALK_RADIUS, None).is_none()
    }

    pub(crate) fn can_arrive(&self, point: Vec2, heading: f32, highway: u8) -> bool {
        if !self.visit.room.is_empty() || !in_driving_bounds(point) {
            return false;
        }
        if highway != 0 {
            return gardiner::can_arrive(point, heading, highway);
        }
        // test the actual street and displaced cars, excluding the driver's
        // own car which travels with them even if they are currently walking.
        let spec = Spec::road(self.motor.car());
        on_road(&self.ground, point)
            && body_points(point, heading, spec)
                .into_iter()
                .all(|p| self.street_contact(p, spec.half_width, None).is_none())
    }

    // one kilometre per hour is one year: a car that stands is in the present, and one at 123 km/h
    // is in 1904. the city needs a moment to follow the speed.
    // held is a year that stays, so that somebody can stop and look around, or nought. the old city ends some
    // way from its middle, and everybody comes back to the present there. a plane sees all of it, so in the air
    // only the held year counts.
    pub fn travel(&mut self, through_time: bool, held: f32, aloft: bool, dt: f32) {
        if !through_time {
            self.ground.year = 0.;
            return;
        }
        let speed = if self.walking || aloft {
            0.
        } else {
            self.velocity.length() * 3.6
        };
        if self.ground.year == 0. {
            self.ground.year = PRESENT;
        }
        let there = if held > 0. {
            held.clamp(FIRST, PRESENT)
        } else {
            (PRESENT - speed).max(FIRST)
        };
        let inside = if aloft {
            1.
        } else {
            ((OLD_CITY - self.position.distance(KING_AND_BAY)) / 250.).clamp(0., 1.)
        };
        let want = PRESENT - (PRESENT - there) * inside;
        let year = &mut self.ground.year;
        *year += (want - *year) * (dt / (0.22 + dt));
        if (want - *year).abs() < 0.02 {
            *year = want;
        }
    }

    pub fn year(&self) -> f32 {
        self.ground.year
    }

    pub fn damage(&self) -> f32 {
        self.motor.damage
    }

    pub fn register_damage(&mut self, before: f32) {
        if !self.walking && self.impact > before + 0.08 {
            self.motor.damage = (self.motor.damage + (self.impact - 0.25).max(0.) * 0.54).min(1.);
        }
    }

    pub fn set_weather(&mut self, weather: &str) {
        self.traction = match weather {
            "rain" => 0.82,
            "snow" => 0.52,
            _ => 1.,
        };
    }

    pub fn forward(&self) -> Vec2 {
        forward(self.heading)
    }

    pub fn signed_speed(&self) -> f32 {
        let speed = self.velocity.length();
        if self.velocity.dot(self.forward()) < 0. {
            -speed
        } else {
            speed
        }
    }

    pub fn step(&mut self, axis: Vec2, brake: Brake, interact: bool, dt: f32) -> bool {
        if interact && self.highway == 0 && self.change_mode() {
            return true;
        }
        if axis == Vec2::ZERO
            && self.velocity == Vec2::ZERO
            && self.steering == 0.
            && self.impact == 0.
            && self.throttle == 0.
            && self.brake == 0.
            && self.rpm <= IDLE
            && self.handbrake == 0.
            && self.reverse_delay == 0.
            && self.shift == 0.
            && (brake == Brake::Released || self.walking)
            && !self.pushed.iter().any(|(_, car)| car.moving())
        {
            return false;
        }

        if self.visit.room.is_empty() {
            self.advance_parked(dt);
        }
        let previous = (self.position, self.heading);
        let street = !self.walking && self.highway == 0 && self.visit.room.is_empty();
        let paved = !street || on_road(&self.ground, self.position);
        self.impact = (self.impact - 3. * dt).max(0.);
        if self.walking {
            self.walk(axis, brake != Brake::Released, dt);
        } else {
            self.drive(axis, brake, paved, dt);
        }
        self.position += self.velocity * dt;
        if !self.on_highway(previous.0, dt) {
            self.resolve_contacts(previous);
            if street && paved {
                self.cross_curb(previous.0);
            }
        }
        if self.velocity.length_squared() < 0.000001 {
            self.velocity = Vec2::ZERO;
        }
        if !self.walking {
            self.car = self.position;
            self.car_heading = self.heading;
            let lateral = self.velocity.dot(right(self.forward())).abs();
            let speed = self.velocity.length();
            let moving = ((speed - 6.) / 8.).clamp(0., 1.);
            // rear slip is measured in multiples of the peak tyre angle.
            // leave headroom for smoke and squeal to build with actual travel.
            let scrub = (self.rear_slip - 0.28) * 0.33 / self.traction;
            let corner = ((lateral - 0.67) / 4.5).max(scrub).clamp(0., 1.) * moving;
            // a locked tyre also slides along the road, even with no sideslip.
            let locked = self.handbrake * ((speed - 2.) / 9.).clamp(0., 1.);
            self.slip = corner.max(locked);
            self.update_rpm(dt);
        }
        true
    }

    fn walk(&mut self, axis: Vec2, run: bool, dt: f32) {
        let pace = if axis.y < 0. {
            1.4
        } else if run {
            RUN_SPEED
        } else {
            WALK_SPEED
        };
        let speed = self.velocity.dot(self.forward());
        let target = axis.y * pace;
        // plant a foot to stop or reverse, then build up to the new pace.
        let slowing = (target - speed) * speed < 0.;
        let next = approach(speed, target, if slowing { 16. } else { 9. } * dt);
        // ease into a wider turn at speed without slowing a pivot in place.
        let stride = ((next - WALK_SPEED) / (RUN_SPEED - WALK_SPEED)).clamp(0., 1.);
        self.heading += axis.x * (2.4 - 0.5 * stride) * dt;
        self.velocity = self.forward() * next;
    }

    fn cross_curb(&mut self, previous: Vec2) {
        // use the resolved position so a wall that keeps us on the street
        // cannot trigger a curb hit. skimming the edge should feel like one bump.
        if !on_road(&self.ground, self.position) {
            if self.curb_reset_distance == 0. {
                self.velocity *= CURB_SPEED_RETAINED;
            }
            self.curb_reset_distance = CAR_LENGTH;
        } else if self.curb_reset_distance > 0. {
            self.curb_reset_distance =
                (self.curb_reset_distance - previous.distance(self.position)).max(0.);
        }
    }

    fn change_mode(&mut self) -> bool {
        if self.walking {
            if self.position.distance_squared(self.car) > 3.5 * 3.5 {
                return false;
            }
            self.position = self.car;
            self.heading = self.car_heading;
        } else {
            if self.velocity.length_squared() > 1.5 * 1.5 {
                return false;
            }
            let facing = self.forward();
            let door = right(facing) * 1.85;
            let end = facing * 3.;
            let Some(offset) = [-door, door, -end, end].into_iter().find(|&offset| {
                self.local_contact(self.car + offset, WALK_RADIUS, None)
                    .is_none()
            }) else {
                return false;
            };
            self.position += offset;
        }
        self.walking = !self.walking;
        self.stop();
        true
    }

    pub fn stop(&mut self) {
        self.velocity = Vec2::ZERO;
        self.steering = 0.;
        self.slip = 0.;
        self.impact = 0.;
        self.rpm = if self.walking { 0. } else { IDLE };
        self.gear = 1;
        self.throttle = 0.;
        self.brake = 0.;
        self.slide_steer = 0.;
        self.handbrake = 0.;
        self.shift = 0.;
        self.reverse_delay = 0.;
        self.curb_reset_distance = 0.;
        self.transfer = 0.;
        self.side_load = 0.;
        self.rear_slip = 0.;
        self.drive_request = 0.;
        self.rack = 0.;
        self.yaw_rate = 0.;
    }

    fn strike_prop(&mut self, id: u32, mass: f32, closing: f32, normal: Vec2) -> bool {
        let Err(place) = self.knocked_down.binary_search(&id) else {
            return false;
        };
        if closing <= 1.25 + 3. * mass {
            return false;
        }
        self.knocked_down.insert(place, id);
        if !self.broken.is_empty() {
            self.broken.push(';');
        }
        // keep the pre-impact velocity and the contact normal so a glancing
        // blow can deflect the pole without transferring full forward speed.
        write!(
            self.broken,
            "{id},{:.3},{:.3},{:.3},{:.3}",
            self.velocity.x, self.velocity.y, normal.x, normal.y
        )
        .unwrap();
        self.velocity += normal * (closing * 0.12 * mass);
        self.impact = self.impact.max((closing * mass / 17.).min(0.75));
        true
    }

    pub fn parked_pose(&self) -> String {
        let mut out = String::new();
        for (id, c) in &self.pushed {
            if !out.is_empty() {
                out.push(';');
            }
            write!(
                out,
                "{id},{:.3},{:.3},{:.5}",
                c.position.x, c.position.y, c.heading
            )
            .unwrap();
        }
        out
    }

    // the parked cars that can touch something at a place: those that moved, wherever they are
    // now, and those that the map has near it.
    fn parked_near(&self, p: Vec2) -> impl Iterator<Item = (u32, Parked)> + '_ {
        let still = self.ground.around(p).into_iter().flat_map(|near| {
            near.parked()
                .filter(|car| self.pushed.binary_search_by_key(&car.id, |c| c.0).is_err())
        });
        self.pushed
            .iter()
            .copied()
            .chain(still.map(|car| {
                let standing = Parked {
                    position: car.at,
                    heading: -car.angle,
                    ..Parked::default()
                };
                (car.id, standing)
            }))
            .filter(move |(_, car)| p.distance_squared(car.position) <= 12.)
    }

    // push a parked car. it leaves the map with the first impulse.
    fn shunt_parked(
        &mut self,
        id: u32,
        point: Vec2,
        normal: Vec2,
        incoming: Vec2,
        striker: Spec,
        lever: f32,
    ) -> f32 {
        let known = self.pushed.binary_search_by_key(&id, |c| c.0);
        let mut car = match known {
            Ok(place) => self.pushed[place].1,
            Err(_) => match self.parked_near(point).find(|(other, _)| *other == id) {
                Some((_, car)) => car,
                None => return 0.,
            },
        };
        let impulse = car.shunt(id, point, normal, incoming, striker, lever);
        match known {
            Ok(place) => self.pushed[place].1 = car,
            Err(place) if car.moving() => self.pushed.insert(place, (id, car)),
            Err(_) => {}
        }
        impulse
    }

    fn street_contact(&self, p: Vec2, radius: f32, ignore: Option<u32>) -> Option<Contact> {
        let mut hit = contact(&self.ground, p, radius, &self.knocked_down);
        if !self.ground.parked_cars() {
            return hit;
        }
        for (id, car) in self.parked_near(p) {
            if Some(id) == ignore {
                continue;
            }
            let spec = parked_spec(id);
            for centre in body_points(car.position, car.heading, spec) {
                let mut body = None;
                circle(&mut body, p - centre, radius + spec.half_width);
                if let Some(c) = body {
                    deepest(
                        &mut hit,
                        Contact {
                            parked: Some(id),
                            ..c
                        },
                    );
                }
            }
        }
        hit
    }

    fn local_contact(&self, p: Vec2, radius: f32, ignore: Option<u32>) -> Option<Contact> {
        if !self.visit.room.is_empty() {
            return self.room_contact(p, radius);
        }
        let mut hit = self.street_contact(p, radius, ignore);
        if self.walking {
            let spec = Spec::road(self.motor.car());
            for centre in body_points(self.car, self.car_heading, spec) {
                circle(&mut hit, p - centre, radius + spec.half_width);
            }
        }
        hit
    }

    fn body_contact(
        &self,
        position: Vec2,
        heading: f32,
        ignore: Option<u32>,
    ) -> Option<(Contact, Vec2)> {
        let mut best: Option<(Contact, Vec2)> = None;
        let spec = ignore
            .map(parked_spec)
            .unwrap_or_else(|| Spec::road(self.motor.car()));
        for point in body_points(position, heading, spec) {
            if let Some(c) = self.local_contact(point, spec.half_width, ignore) {
                if best.as_ref().is_none_or(|(old, _)| c.depth > old.depth) {
                    best = Some((c, point));
                }
            }
        }
        best
    }

    fn advance_parked(&mut self, dt: f32) {
        // a car that gets pushed in this step moves in the next one.
        let moving: Vec<_> = self
            .pushed
            .iter()
            .filter(|(_, car)| car.moving())
            .map(|&(id, _)| id)
            .collect();
        for id in moving {
            let place = |d: &Self| d.pushed.binary_search_by_key(&id, |c| c.0).unwrap();
            let old = self.pushed[place(self)].1;
            let mut car = old;
            car.position += car.velocity * dt;
            car.heading += car.spin * dt;
            let side = right(forward(car.heading));
            let grip_dt = self.traction * dt;
            car.velocity -= side * car.velocity.dot(side) * (1.3 * grip_dt);
            car.velocity -=
                car.velocity.normalize_or_zero() * car.velocity.length().min(4.8 * grip_dt);
            car.spin = approach(car.spin, 0., (2. + 2.5 * car.spin.abs()) * grip_dt);
            for _ in 0..4 {
                let Some((hit, point)) = self.body_contact(car.position, car.heading, Some(id))
                else {
                    break;
                };
                let incoming = car.velocity + right(point - car.position) * car.spin;
                let impulse = if let Some(other) = hit.parked {
                    let striker = parked_spec(id);
                    let lever = right(point - car.position).dot(hit.normal);
                    let change =
                        self.shunt_parked(other, point, hit.normal, incoming, striker, lever);
                    car.spin = (car.spin + lever * change * striker.mass / striker.inertia)
                        .clamp(-3.5, 3.5);
                    change
                } else {
                    car.spin *= 0.35;
                    (-car.velocity.dot(hit.normal)).max(0.)
                };
                car.velocity += hit.normal * impulse;
                car.position += hit.normal * (hit.depth + 0.001);
            }
            // hold the last valid transform in a gap tighter than a car.
            if self
                .body_contact(car.position, car.heading, Some(id))
                .is_some()
            {
                car = Parked {
                    velocity: Vec2::ZERO,
                    spin: 0.,
                    ..old
                };
            }
            if car.velocity.length_squared() < 0.0001 {
                car.velocity = Vec2::ZERO;
            }
            let place = place(self);
            self.pushed[place].1 = car;
        }
    }

    fn resolve_contacts(&mut self, previous: (Vec2, f32)) {
        for _ in 0..4 {
            let hit = if self.walking {
                self.local_contact(self.position, WALK_RADIUS, None)
                    .map(|c| (c, self.position))
            } else {
                self.body_contact(self.position, self.heading, None)
            };
            let Some((c, point)) = hit else { return };
            let closing = (-self.velocity.dot(c.normal)).max(0.);
            if let Some(id) = c.parked.filter(|_| !self.walking) {
                let spec = Spec::road(self.motor.car());
                let arm = right(point - self.position);
                let incoming = self.velocity + arm * self.yaw_rate;
                let lever = arm.dot(c.normal);
                let impulse = self.shunt_parked(id, point, c.normal, incoming, spec, lever);
                self.yaw_rate =
                    (self.yaw_rate + lever * impulse * spec.mass / spec.inertia).clamp(-2.8, 2.8);
                self.velocity += c.normal * impulse;
                self.position += c.normal * (c.depth + 0.001);
                self.impact = self.impact.max(((closing - 0.6) / 12.).clamp(0., 1.));
                continue;
            }
            if !self.walking {
                if c.prop
                    .is_some_and(|prop| self.strike_prop(prop.id, prop.mass, closing, c.normal))
                {
                    continue;
                }
                self.impact = self.impact.max(((closing - 0.8) / 11.).clamp(0., 1.));
            }
            self.position += c.normal * (c.depth + 0.001);
            // keep sideways momentum on a scrape. hard hits scrub speed,
            // compress the front and give a short rebound away from the wall.
            self.velocity += c.normal * closing;
            if !self.walking
                && self.steering.abs() < 0.05
                && self.velocity.length_squared() < 0.012
                && self.forward().dot(c.normal).abs() > 0.8
            {
                // keeping the tangential part of each attempted translation
                // would creep down the wall even with zero exit velocity.
                (self.position, self.heading) = previous;
                self.velocity = Vec2::ZERO;
                self.yaw_rate = 0.;
            }
            if !self.walking && closing > 4. {
                let severity = ((closing - 4.) / 18.).min(1.);
                self.velocity *= 1. - severity * 0.28;
                self.velocity += c.normal * (severity * 1.8);
                self.yaw_rate *= 1. - severity;
                self.transfer = -severity * 9.81;
            }
        }
        // a turn wedged between opposing faces cannot be resolved by translation.
        (self.position, self.heading) = previous;
        self.velocity = Vec2::ZERO;
    }
}

fn segment_delta(point: Vec2, a: Vec2, b: Vec2) -> Vec2 {
    let edge = b - a;
    let t = (point - a).dot(edge) / edge.length_squared().max(0.000001);
    point - (a + edge * t.clamp(0., 1.))
}

fn driving_bounds() -> [f32; 4] {
    super::location::DRIVING_BOUNDS
}

fn in_driving_bounds(point: Vec2) -> bool {
    let [north, east, south, west] = driving_bounds();
    (north..south).contains(&point.x) && (east..west).contains(&point.y)
}

pub(crate) fn in_district(p: Vec2) -> bool {
    p.x >= BOUNDS[0] && p.y >= BOUNDS[1] && p.x <= BOUNDS[2] && p.y <= BOUNDS[3]
}

fn on_road(ground: &Ground, point: Vec2) -> bool {
    if super::location::REGIONAL && !in_district(point) {
        return true;
    }
    ground.around(point).is_some_and(|near| {
        near.roads().any(|[x, z, u, v, width]| {
            segment_delta(point, Vec2::new(x, z), Vec2::new(u, v)).length_squared() <= width * width
        })
    })
}

struct Contact {
    normal: Vec2,
    depth: f32,
    prop: Option<Prop>,
    parked: Option<u32>,
}

fn deepest(hit: &mut Option<Contact>, c: Contact) {
    if c.depth > 0. && hit.as_ref().is_none_or(|old| c.depth > old.depth) {
        *hit = Some(c);
    }
}

fn circle(hit: &mut Option<Contact>, delta: Vec2, radius: f32) {
    if delta.length_squared() < radius * radius {
        let d = delta.length();
        let normal = if d > 0. { delta / d } else { Vec2::X };
        deepest(
            hit,
            Contact {
                normal,
                depth: radius - d,
                prop: None,
                parked: None,
            },
        );
    }
}

fn crosses(p: Vec2, a: Vec2, b: Vec2) -> bool {
    (a.y > p.y) != (b.y > p.y) && p.x < a.x + (b.x - a.x) * (p.y - a.y) / (b.y - a.y)
}

fn grass(ground: &Ground, p: Vec2) -> bool {
    // mapped streets and paths take precedence over the park containing them.
    let Some(near) = ground.around(p) else {
        return false;
    };
    near.parks().any(|polygon| {
        let mut a = Vec2::from_array(polygon[polygon.len() - 1]);
        let mut inside = false;
        for &vertex in polygon {
            let b = Vec2::from_array(vertex);
            inside ^= crosses(p, a, b);
            a = b;
        }
        inside
    }) && !on_road(ground, p)
}

fn footprint(hit: &mut Option<Contact>, p: Vec2, radius: f32, polygon: &[[f32; 2]]) {
    let mut a = Vec2::from_array(polygon[polygon.len() - 1]);
    let mut closest = p - a;
    let mut inside = false;
    for &vertex in polygon {
        let b = Vec2::from_array(vertex);
        let delta = segment_delta(p, a, b);
        if delta.length_squared() < closest.length_squared() {
            closest = delta;
        }
        inside ^= crosses(p, a, b);
        a = b;
    }
    if inside {
        deepest(
            hit,
            Contact {
                normal: -closest.normalize_or_zero(),
                depth: radius + closest.length(),
                prop: None,
                parked: None,
            },
        );
    } else {
        circle(hit, closest, radius);
    }
}

fn contact(ground: &Ground, p: Vec2, radius: f32, knocked_down: &[u32]) -> Option<Contact> {
    let mut hit = None;
    let [min_x, min_z, max_x, max_z] = driving_bounds();
    for (normal, distance) in [
        (Vec2::X, p.x - min_x),
        (-Vec2::X, max_x - p.x),
        (Vec2::Y, p.y - min_z),
        (-Vec2::Y, max_z - p.y),
    ] {
        deepest(
            &mut hit,
            Contact {
                normal,
                depth: radius - distance,
                prop: None,
                parked: None,
            },
        );
    }
    if super::location::REGIONAL && !in_district(p) {
        for [x, z, w, d, _, angle] in ground.houses(p.x, p.y) {
            let center = Vec2::new(x, z);
            if p.distance_squared(center) > (w + d + radius) * (w + d + radius) {
                continue;
            }
            let axis = Vec2::new(math::cos(angle), math::sin(angle));
            let u = axis * (w * 0.5);
            let v = right(axis) * (d * 0.5);
            let corners = [
                center - u - v,
                center + u - v,
                center + u + v,
                center - u + v,
            ];
            footprint(&mut hit, p, radius, &corners.map(|a| a.to_array()));
        }
    }
    let Some(near) = ground.around(p) else {
        return hit;
    };
    let furnished = ground.furnished();
    // the trees stay in every year. what is thinner is a post of a shelter or a sign.
    for [x, z, r] in near.obstacles().filter(|o| furnished || o[2] > 0.21) {
        circle(&mut hit, p - Vec2::new(x, z), r + radius);
    }
    let props = near.props().filter(|_| furnished);
    for prop in props.chain(ground.old_poles(p)) {
        let mut pole = None;
        circle(&mut pole, p - prop.at, prop.radius + radius);
        if let Some(c) = pole.filter(|_| knocked_down.binary_search(&prop.id).is_err()) {
            deepest(
                &mut hit,
                Contact {
                    prop: Some(prop),
                    ..c
                },
            );
        }
    }
    for outline in near.walls() {
        footprint(&mut hit, p, radius, outline);
    }
    for corners in ground.old_houses(p) {
        let mut wall = None;
        footprint(&mut wall, p, radius, corners);
        // no car comes this deep into a wall in one step. the house rose around it, so let it out.
        if let Some(c) = wall.filter(|c| c.depth < radius + 1.2) {
            deepest(&mut hit, c);
        }
    }
    hit
}

#[cfg(test)]
pub(crate) fn touches(ground: &Ground, p: Vec2, radius: f32) -> bool {
    contact(ground, p, radius, &[]).is_some()
}

#[cfg(test)]
mod tests {
    use super::super::ground::Still;
    use super::*;

    fn furniture(mass: f32) -> impl Iterator<Item = Prop> {
        Ground::all()
            .flat_map(|block| block.own_props())
            .copied()
            .filter(move |prop| prop.mass == mass)
    }
    fn cars() -> impl Iterator<Item = Still> {
        Ground::all().flat_map(|block| block.own_parked()).copied()
    }

    #[test]
    fn the_year_follows_the_speed_stays_when_held_and_ends_with_the_old_city() {
        let mut d = Driver {
            position: KING_AND_BAY,
            velocity: Vec2::X * (100. / 3.6),
            ..Driver::default()
        };
        let after = |d: &mut Driver, on, held| {
            (0..240).for_each(|_| d.travel(on, held, false, 1. / 60.));
            d.year()
        };
        assert_eq!(after(&mut d, false, 0.), 0.);
        assert!((after(&mut d, true, 0.) - 1927.).abs() < 0.1);
        d.velocity = Vec2::ZERO;
        assert!((after(&mut d, true, 1927.) - 1927.).abs() < 0.1);
        // beyond the brick streets it is today, and back inside the held year returns.
        d.position = KING_AND_BAY + Vec2::Y * 2400.;
        assert_eq!(after(&mut d, true, 1927.), 2027.);
        d.position = KING_AND_BAY;
        assert!((after(&mut d, true, 1927.) - 1927.).abs() < 0.1);
        assert_eq!(after(&mut d, true, 0.), 2027.);
        // a plane has no speed limit for its year, and flies through it everywhere.
        d.position = KING_AND_BAY + Vec2::Y * 9000.;
        (0..240).for_each(|_| d.travel(true, 1927., true, 1. / 60.));
        assert!((d.year() - 1927.).abs() < 0.1);
        d.position = KING_AND_BAY;
        // nobody walks into another year.
        d.walking = true;
        d.velocity = Vec2::X * 5.;
        assert_eq!(after(&mut d, true, 0.), 2027.);
        assert_eq!(after(&mut d, false, 1927.), 0.);
    }

    #[test]
    fn footprint_respects_concavities_and_repeated_vertices() {
        let shape = [
            [0., 0.],
            [5., 0.],
            [5., 2.],
            [2., 2.],
            [2., 5.],
            [0., 5.],
            [0., 0.],
        ];
        let mut hit = None;
        footprint(&mut hit, Vec2::new(3., 3.), 0.5, &shape);
        assert!(hit.is_none());
        footprint(&mut hit, Vec2::new(2.25, 3.), 0.5, &shape);
        let outside = hit.unwrap();
        assert_eq!(outside.normal, Vec2::X);
        assert_eq!(outside.depth, 0.25);

        let mut inside = None;
        footprint(&mut inside, Vec2::new(1.75, 3.), 0.5, &shape);
        let inside = inside.unwrap();
        assert_eq!(inside.normal, Vec2::X);
        assert_eq!(inside.depth, 0.75);
    }

    #[test]
    fn district_limits_block_both_a_walker_and_a_car() {
        let [x, z, u, v] = driving_bounds();
        let ground = Ground::default();
        for radius in [WALK_RADIUS, CAR_RADIUS] {
            for p in [
                Vec2::new(x, 0.),
                Vec2::new(0., z),
                Vec2::new(u, 0.),
                Vec2::new(0., v),
            ] {
                assert!(contact(&ground, p, radius, &[]).is_some());
            }
        }
    }

    #[test]
    fn blocked_drivers_door_uses_the_other_side() {
        // pick an empty stretch along the district edge as the map expands.
        let free = |p, radius| contact(&Ground::default(), p, radius, &[]).is_none();
        let bounds = driving_bounds();
        let at_edge = ((bounds[1] as i32 + 5)..(bounds[3] as i32 - 5))
            .map(|z| Vec2::new(bounds[0] + CAR_RADIUS + 0.1, z as f32))
            .find(|&p| {
                [p, p + Vec2::Y * AXLE, p - Vec2::Y * AXLE]
                    .iter()
                    .all(|&c| free(c, CAR_RADIUS))
                    && free(p + Vec2::X * 1.85, WALK_RADIUS)
            })
            .unwrap();
        let mut driver = Driver {
            position: at_edge,
            car: at_edge,
            heading: 0.,
            car_heading: 0.,
            ..Driver::default()
        };
        assert!(driver.change_mode());
        assert!(driver.position.x > at_edge.x + CAR_RADIUS);
        assert!(free(driver.position, WALK_RADIUS));
        assert!(driver.change_mode());
        assert_eq!(driver.position, at_edge);
    }

    #[test]
    fn pedestrian_cannot_walk_through_the_parked_car() {
        let mut driver = Driver::default();
        assert!(driver.change_mode());
        let offset = driver.car - driver.position;
        driver.heading = math::atan2(offset.x, -offset.y);
        for _ in 0..90 {
            driver.step(Vec2::Y, Brake::Released, false, 1. / 60.);
        }
        let gap = driver.position.distance(driver.car);
        assert!(gap >= driver.motor.car().half_width + WALK_RADIUS && gap < 1.35);
        assert!(driver.change_mode());
        assert_eq!(driver.position, START);
    }

    #[test]
    fn the_roundhouse_lawn_loads_only_the_wheels_that_leave_the_path() {
        if crate::location::REGIONAL {
            return;
        }
        // a free-rolling car on level ground. isolate contact from map collisions.
        let coast = |x, z| {
            let mut d = Driver::default();
            d.heading = 0.;
            d.position = Vec2::new(x, z);
            d.velocity = d.forward() * 22.;
            for _ in 0..30 {
                d.drive(Vec2::ZERO, Brake::Released, false, 1. / 60.);
            }
            d
        };
        let path = coast(-119., -424.);
        let edge = coast(-115.5, -424.);
        let lawn = coast(-117., -435.);
        assert!(path.velocity.length() > edge.velocity.length() + 0.1);
        assert!(edge.velocity.length() > lawn.velocity.length() + 0.1);
        assert!(path.yaw_rate.abs() < 0.001 && lawn.yaw_rate.abs() < 0.001);
        assert!(
            edge.yaw_rate > 0.001,
            "right wheels on the lawn, yaw {}",
            edge.yaw_rate
        );
    }

    #[test]
    fn straight_line_speed_is_the_same_on_either_side_of_the_curb() {
        for vehicle in ["sedan", "gt", "track", "trail"] {
            let mut road = Driver::default();
            let mut sidewalk = Driver::default();
            for car in [&mut road, &mut sidewalk] {
                car.heading = 0.;
                car.configure(vehicle);
            }
            // isolate the drivetrain from the single impact and any obstacles.
            for _ in 0..1800 {
                road.drive(Vec2::Y, Brake::Released, true, 1. / 60.);
                sidewalk.drive(Vec2::Y, Brake::Released, false, 1. / 60.);
                assert_eq!(road.velocity, sidewalk.velocity, "{vehicle}");
            }
            let top = if vehicle == "track" { 6 } else { 5 };
            assert_eq!(sidewalk.gear, top, "{vehicle}");
        }
    }

    #[test]
    fn steady_acceleration_climbs_the_gears_without_chatter() {
        // hold the contact patch on asphalt to isolate transmission behavior.
        let mut d = Driver::default();
        let mut gear = 1;
        let mut shifts = 0;
        for _ in 0..1200 {
            d.drive(Vec2::Y, Brake::Released, true, 1. / 60.);
            d.update_rpm(1. / 60.);
            assert!((IDLE..=d.motor.car().rpm).contains(&d.rpm));
            if d.gear != gear {
                assert_eq!(d.gear, gear + 1);
                shifts += 1;
                gear = d.gear;
            }
        }
        assert_eq!(shifts, 3);
        assert!(
            (45.0..=54.).contains(&d.signed_speed()),
            "{}",
            d.signed_speed()
        );
    }

    #[test]
    fn full_throttle_and_abs_on_level_tarmac() {
        // reference from 85cc0ab.
        const DT: f32 = 1. / 60.;
        for (id, seconds, metres) in [
            ("track", 3.08, 24.2),
            ("gt", 3.6, 25.8),
            ("sedan", 4.83, 28.1),
            ("trail", 5.98, 30.9),
        ] {
            let mut driver = Driver::default();
            driver.configure(id);
            let mut time = 0.;
            while driver.signed_speed() < 100. / 3.6 && time < 6. {
                driver.drive(Vec2::Y, Brake::Released, true, DT);
                time += DT;
            }
            assert!(
                (time - seconds).abs() < seconds * 0.08,
                "{id} 0-100 took {time}s"
            );
            assert!(driver.gear > 1);
            driver.velocity = driver.forward() * (100. / 3.6);
            let mut distance = 0.;
            for _ in 0..240 {
                let start = driver.signed_speed();
                if start == 0. {
                    break;
                }
                driver.drive(-Vec2::Y, Brake::Released, true, DT);
                let end = driver.signed_speed();
                assert!(end >= 0. && end < start, "{id}: {start} to {end}");
                distance += 0.5 * (start + end) * DT;
            }
            assert_eq!(driver.signed_speed(), 0.);
            assert!((distance - metres).abs() < 0.8, "{id} stop {distance}m");
        }
    }

    #[test]
    fn rapid_steering_reversals_on_wet_and_dry_pavement_remain_recoverable() {
        for id in ["gt", "track", "sedan", "trail"] {
            for weather in ["clear", "rain", "snow"] {
                for pace in [18., 35., 55.] {
                    let mut car = Driver::default();
                    car.configure(id);
                    car.set_weather(weather);
                    car.velocity = car.forward() * pace;
                    for tick in 0..300 {
                        let input = match tick {
                            0..34 => Vec2::new(1., 1.),
                            34..61 => Vec2::new(-1., -0.8),
                            61..92 => Vec2::new(1., 0.7),
                            92..108 => Vec2::new(-1., 0.5),
                            _ => Vec2::ZERO,
                        };
                        car.drive(input, Brake::Released, true, 1. / 60.);
                        let slip = math::atan2(
                            car.velocity.dot(right(car.forward())),
                            car.velocity.dot(car.forward()),
                        );
                        assert!(
                            slip.abs().to_degrees() < 9.,
                            "{id} {weather} at {pace}m/s, {tick}, slip {slip}"
                        );
                    }
                    assert!(
                        car.yaw_rate.abs() < 0.01
                            && car.velocity.dot(right(car.forward())).abs() < 0.12
                    );
                }
            }
        }
    }

    #[test]
    fn steering_softens_taps_and_partial_input_but_keeps_full_lock() {
        for sign in [-1., 1.] {
            let mut car = Driver::default();
            let mut steer = |input: f32, ticks| {
                for _ in 0..ticks {
                    car.drive(Vec2::new(sign * input, 0.), Brake::Released, true, 1. / 60.);
                }
                sign * car.steering
            };
            assert!((0.38..0.45).contains(&steer(1., 6)));
            assert_eq!(steer(0., 4), 0.);
            assert!((0.21..0.23).contains(&steer(0.25, 6)));
            assert_eq!(steer(1., 15), 1.);
            assert_eq!(steer(0., 10), 0.);
        }
    }

    #[test]
    fn increasing_pressure_slows_each_car_while_turning() {
        // hold the same turn on dry tarmac, then brake for one second with
        // the analogue trigger. repeat without steering or pedal history.
        for (selection, kmh, stick, lead) in [
            ("track", 155., 0.333, 36),
            ("gt", 160., 0.333, 24),
            ("sedan", 195., 0.495, 24),
            ("trail", 215., 0.333, 24),
        ] {
            for sign in [-1., 1.] {
                let mut previous = kmh;
                for step in 15..=20 {
                    let pressure = step as f32 / 20.;
                    let mut d = Driver::default();
                    d.configure(selection);
                    d.velocity = d.forward() * (kmh / 3.6);
                    for tick in 0..lead + 60 {
                        let pedal = if tick < lead { 0. } else { -pressure };
                        d.drive(
                            Vec2::new(stick * sign, pedal),
                            Brake::Released,
                            true,
                            1. / 60.,
                        );
                    }
                    let exit = d.velocity.length() * 3.6;
                    assert_eq!(d.brake, pressure);
                    assert_eq!(d.handbrake, 0.);
                    assert!(sign * d.yaw_rate > 0.);
                    assert!(
                        exit < previous,
                        "{selection} at {kmh} km/h, steer {sign}, brake {pressure}, {previous} to {exit}"
                    );
                    previous = exit;
                }
            }
        }
    }

    #[test]
    fn the_service_brake_overrides_drive_and_holds_without_reversing() {
        for speed in [12., -8., 0.] {
            let mut d = Driver::default();
            d.velocity = d.forward() * speed;
            d.gear = if speed < 0. { -1 } else { 1 };
            for _ in 0..120 {
                d.drive(Vec2::new(0.3, 1.), Brake::Service, true, 1. / 60.);
                assert_eq!(d.throttle, 0.);
                assert_eq!(d.handbrake, 0.);
                assert_eq!(d.brake, 1.);
                assert!(d.signed_speed() * speed >= 0.);
            }
            assert_eq!(d.velocity, Vec2::ZERO);
            assert_eq!(d.yaw_rate, 0.);
        }
    }

    #[test]
    fn a_sliding_car_stays_in_drive_and_stops_under_held_throttle() {
        for start in 108..=123 {
            for angle in [-0.35, 0.35] {
                let mut driver = Driver::default();
                driver.velocity = driver.forward() * (start as f32 * 0.1);
                for _ in 0..145 {
                    driver.drive(Vec2::new(angle, 0.93), Brake::Hand, true, 1. / 60.);
                    assert!(driver.gear > 0);
                    assert_eq!(driver.throttle, 0.);
                }
                assert_eq!(driver.velocity, Vec2::ZERO);
            }
        }
    }

    #[test]
    fn steering_is_tighter_at_city_speeds_and_recovers_from_a_slide() {
        fn turn(speed: f32, brake: Brake) -> Driver {
            let mut d = Driver::default();
            d.velocity = d.forward() * speed;
            for _ in 0..25 {
                d.drive(Vec2::X, brake, true, 1. / 60.);
            }
            d
        }
        let city = turn(12., Brake::Released);
        let highway = turn(38., Brake::Released);
        assert!(city.heading - HEADING > (highway.heading - HEADING) * 1.5);
        let mut drifting = turn(15., Brake::Hand);
        let sideways = |d: &Driver| d.velocity.dot(right(d.forward())).abs();
        assert!(sideways(&drifting) > 1.7 && drifting.rear_slip > 3.);
        assert!(drifting.yaw_rate > 1.5);
        for _ in 0..45 {
            drifting.drive(Vec2::ZERO, Brake::Released, true, 1. / 60.);
        }
        assert!(sideways(&drifting) < 0.2);
        assert!(drifting.signed_speed() > 4.);
    }

    #[test]
    fn countersteer_catches_a_rear_lock_slide_in_both_directions() {
        for sign in [-1., 1.] {
            let run = |counter: bool| {
                let mut car = Driver::default();
                car.velocity = car.forward() * 16.;
                for _ in 0..22 {
                    car.drive(Vec2::new(sign, 0.), Brake::Hand, true, 1. / 60.);
                }
                let steer = if counter { -sign * 0.55 } else { sign * 0.7 };
                for _ in 0..23 {
                    car.drive(Vec2::new(steer, 0.7), Brake::Released, true, 1. / 60.);
                }
                car.velocity.dot(right(car.forward())).abs()
            };
            assert!(
                run(true) < run(false) * 0.5,
                "{} vs {}",
                run(true),
                run(false)
            );
        }
    }

    #[test]
    fn power_slides_build_and_catch_without_rear_lock() {
        for sign in [-1., 1.] {
            let mut car = Driver::default();
            car.velocity = car.forward() * 12.5;
            let power = Vec2::new(sign, 1.);
            let side = |d: &Driver| d.velocity.dot(right(d.forward())).abs();
            for _ in 0..30 {
                car.drive(power, Brake::Released, true, 1. / 60.);
            }
            let angle = math::atan2(side(&car), car.velocity.dot(car.forward()));
            assert!((0.095..0.19).contains(&angle), "angle {angle}");
            assert!(car.rear_slip > 1. && car.yaw_rate * sign > 0.6);
            for _ in 0..180 {
                car.drive(power, Brake::Released, true, 1. / 60.);
                assert!(side(&car) < 3.5, "sideways speed {}", side(&car));
            }
            for _ in 0..30 {
                car.drive(Vec2::ZERO, Brake::Released, true, 1. / 60.);
            }
            assert!(side(&car) < 0.2);
        }
    }

    #[test]
    fn street_slide_timing() {
        // reference from 85cc0ab. turn under power for half a second, then
        // countersteer for 12 ticks. measure 4 degrees out and 2 degrees back.
        for (kmh, weather, brake, degrees, onset, recovery) in [
            (40., "clear", Brake::Hand, 26.2, 12, 20),
            (60., "clear", Brake::Hand, 21.2, 13, 24),
            (90., "clear", Brake::Hand, 14.4, 16, 26),
            (60., "rain", Brake::Hand, 19.5, 14, 27),
            (60., "snow", Brake::Hand, 16.9, 14, 38),
            (60., "clear", Brake::Released, 5.7, 21, 8),
            (60., "rain", Brake::Released, 6., 21, 10),
            (60., "snow", Brake::Released, 6.7, 20, 15),
        ] {
            let mut d = Driver::default();
            d.set_weather(weather);
            d.velocity = d.forward() * (kmh / 3.6);
            let mut start = None;
            let mut caught = None;
            for tick in 1_i32..=90 {
                let (input, lever) = match tick {
                    1..=30 => (Vec2::ONE, brake),
                    31..=42 => (Vec2::new(-1., 1.), Brake::Released),
                    _ => (Vec2::ZERO, Brake::Released),
                };
                d.drive(input, lever, true, 1. / 60.);
                let slide = math::atan2(
                    -d.velocity.dot(right(d.forward())),
                    d.velocity.dot(d.forward()),
                )
                .to_degrees();
                if slide >= 4. {
                    start.get_or_insert(tick);
                }
                if tick == 30 {
                    assert!(
                        (slide - degrees).abs() < (degrees * 0.1).max(0.8),
                        "{weather} {kmh} km/h, slide {slide}"
                    );
                } else if tick > 30 && slide.abs() < 2. {
                    caught.get_or_insert(tick - 30);
                }
            }
            assert!(
                (start.unwrap() - onset).abs() <= 3,
                "{weather} {kmh} km/h, onset {start:?}"
            );
            assert!(
                (caught.unwrap() - recovery).abs() <= 3,
                "{weather} {kmh} km/h, recovery {caught:?}"
            );
        }
    }

    #[test]
    fn a_drift_carries_the_car_into_the_corner() {
        // reference from 85cc0ab. turn right on the hand brake for half a
        // second, then let go of everything. 0.4 s later the car must travel
        // to the right as well, not only point there.
        for (kmh, weather, nose, course) in [
            (40., "clear", 35.4, 34.6),
            (60., "clear", 31.5, 28.),
            (90., "clear", 22.6, 16.9),
            (60., "rain", 28.8, 21.6),
            (60., "snow", 24.2, 12.),
        ] {
            for sign in [-1., 1.] {
                let mut d = Driver::default();
                d.set_weather(weather);
                let (ahead, aside) = (d.forward(), right(d.forward()));
                let heading = d.heading;
                d.velocity = ahead * (kmh / 3.6);
                for _ in 0..30 {
                    d.drive(Vec2::new(sign, 1.), Brake::Hand, true, 1. / 60.);
                }
                for _ in 0..24 {
                    d.drive(Vec2::ZERO, Brake::Released, true, 1. / 60.);
                }
                let turned = sign * (d.heading - heading).to_degrees();
                let path =
                    sign * math::atan2(d.velocity.dot(aside), d.velocity.dot(ahead)).to_degrees();
                assert!(
                    (turned - nose).abs() < 2. && (path - course).abs() < 2.,
                    "{weather} {kmh} km/h, nose {turned}, path {path}"
                );
            }
        }
    }

    #[test]
    fn a_lift_slows_the_car_and_lets_it_turn_tightly() {
        // reference from 85cc0ab: the speed two seconds after a lift at
        // 100 km/h, and the turn after two seconds of full lock from 80 km/h.
        for (id, radius) in [("gt", 16.), ("sedan", 17.)] {
            let after = |kmh: f32, input| {
                let mut d = Driver::default();
                d.configure(id);
                d.velocity = d.forward() * (kmh / 3.6);
                for _ in 0..120 {
                    d.drive(input, Brake::Released, true, 1. / 60.);
                }
                d
            };
            let speed = after(100., Vec2::ZERO).velocity.length() * 3.6;
            assert!((speed - 84.).abs() < 1.5, "{id} rolls at {speed} km/h");
            let turn = after(80., Vec2::X);
            let turned = turn.velocity.length() / turn.yaw_rate;
            assert!((turned - radius).abs() < 2., "{id} turns in {turned} m");
        }
    }

    #[test]
    fn the_gas_pulls_the_car_out_of_a_hand_brake_slide() {
        for kmh in [40., 60., 90.] {
            let mut d = Driver::default();
            d.velocity = d.forward() * (kmh / 3.6);
            for _ in 0..30 {
                d.drive(Vec2::ONE, Brake::Hand, true, 1. / 60.);
            }
            let slow = d.velocity.length();
            for _ in 0..12 {
                d.drive(Vec2::new(-1., 1.), Brake::Released, true, 1. / 60.);
            }
            let out = d.velocity.length();
            assert!(out > slow - 0.3, "{kmh} km/h, {slow} to {out}");
        }
    }

    #[test]
    fn a_bollard_gives_way_before_a_lamp_and_each_falls_once() {
        // some surveys contain no bollards. use a second number with the mass
        // of one, so every city exercises the same impact threshold.
        let Prop { id: lamp, at, .. } = furniture(1.).next().unwrap();
        let bollard = lamp + 1;
        let mut driver = Driver {
            velocity: Vec2::new(0., -3.5),
            ..Driver::default()
        };
        assert!(!driver.strike_prop(lamp, 1., 3.5, Vec2::Y));
        assert!(driver.strike_prop(bollard, 0.6, 3.5, Vec2::Y));
        assert!(!driver.strike_prop(bollard, 0.6, 3.5, Vec2::Y));
        driver.velocity = Vec2::new(2., -7.);
        assert!(driver.strike_prop(lamp, 1., 7., Vec2::Y));
        assert_eq!(
            driver.broken,
            format!("{bollard},0.000,-3.500,0.000,1.000;{lamp},2.000,-7.000,0.000,1.000")
        );
        let left = contact(&driver.ground, at, WALK_RADIUS, &driver.knocked_down);
        assert!(left.and_then(|c| c.prop).is_none_or(|prop| prop.id != lamp));
    }

    #[test]
    fn a_signal_resists_a_tap_but_leaves_no_solid_pole_after_a_crash() {
        if super::super::location::REGIONAL {
            return;
        }
        let pole = Vec2::new(-16.14, -326.5);
        let Prop { id, radius: r, .. } = furniture(1.3).find(|prop| prop.at == pole).unwrap();
        for speed in [2., 15.] {
            let mut driver = Driver {
                position: pole + Vec2::Y * (AXLE + CAR_RADIUS + r + 0.001),
                heading: 0.,
                velocity: -Vec2::Y * speed,
                ..Driver::default()
            };
            driver.step(Vec2::Y, Brake::Released, false, 1. / 60.);
            if speed < 3. {
                assert!(driver.broken.is_empty());
                assert!(driver.knocked_down.is_empty());
            } else {
                assert!(driver.broken.starts_with(&format!("{id},")));
                assert!(driver.velocity.y < -10.);
                assert!(contact(&driver.ground, pole, CAR_RADIUS, &driver.knocked_down).is_none());
            }
        }
    }

    #[test]
    fn walking_and_low_speed_taps_cannot_knock_down_a_lamp() {
        // a driver knows the streets around the start. take a lamp there with room for a car.
        let free = Driver::default();
        let Prop {
            at: lamp,
            radius: r,
            ..
        } = furniture(1.)
            .find(|Prop { at, .. }| {
                [2., 3., 4.].iter().all(|away| {
                    free.body_contact(*at + Vec2::Y * (AXLE + away), 0., None)
                        .is_none()
                })
            })
            .unwrap();
        for walking in [false, true] {
            let radius = if walking {
                WALK_RADIUS
            } else {
                AXLE + CAR_RADIUS
            };
            let mut d = Driver {
                walking,
                position: lamp + Vec2::Y * (radius + r + 0.001),
                heading: 0.,
                velocity: -Vec2::Y * if walking { 3.2 } else { 1. },
                ..Driver::default()
            };
            d.step(Vec2::Y, Brake::Released, false, 1. / 60.);
            assert!(d.knocked_down.is_empty());
            assert!(d.broken.is_empty());
            assert!(d.position.distance(lamp) >= radius + r);
        }
    }

    #[test]
    fn straight_scrape_rotates_a_car_without_forcing_it_inside_a_building() {
        if super::super::location::REGIONAL {
            return;
        }
        let mut d = Driver::default();
        assert!(d.parked_pose().is_empty());
        for Still { id, at, angle } in cars() {
            assert!(d.body_contact(at, -angle, Some(id)).is_none(), "spawn {id}");
        }
        for _ in 0..440 {
            d.step(Vec2::Y, Brake::Released, false, 1. / 60.);
            for (id, car) in &d.pushed {
                assert!(
                    d.body_contact(car.position, car.heading, Some(*id))
                        .is_none(),
                    "overlap {id} at {:?}",
                    car.position
                );
            }
        }
        assert!(!d.parked_pose().is_empty());
        assert!(d.pushed.iter().any(|(id, car)| {
            let still = cars().find(|still| still.id == *id).unwrap();
            (car.heading + still.angle).abs() > 0.02
        }));
        assert!(d.pushed.iter().all(|(_, car)| !car.moving()));
    }

    #[test]
    fn shunts_transfer_momentum_to_the_next_car_and_stop_at_a_wall() {
        if super::super::location::REGIONAL {
            return;
        }
        let mut d = Driver::default();
        let normal = Vec2::Y;
        // two aligned cars on open ground, aimed east at the same wall as the driving test.
        let shoved = Parked {
            position: Vec2::new(-31., -352.),
            velocity: -normal * 27.,
            ..Parked::default()
        };
        let waiting = Parked {
            position: Vec2::new(-31., -357.),
            ..Parked::default()
        };
        d.pushed = vec![(0, shoved), (1, waiting)];
        for _ in 0..240 {
            d.advance_parked(1. / 60.);
            for (id, car) in &d.pushed {
                assert!(
                    d.body_contact(car.position, car.heading, Some(*id))
                        .is_none(),
                    "overlap {id} at {:?}",
                    car.position
                );
            }
        }
        assert!((-370.0..-369.0).contains(&d.pushed[1].1.position.y));
        assert!(d.pushed.iter().all(|(_, car)| !car.moving()));
    }
}
