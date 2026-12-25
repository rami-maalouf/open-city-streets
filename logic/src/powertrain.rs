use super::*;

#[derive(Default, Data)]
pub(super) struct Powertrain {
    selection: String,
    contact: String,
    pub(super) damage: f32,
}

// how a car drives in the streets. the first four compare it with the sedan.
// pull and air give the real engine the pace of the street rules: its share
// of thrust, and the drag that grows with the square of the speed.
pub(super) struct Street {
    pub grip: f32,
    pub response: f32,
    pub brakes: f32,
    pub torque: f32,
    pub pull: f32,
    pub air: f32,
}

impl Powertrain {
    pub(super) fn street(&self) -> Street {
        let (grip, response, brakes, torque, pull, air) = match self.selection.split(',').next() {
            Some("track") => (1.14, 1.11, 1.16, 1.39, 1.17, 0.00028),
            Some("gt") => (1.07, 1.06, 1.09, 1.24, 1.02, 0.0006),
            Some("trail") => (0.94, 0.87, 0.91, 0.87, 0.83, 0.0006),
            _ => (1., 1., 1., 1., 0.9, 0.00092),
        };
        Street {
            grip,
            response,
            brakes,
            torque,
            pull,
            air,
        }
    }

    pub(super) fn car(&self) -> crate::road_data::RoadCar {
        use crate::road_data::{G63, GT3, M3, TOURING};
        match self.selection.split(',').next() {
            Some("track") => GT3,
            Some("sedan") => M3,
            Some("trail") => G63,
            _ => TOURING,
        }
    }
}

impl Driver {
    pub(crate) fn configure(&mut self, selection: &str) -> bool {
        if self.motor.selection == selection
            || self.velocity.length_squared() > 0.25
            || self.walking
        {
            return false;
        }
        self.stop();
        self.motor.selection = selection.to_owned();
        self.motor.damage = 0.;
        true
    }

    // the renderer owns city traffic. accept one nearby contact per event,
    // using our current velocity rather than trusting a requested speed.
    pub(crate) fn traffic_contact(&mut self, event: &str) -> bool {
        if event == self.motor.contact {
            return false;
        }
        self.motor.contact = event.to_owned();
        if self.walking || self.highway != 0 || !self.visit.room.is_empty() {
            return false;
        }
        let mut parts = event.split(',');
        let mut values = [0.; 7];
        for value in &mut values {
            let Some(n) = parts
                .next()
                .and_then(|s| s.parse::<f32>().ok())
                .filter(|n| n.is_finite())
            else {
                return false;
            };
            *value = n;
        }
        let [_, x, z, nx, nz, vx, vz] = values;
        let normal = Vec2::new(nx, nz);
        let other = Vec2::new(vx, vz);
        // older recordings stop at the other car's velocity.
        let (target, arm) = match (parts.next(), parts.next()) {
            (None, None) => (M3, 0.),
            (Some(body), Some(lever)) => {
                let target = match body.parse::<f32>() {
                    Ok(0.) => M3,
                    Ok(1.) => G63,
                    _ => return false,
                };
                let Ok(arm) = lever.parse::<f32>() else {
                    return false;
                };
                if !(0.0..=2.65).contains(&arm.abs()) {
                    return false;
                }
                (target, arm)
            }
            _ => return false,
        };
        // earlier city builds only recorded the player's contact arm.
        let (other_arm, spin) = match (parts.next(), parts.next()) {
            (None, None) => (0., 0.),
            (Some(other_arm), Some(spin)) => {
                let (Ok(arm), Ok(rate)) = (other_arm.parse::<f32>(), spin.parse::<f32>()) else {
                    return false;
                };
                if !(0.0..=2.65).contains(&arm.abs()) || !(0.0..=2.).contains(&rate.abs()) {
                    return false;
                }
                (arm, rate)
            }
            _ => return false,
        };
        if parts.next().is_some()
            || self.position.distance_squared(Vec2::new(x, z)) > 7. * 7.
            || !(0.99..=1.01).contains(&normal.length_squared())
            || other.length_squared() > 56. * 56.
        {
            return false;
        }
        let closing = (self.velocity - other).dot(normal) + arm * self.yaw_rate - other_arm * spin;
        if closing <= 0.2 {
            return false;
        }
        let car = self.motor.car();
        let inverse = 1. / car.mass
            + 1. / target.mass
            + arm * arm / car.inertia
            + other_arm * other_arm / target.inertia;
        let impulse = (1.12 * closing / inverse / car.mass).min(40.);
        self.velocity -= normal * impulse;
        self.yaw_rate = (self.yaw_rate - arm * impulse * car.mass / car.inertia).clamp(-2., 2.);
        self.impact = self.impact.max((impulse / 12.).min(1.));
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn opposing_rotation_changes_the_contact_speed_and_impulse() {
        for spin in [-1.2, 0., 1.2] {
            let mut driver = Driver::default();
            driver.position = Vec2::ZERO;
            driver.heading = 0.;
            driver.velocity = Vec2::new(0., -19.);
            let event = format!("123,1.1,-4,0,-1,0,-5,0,-0.5,0.6,{spin}");
            assert!(driver.traffic_contact(&event));
            let car = driver.motor.car();
            let impulse = 1.12 * (14. - 0.6 * spin)
                / (1. / car.mass + 1. / M3.mass + 0.25 / car.inertia + 0.36 / M3.inertia);
            assert!((19. - driver.signed_speed() - impulse / car.mass).abs() < 0.001);
            let expected = (0.5 * impulse / car.inertia).min(2.);
            assert!((driver.yaw_rate - expected).abs() < 0.001);
        }
    }

    #[test]
    fn incomplete_and_invalid_traffic_events_do_not_move_the_car() {
        let mut driver = Driver::default();
        driver.position = Vec2::ZERO;
        driver.heading = 0.;
        driver.velocity = Vec2::new(0., -19.);
        for extra in [",0", ",0,0,1", ",0,0,1,3", ",0,0,NaN,0", ",0,0,1,0,2"] {
            assert!(!driver.traffic_contact(&format!("123,0,-4,0,-1,0,-5{extra}")));
            assert_eq!(driver.signed_speed(), 19.);
        }
        assert!(driver.traffic_contact("123,0,-4,0,-1,0,-5"));
    }

    #[test]
    fn moving_traffic_shares_the_normal_impulse_and_a_corner_strike_adds_yaw() {
        for (suv, target) in [(0, M3), (1, G63)] {
            for arm in [0., 0.2, -0.2, 0.65, -0.65] {
                let mut driver = Driver::default();
                driver.position = Vec2::ZERO;
                driver.heading = 0.;
                driver.velocity = Vec2::new(0., -19.);
                let event = format!("123,0,-4,0,-1,0,-5,{suv:.5},{arm:.5}");
                assert!(driver.traffic_contact(&event));
                assert!(!driver.traffic_contact(&event));
                let player = driver.motor.car();
                let impulse =
                    1.12 * 14. / (1. / player.mass + 1. / target.mass + arm * arm / player.inertia);
                assert!((19. - driver.signed_speed() - impulse / player.mass).abs() < 0.001);
                let expected_yaw = (-arm * impulse / player.inertia).clamp(-2., 2.);
                assert!((driver.yaw_rate - expected_yaw).abs() < 0.001);
            }
        }
    }
}
