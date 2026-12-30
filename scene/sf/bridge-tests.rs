use super::*;

const DT: f32 = 1. / 60.;

// mirror the atlas pins and the nearest-section selection in bay-bridges.js.
// start at rest with no deck id, just as a drive-here arrival does.
fn start(lane: u8) -> (Driver, Vec<Vec2>) {
    let pin = match lane {
        1 => Vec2::new(-1636., 7008.),
        2 => Vec2::new(-3436., 7240.),
        3 => Vec2::new(563., -815.),
        4 => Vec2::new(-3050., -5650.),
        _ => unreachable!(),
    };
    let mut spans = Vec::new();
    for row in SEGMENTS.chunks_exact(48) {
        let get = |j: usize| f32::from_le_bytes(row[j * 4..j * 4 + 4].try_into().unwrap());
        if get(7) as u8 == lane {
            let run = Vec2::new(get(3) - get(0), get(4) - get(1)).length();
            assert!(
                (get(5) - get(2)).abs() < run * 0.1,
                "steep section at {:?}",
                (get(0), get(1))
            );
            spans.push((Vec2::new(get(0), get(1)), Vec2::new(get(3), get(4))));
        }
    }
    let progress = |p: Vec2| match lane {
        1 => -p.x,
        2 => p.x,
        3 => -p.y,
        _ => p.y,
    };
    spans.sort_by(|a, b| progress(a.0).total_cmp(&progress(b.0)));
    for pair in spans.windows(2) {
        assert_eq!(pair[0].1, pair[1].0, "gap on deck {lane}");
    }
    let index = (0..spans.len())
        .min_by(|&a, &b| {
            spans[a]
                .0
                .distance_squared(pin)
                .total_cmp(&spans[b].0.distance_squared(pin))
        })
        .unwrap();
    let (a, b) = spans[index];
    let position = (a + b) * 0.5;
    let heading = math::atan2(b.x - a.x, a.y - b.y);
    let driver = Driver {
        position,
        car: position,
        heading,
        car_heading: heading,
        ..Driver::default()
    };
    (driver, spans[index..].iter().map(|s| s.1).collect())
}

fn cross(lane: u8, minimum_distance: f32) {
    let (mut driver, path) = start(lane);
    let end = *path.last().unwrap();
    let mut target = 1;
    let mut distance = 0.;
    let mut peak: f32 = 0.;
    let mut changed_lane = false;
    let mut lateral = 0.;
    let mut height = surface(driver.position, driver.forward(), 0)
        .unwrap()
        .height;
    for _ in 0..60 * 240 {
        // steer toward a point ahead using only the normal controller inputs.
        let p = driver.position;
        while target + 1 < path.len() && path[target].distance(p) < 26. {
            target += 1;
        }
        // move one traffic lane right and back on the stacked span.
        let passing = lane >= 3 && (-1800. ..-1200.).contains(&p.y);
        lateral = approach(lateral, if passing { 3.8 } else { 0. }, 1.8 * DT);
        let tangent = (path[target] - path[target - 1]).normalize_or_zero();
        let offset = path[target] + right(tangent) * lateral - p;
        let steer = (right(driver.forward()).dot(offset.normalize_or_zero()) * 7.).clamp(-1., 1.);
        let speed = driver.signed_speed();
        let throttle = (38. - speed).clamp(0., 1.);
        let axis = Vec2::new(steer, throttle).clamp_length_max(1.);
        driver.step(axis, Brake::Released, false, DT);
        assert_eq!(
            driver.highway, lane,
            "lost deck at {p:?} after {distance} m"
        );
        let s = surface(driver.position, driver.forward(), lane).unwrap();
        if passing && s.side > 3.4 {
            changed_lane = true;
        }
        let next = driver.signed_speed();
        assert!(
            (next - speed).abs() < 0.4,
            "speed jump at {p:?}: {speed} -> {next}"
        );
        assert!(
            (s.height - height).abs() < 0.08,
            "height jump at {p:?}: {height} -> {}",
            s.height
        );
        assert!(
            s.side.abs() + CAR_RADIUS <= s.limit,
            "through rail at {p:?}"
        );
        height = s.height;
        distance += driver.position.distance(p);
        peak = peak.max(next);
        if driver.position.distance(end) < 2. {
            assert!(distance >= minimum_distance, "short crossing: {distance} m");
            assert!(peak > 35., "peak speed {peak} m/s");
            if lane >= 3 {
                assert!(
                    changed_lane && s.side.abs() < 1.,
                    "failed lane change on deck {lane}"
                );
            }
            // cross the last seam under power, then verify the handoff to land.
            for _ in 0..8 {
                driver.step(Vec2::Y, Brake::Released, false, DT);
                if driver.highway == 0 {
                    let p = driver.position;
                    let ground = driver.ground.terrain(p.x, p.y);
                    assert!((ground - height).abs() < 0.35, "exit step on deck {lane}");
                    assert!(driver.signed_speed() > 30., "blocked exit on deck {lane}");
                    eprintln!("deck {lane}: {distance:.0} m, peak {:.1} km/h", peak * 3.6);
                    return;
                }
                assert_eq!(driver.highway, lane);
            }
            panic!("failed to leave deck {lane}");
        }
    }
    panic!(
        "deck {lane} stalled after {distance} m at {:?}",
        driver.position
    );
}

