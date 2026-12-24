// absolute road heights share a binary with the bridge renderer. the lane id
// survives stacked west span roads and the tunnel through yerba buena island.
use super::*;

const SEGMENTS: &[u8] = include_bytes!("bridges.bin");

struct Surface {
    lane: u8,
    height: f32,
    grade: f32,
    tangent: Vec2,
    side: f32,
    limit: f32,
}

fn surface(p: Vec2, facing: Vec2, current: u8) -> Option<Surface> {
    if !((-4300. ..-1500.).contains(&p.x) && (6900. ..7500.).contains(&p.y)
        || (-3200. ..900.).contains(&p.x) && (-6260. ..-500.).contains(&p.y))
    {
        return None;
    }
    let mut best = f32::MAX;
    let mut result = None;
    for row in SEGMENTS.chunks_exact(48) {
        let get = |j: usize| f32::from_le_bytes(row[j * 4..j * 4 + 4].try_into().unwrap());
        let delta = p - Vec2::new(get(0), get(1));
        if delta.x.abs() > 32. || delta.y.abs() > 32. {
            continue;
        }
        let lane = get(7) as u8;
        if current != 0 && current != lane {
            continue;
        }
        let line = Vec2::new(get(3) - get(0), get(4) - get(1));
        let length = line.length();
        let tangent = line / length;
        let along = delta.dot(tangent);
        if along < -0.3 || along > length + 0.3 {
            continue;
        }
        let alignment = tangent.dot(facing);
        let side = delta.dot(right(tangent));
        let limit = get(6);
        if side.abs() > limit + if current == 0 { 0.1 } else { 3. }
            || current == 0 && alignment.abs() < 0.52
        {
            continue;
        }
        let cost = side.abs() + (1. - alignment) * if lane >= 3 { 13. } else { 0.4 };
        if cost >= best {
            continue;
        }
        best = cost;
        let grade = (get(5) - get(2)) / length;
        result = Some(Surface {
            lane,
            height: get(2) + grade * along,
            grade,
            tangent,
            side,
            limit,
        });
    }
    result
}

pub(super) fn can_arrive(_: Vec2, _: f32, _: u8) -> bool {
    false
}

impl Driver {
    pub(crate) fn highway_pose(&self) -> String {
        if self.highway == 0 {
            return String::new();
        }
        let Some(s) = surface(self.position, self.forward(), self.highway) else {
            return String::new();
        };
        let pitch = math::atan2(s.grade * self.forward().dot(s.tangent), 1.);
        format!("{},{:.3},{:.5}", s.lane, s.height + 0.12, pitch)
    }

    // the shared drivetrain already applies grade under power and while
    // coasting. its braking path uses tyre force alone, even on steep streets.
    fn street_braking(&mut self, last: Vec2, dt: f32) {
        if self.highway != 0 || self.throttle > 0. {
            return;
        }
        let stopped = self.velocity.length_squared() < 0.05 * 0.05;
        if !stopped && self.brake == 0. {
            return;
        }
        let facing = self.forward();
        let a = last + facing * 3.;
        let b = last - facing * 3.;
        let height = |p: Vec2| super::super::location::terrain(&self.ground, p.x, p.y);
        let grade = (height(a) - height(b)) / 6.;
        if grade.abs() < 0.01 {
            return;
        }
        if stopped {
            // hold the car at rest until a pedal requests drive or reverse.
            self.velocity = Vec2::ZERO;
        } else {
            let gravity = 9.81 * grade.clamp(-0.26, 0.26) * dt;
            if self.velocity.dot(facing).abs() > gravity.abs() {
                self.velocity -= facing * gravity;
            }
        }
        self.position = last + self.velocity * dt;
    }

    pub(super) fn on_highway(&mut self, last: Vec2, dt: f32) -> bool {
        if self.walking || !self.visit.room.is_empty() {
            return false;
        }
        let Some(s) = surface(self.position, self.forward(), self.highway) else {
            self.street_braking(last, dt);
            self.highway = 0;
            return false;
        };
        // an oblique approach underneath a high deck must not join it.
        if self.highway == 0
            && self.velocity.length_squared() > 1.
            && (s.height - super::super::location::terrain(&self.ground, last.x, last.y)).abs() > 5.
        {
            return false;
        }
        self.highway = s.lane;
        let normal = right(s.tangent) * s.side.signum();
        let extent = CAR_RADIUS + AXLE * normal.dot(self.forward()).abs();
        let depth = s.side.abs() + extent - s.limit + 0.16;
        if depth > 0. {
            self.position -= normal * depth;
            let closing = self.velocity.dot(normal).max(0.);
            self.velocity -= normal * (1.05 * closing);
            self.impact = self.impact.max(((closing - 1.) / 12.).clamp(0., 1.));
            let target = s.tangent * self.forward().dot(s.tangent).signum();
            let turn = math::atan2(target.x, -target.y) - self.heading;
            self.heading += math::atan2(math::sin(turn), math::cos(turn)) * 9. * dt;
        }
        if self.velocity.length_squared() > 1. {
            self.velocity -= s.tangent * (9.81 * s.grade * dt);
        }
        true
    }
}

#[cfg(test)]
#[path = "bridge-tests.rs"]
mod tests;
