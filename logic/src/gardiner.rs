use super::*;

#[path = "carriageways.rs"]
mod data;
#[path = "through.rs"]
mod through;

// the first two numbers also identify the lake shore ramps in saved drives.
const LANES: [&[[f32; 4]]; 6] = [
    data::LANES[0],
    data::LANES[1],
    through::LANES[0],
    through::LANES[1],
    through::LANES[2],
    through::LANES[3],
];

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

// the older exit ramps are symmetric. a through road can have a wider
// shoulder on the right than at the median, especially at a merge.
fn edge_width(index: usize, row: usize, side: f32) -> f32 {
    if index >= data::LANES.len() && side > 0. {
        through::RIGHT[index - data::LANES.len()][row]
    } else {
        LANES[index][row][3]
    }
}

// the gardiner progresses along z and the parkway along x. find the nearest
// segment around the crossing so the cross-section follows the rail on bends.
fn surface(highway: u8, p: Vec2) -> Surface {
    let road = highway as usize - 1;
    let lane = LANES[road];
    let span = point(lane[lane.len() - 1]) - point(lane[0]);
    let axis = usize::from(span.y.abs() > span.x.abs());
    let increasing = lane[1][axis] > lane[0][axis];
    let index = lane.partition_point(|r| (r[axis] < p[axis]) == increasing);
    let start = index.saturating_sub(5).min(lane.len() - 2);
    let end = (index + 5).min(lane.len());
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
    let side = (p - point(a)).dot(right(tangent));
    let near = edge_width(road, i, side);
    let far = edge_width(road, i + 1, side);
    Surface {
        height: a[2] + (b[2] - a[2]) * t,
        grade: (b[2] - a[2]) / direction.length(),
        side,
        limit: near + (far - near) * t - 0.22,
        tangent,
    }
}

pub(super) fn can_arrive(p: Vec2, heading: f32, highway: u8) -> bool {
    if highway == 0 || !in_district(p) {
        return false;
    }
    let Some(&lane) = LANES.get(highway as usize - 1) else {
        return false;
    };
    let start = point(lane[0]);
    let last = lane.len() - 1;
    let end = point(lane[last]);
    let margin = AXLE + CAR_RADIUS;
    if (p - start).dot((point(lane[1]) - start).normalize()) < margin
        || (end - p).dot((end - point(lane[last - 1])).normalize()) < margin
    {
        return false;
    }
    let deck = surface(highway, p);
    let facing = forward(heading);
    let extent = CAR_RADIUS + AXLE * right(deck.tangent).dot(facing).abs();
    facing.dot(deck.tangent) > 0.65 && deck.side.abs() + extent <= deck.limit
}

impl Driver {
    pub(crate) fn highway_pose(&self) -> String {
        if self.highway == 0 {
            return String::new();
        }
        let deck = surface(self.highway, self.position);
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
                let through = index >= data::LANES.len();
                // at an oblique crossing each lane meets the district line
                // at a different station. switch where the regional road ends.
                if through && (in_district(last) || !in_district(self.position)) {
                    continue;
                }
                // the flat apron overlaps the street. wait until the lanes
                // have split before latching a driver onto a local ramp.
                let entry = if through { 0 } else { 2 };
                let mouth = point(lane[entry]);
                if self.position.distance_squared(mouth) > (if through { 42. * 42. } else { 16. }) {
                    continue;
                }
                let axis = (point(lane[entry + 1]) - mouth).normalize();
                let entered =
                    (last - mouth).dot(axis) <= 0. && (self.position - mouth).dot(axis) > 0.;
                let side = (self.position - mouth).dot(right(axis));
                if (through || entered)
                    && side.abs() < edge_width(index, entry, side) - 0.55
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
        let left = if self.highway as usize > data::LANES.len() {
            !in_district(self.position)
        } else {
            (self.position - start).dot(point(lane[1]) - start) < 0.
                || (self.position - end).dot(end - point(lane[n - 1])) > 0.
        };
        if left {
            self.highway = 0;
            return false;
        }
        let deck = surface(self.highway, self.position);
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
        for (index, grid) in ["295.5,244,-0.29", "-571.3,-1722,-3.114"]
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
                let road = surface(id, car.position);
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
    fn each_through_lane_carries_a_driver_between_the_two_regional_roads() {
        if super::super::super::location::REGIONAL {
            return;
        }
        assert!(!can_arrive(Vec2::ZERO, 0., 0));
        assert!(!can_arrive(Vec2::ZERO, 0., u8::MAX));
        for (n, lane) in through::LANES.iter().enumerate() {
            let id = (data::LANES.len() + n + 1) as u8;
            for offset in [-2.4, 0., 2.4] {
                let mut car = Driver::default();
                let mut last = point(lane[0]) - (point(lane[1]) - point(lane[0])).normalize() * 32.;
                let mut joined = false;
                for (i, pair) in lane.windows(2).enumerate() {
                    let a = point(pair[0]);
                    let axis = (point(pair[1]) - a).normalize();
                    car.heading = math::atan2(axis.x, -axis.y);
                    if i > 0 && i < lane.len() - 2 {
                        assert!(can_arrive(a, car.heading, id), "lane {id} at {a:?}");
                    }
                    for step in 0..10 {
                        let p =
                            a + (point(pair[1]) - a) * (step as f32 / 10.) + right(axis) * offset;
                        car.position = p;
                        let on = car.on_highway(last, DT);
                        assert_eq!(on, in_district(p), "lane {id} at {p:?} offset {offset}");
                        if on {
                            joined = true;
                            assert_eq!(car.highway, id);
                            assert!(p.distance(car.position) < 0.05);
                        }
                        last = p;
                    }
                }
                assert!(joined);
                let end = point(lane[lane.len() - 1]);
                car.position = end + (end - point(lane[lane.len() - 2])).normalize() * 32.;
                assert!(!car.on_highway(last, DT));
                assert_eq!(car.highway, 0);
            }
        }
    }

    #[test]
    fn lake_shore_through_traffic_misses_the_ramp_triggers() {
        for (start, end) in [
            (Vec2::new(295.2, 231.), Vec2::new(290.55, 196.52)),
            (Vec2::new(-571.65, -1724.44), Vec2::new(-481.31, -1417.48)),
        ] {
            let axis = (end - start).normalize();
            for offset in [-2.5, 0., 2.5] {
                let mut car = Driver::default();
                car.heading = math::atan2(axis.x, -axis.y);
                car.position = start + right(axis) * offset;
                for _ in 0..60 {
                    let last = car.position;
                    car.position += axis;
                    assert!(!car.on_highway(last, DT));
                }
            }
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