#[test]
fn golden_gate_northbound() {
    cross(1, 2600.);
}
#[test]
fn golden_gate_southbound() {
    cross(2, 1850.);
}
#[test]
fn bay_bridge_eastbound() {
    cross(3, 6700.);
}
#[test]
fn bay_bridge_westbound() {
    cross(4, 6650.);
}

#[test]
fn west_span_carries_eastbound_traffic_below_westbound() {
    let p = Vec2::new(-187., -1450.);
    let east = Vec2::new(-2395., -2035.).normalize_or_zero();
    let lower = surface(p, east, 0).unwrap();
    let upper = surface(p, -east, 0).unwrap();
    assert_eq!((lower.lane, upper.lane), (3, 4));
    assert!((upper.height - lower.height - 10.).abs() < 0.2);
}

#[test]
fn rail_strikes_keep_the_car_on_its_own_deck() {
    for lane in 1..=4 {
        for side in [-1., 1.] {
            let (mut car, _) = start(lane);
            car.step(Vec2::Y, Brake::Released, false, DT);
            assert_eq!(car.highway, lane);
            let s = surface(car.position, car.forward(), lane).unwrap();
            let normal = right(s.tangent) * side;
            car.position += normal * (s.limit - CAR_RADIUS - 0.7);
            car.heading += side * 0.32;
            car.velocity = car.forward() * 27.;
            for _ in 0..12 {
                car.step(Vec2::Y, Brake::Released, false, DT);
                assert_eq!(car.highway, lane);
                let s = surface(car.position, car.forward(), lane).unwrap();
                assert!(s.side.abs() + CAR_RADIUS <= s.limit);
                if car.impact > 0. {
                    break;
                }
            }
            assert!(car.impact > 0., "missed rail {side} on {lane}");
            assert!(car.velocity.dot(normal) <= 0.);
            assert!(car.velocity.dot(s.tangent) > 20.);
        }
    }
}

// mapped straight sections on hyde street (russian hill) and shotwell street
// (mission district). compare the same stock car in both directions and on level ground.
const HYDE: Vec2 = Vec2::new(-1057.89, 2020.54);
const UPHILL: f32 = 1.41376;
const DOWNHILL: f32 = UPHILL - std::f32::consts::PI;
const SHOTWELL: Vec2 = Vec2::new(3220.21, 1707.34);

fn street_cars(speed: f32) -> [Driver; 3] {
    [(HYDE, UPHILL), (SHOTWELL, 1.4922), (HYDE, DOWNHILL)].map(|(position, heading)| Driver {
        position,
        car: position,
        heading,
        car_heading: heading,
        velocity: forward(heading) * speed,
        ..Driver::default()
    })
}

#[test]
fn hyde_street_grade_changes_acceleration_and_coasting() {
    for (speed, pedal) in [(0., Vec2::Y), (9., Vec2::ZERO)] {
        let [up, flat, down] = street_cars(speed).map(|mut car| {
            for _ in 0..120 {
                car.step(pedal, Brake::Released, false, DT);
            }
            assert_eq!(car.highway, 0);
            assert_eq!(car.impact, 0.);
            car.signed_speed()
        });
        assert!((2.5..5.5).contains(&(flat - up)), "up {up}, level {flat}");
        assert!(
            (2.5..5.5).contains(&(down - flat)),
            "down {down}, level {flat}"
        );
        assert!(up > 0. && down > speed);
    }
}

#[test]
fn hyde_street_braking_distance_depends_on_grade() {
    for handbrake in [false, true] {
        let [up, flat, down] = street_cars(17.).map(|mut car| {
            let start = car.position;
            let (pedal, brake) = if handbrake {
                (Vec2::ZERO, Brake::Hand)
            } else {
                (-Vec2::Y, Brake::Released)
            };
            for _ in 0..180 {
                car.step(pedal, brake, false, DT);
                if car.signed_speed().abs() <= 0.05 {
                    assert_eq!(car.impact, 0.);
                    let end = car.position;
                    for _ in 0..60 {
                        car.step(Vec2::ZERO, Brake::Released, false, DT);
                    }
                    assert!(car.position.distance(end) < 0.01, "rolled after braking");
                    return end.distance(start);
                }
            }
            panic!("car did not stop from {start:?}");
        });
        assert!(
            up + 1. < flat && flat + 1. < down,
            "distances {up}, {flat}, {down}"
        );
        assert!(up > 0.7 * flat && down < 1.5 * flat);
    }
}

#[test]
fn stopped_car_holds_on_hyde_until_the_driver_selects_a_direction() {
    for direction in [-1., 1.] {
        for mut car in street_cars(0.) {
            let start = car.position;
            car.step(Vec2::ZERO, Brake::Hand, false, DT);
            for _ in 0..120 {
                car.step(Vec2::ZERO, Brake::Released, false, DT);
            }
            assert_eq!(car.position, start);
            assert_eq!(car.velocity, Vec2::ZERO);
            for _ in 0..60 {
                car.step(Vec2::Y * direction, Brake::Released, false, DT);
            }
            assert!(car.signed_speed() * direction > 1.);
        }
    }
}
