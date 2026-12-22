use super::*;

#[path = "carriageways.rs"]
mod data;
use data::LANES;

struct Surface {
    height: f32,
    grade: f32,
    side: f32,
    limit: f32,
    tangent: Vec2,
}

fn point(row: [f32; 4]) -> Vec2 {
    Vec2::new(row[0], row[1])
}

// both carriageways progress monotonically along z. sample the closest of
// neighbouring segments so the cross-section still follows the rail on bends.
fn surface(lane: &[[f32; 4]], p: Vec2) -> Surface {
    let increasing = lane[1][1] > lane[0][1];
    let index = lane.partition_point(|r| (r[1] < p.y) == increasing);
    let start = index.saturating_sub(3).min(lane.len() - 2);
    let end = (index + 3).min(lane.len());
    let mut distance = f32::MAX;
    let mut best = (start, 0.);
    for i in start..end - 1 {
        let a = point(lane[i]);
        let delta = point(lane[i + 1]) - a;
        let t = ((p - a).dot(delta) / delta.length_squared()).clamp(0., 1.);
        let square = (p - a - delta * t).length_squared();
        if square < distance {
            distance = square;
            best = (i, t);
        }
    }
    let (i, t) = best;
    let (a, b) = (lane[i], lane[i + 1]);
    let direction = point(b) - point(a);
    let tangent = direction.normalize();
    Surface {
        height: a[2] + (b[2] - a[2]) * t,
        grade: (b[2] - a[2]) / direction.length(),
        side: (p - point(a)).dot(right(tangent)),
        limit: a[3] + (b[3] - a[3]) * t - 0.22,
        tangent,
    }
}

pub(super) fn can_arrive(p: Vec2, heading: f32, highway: u8) -> bool {
    let lane = LANES[highway as usize - 1];
    let start = point(lane[0]);
    let last = lane.len() - 1;
    let end = point(lane[last]);
    let margin = AXLE + CAR_RADIUS;
    if (p - start).dot((point(lane[1]) - start).normalize()) < margin
        || (end - p).dot((end - point(lane[last - 1])).normalize()) < margin
    {
        return false;
    }
    let deck = surface(lane, p);
    let facing = forward(heading);
    let extent = CAR_RADIUS + AXLE * right(deck.tangent).dot(facing).abs();
    facing.dot(deck.tangent) > 0.65 && deck.side.abs() + extent <= deck.limit
}

impl Driver {
    pub(crate) fn highway_pose(&self) -> String {
        if self.highway == 0 {
            return String::new();
        }
        let deck = surface(LANES[self.highway as usize - 1], self.position);
        let pitch = math::atan2(deck.grade * self.forward().dot(deck.tangent), 1.);
        format!("{},{:.3},{:.5}", self.highway, deck.height, pitch)
    }

    pub(super) fn on_highway(&mut self, last: Vec2, dt: f32) -> bool {
        if super::super::location::REGIONAL || self.walking || !self.visit.room.is_empty() {
            return false;
        }
        // crossing the signed entry line joins the deck. merely driving
        // beneath an overpass or entering a race beneath it never changes level.
        if self.highway == 0 {
            for (index, lane) in LANES.iter().enumerate() {
                let mouth = point(lane[0]);
                if self.position.distance_squared(mouth) > 16. {
                    continue;
                }
                let axis = (point(lane[1]) - mouth).normalize();
                if (last - mouth).dot(axis) <= 0.
                    && (self.position - mouth).dot(axis) > 0.
                    && (self.position - mouth).dot(right(axis)).abs() < lane[0][3] - 0.55
                    && self.forward().dot(axis) > 0.65
                {
                    self.highway = (index + 1) as u8;
                    break;
                }
            }
            if self.highway == 0 {
                return false;
            }
        }
        let lane = LANES[self.highway as usize - 1];
        let start = point(lane[0]);
        let n = lane.len() - 1;
        let end = point(lane[n]);
        if (self.position - start).dot(point(lane[1]) - start) < 0.
            || (self.position - end).dot(end - point(lane[n - 1])) > 0.
        {
            self.highway = 0;
            return false;
        }
        let deck = surface(lane, self.position);
        let normal = right(deck.tangent) * deck.side.signum();
        let extent = CAR_RADIUS + AXLE * normal.dot(self.forward()).abs();
        let penetration = deck.side.abs() + extent - deck.limit;
        if penetration > 0. {
            self.position -= penetration * normal;
            let closing = self.velocity.dot(normal).max(0.);
            self.velocity -= normal * (1.06 * closing);
            self.impact = self.impact.max(((closing - 1.) / 12.).clamp(0., 1.));
            // an oblique scrape nudges the nose parallel to the barrier.
            let side = normal.dot(self.forward());
            let heading = math::atan2(deck.tangent.x, -deck.tangent.y);
            if self.forward().dot(deck.tangent) > 0.5 && side > 0. {
                let delta = heading - self.heading;
                self.heading += math::atan2(math::sin(delta), math::cos(delta)) * 9. * dt;
            }
        }
        // the transmission holds at rest, but the slope loads an accelerating car.
        if self.velocity.length_squared() > 1. {
            self.velocity -= deck.tangent * (9.81 * deck.grade * dt);
        }
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const DT: f32 = 1. / 60.;

    #[test]
    fn both_lake_shore_mouths_are_entered_by_driving_and_return_to_street_grade() {
        if super::super::super::location::REGIONAL {
            return;
        }
        for (index, grid) in ["294.47,217,-0.189", "-577.92,-1746.16,2.868"]
            .iter()
            .enumerate()
        {
            let mut car = Driver::at_grid(grid);
            assert_ne!(car.position, START);
            let id = (index + 1) as u8;
            let mut peak = 0_f32;
            let mut joined = false;
            let lane = LANES[index];
            for _ in 0..4800 {
                car.step(Vec2::Y, Brake::Released, false, DT);
                if car.highway == 0 {
                    if joined {
                        break;
                    }
                    continue;
                }
                assert_eq!(car.highway, id);
                joined = true;
                let road = surface(lane, car.position);
                peak = peak.max(road.height);
                assert!(road.side.abs() + CAR_RADIUS < road.limit + 0.09);
                assert!(!car.walking);
            }
            assert!(
                joined && peak > 11.,
                "failed to climb {grid}: {:?}",
                car.position
            );
            assert_eq!(car.highway, 0, "stalled at {:?}", car.position);
            assert!(car.position.distance(point(*lane.last().unwrap())) < 4.);
            assert!(car.highway_pose().is_empty());
        }
    }

    #[test]
    fn overpass_is_not_a_ramp_and_never_intercepts_a_car_below_it() {
        let mut car = Driver::default();
        for lane in LANES {
            let p = point(lane[lane.len() / 2]);
            car.position = p;
            car.heading = 0.;
            assert!(!car.on_highway(p + Vec2::Y * 0.5, DT));
            assert_eq!(car.highway, 0);
        }
    }

    #[test]
    fn standing_on_the_expressway_cannot_drop_the_driver_through_the_deck() {
        if super::super::super::location::REGIONAL {
            return;
        }
        let mut car = Driver::default();
        car.highway = 1;
        car.position = point(LANES[0][150]);
        car.car = car.position;
        car.step(Vec2::ZERO, Brake::Released, true, DT);
        assert!(!car.walking);
        assert!(car.highway_pose().starts_with("1,11.350"));
        car.position = point(LANES[0][0]) + Vec2::Y;
        assert!(!car.on_highway(point(LANES[0][0]), DT));
        assert_eq!(car.highway, 0);
    }
}
