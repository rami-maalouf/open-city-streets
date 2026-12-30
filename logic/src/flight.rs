use super::{
    airports::{BOUNDS, RUNWAYS},
    controller::Controls,
    ground::Ground,
    location,
};
use exact_game::*;

const CEILING: f32 = if location::REGIONAL { 8000. } else { 1600. };
const GLIDE: f32 = 0.05236;
const FINAL_SECONDS: f32 = 20.;
const AIM_POINT: f32 = 220.;
// the steady wind of the landing practice, in metres a second across the strip.
const CROSSWIND: f32 = 6.;
const DEG_TO_RAD: f32 = std::f32::consts::PI / 180.;
const GRAVITY: f32 = 9.80665;
const VERTICAL_SPEED_RESPONSE: f32 = 1.65;
const RATES: [(u8, &str); 6] = [
    (1, "rate1"),
    (2, "rate2"),
    (4, "rate4"),
    (8, "rate8"),
    (10, "rate10"),
    (20, "rate20"),
];

fn damp(from: f32, to: f32, lambda: f32, dt: f32) -> f32 {
    from + (to - from) * (1. - math::exp(-lambda * dt))
}

fn wrap_angle(angle: f32) -> f32 {
    math::atan2(math::sin(angle), math::cos(angle))
}

fn bank_load_factor(bank: f32) -> f32 {
    1. / math::cos(bank).max(0.55)
}

fn sample_turbulence(t: f32, phase: f32) -> f32 {
    math::sin(t * 1.13 + phase) * 0.46
        + math::sin(t * 2.47 + phase * 1.71) * 0.31
        + math::sin(t * 4.91 + phase * 2.39) * 0.16
        + math::sin(t * 9.17 + phase * 0.63) * 0.07
}

fn weather_turbulence(weather: &str) -> f32 {
    match weather {
        "overcast" => 0.30,
        "rain" => 0.65,
        "snow" => 0.75,
        _ => 0.08,
    }
}

#[derive(Clone, Copy)]
struct AttitudeTuning {
    upper_deg: f32,
    lower_deg: f32,
    rate_deg: f32,
    acceleration_deg: f32,
    ramp: f32,
    gain: f32,
    lag: f32,
    autopilot_deg: f32,
}

#[derive(Clone, Copy)]
struct LateralTuning {
    axis: AttitudeTuning,
    pedal_deg: f32,
}

// local flight profiles are tuned for the game's scale. speeds are metres per
// second, angles in degrees for attitude tuning and radians in flight state.
struct Profile {
    rotate: f32,
    stall: f32,
    approach: f32,
    cruise: f32,
    height: f32,
    power: f32,
    decel: f32,
    climb: f32,
    response: f32,
    turbulence: f32,
    lateral: LateralTuning,
    longitudinal: AttitudeTuning,
    half_span: f32,
    wing_height: f32,
    nose: f32,
}

const DASH: Profile = Profile {
    rotate: 58.,
    stall: 45.,
    approach: 60.,
    cruise: 112.,
    height: 420.,
    power: 4.1,
    decel: 4.8,
    climb: 0.205,
    response: 2.,
    turbulence: 1.0,
    lateral: LateralTuning {
        axis: AttitudeTuning {
            upper_deg: 30.,
            lower_deg: 30.,
            rate_deg: 22.,
            acceleration_deg: 88.,
            ramp: 0.52,
            gain: 3.2,
            lag: 0.068,
            autopilot_deg: 7.,
        },
        pedal_deg: 2.5,
    },
    longitudinal: AttitudeTuning {
        upper_deg: 27.,
        lower_deg: 21.,
        rate_deg: 22.,
        acceleration_deg: 76.,
        ramp: 0.48,
        gain: 3.4,
        lag: 0.075,
        autopilot_deg: 9.,
    },
    half_span: 14.21,
    wing_height: 4.6,
    nose: 16.4,
};

const A220: Profile = Profile {
    rotate: 71.,
    stall: 52.,
    approach: 69.,
    cruise: 141.,
    height: 610.,
    power: 3.55,
    decel: 4.1,
    climb: 0.18,
    response: 1.45,
    turbulence: 0.48,
    lateral: LateralTuning {
        axis: AttitudeTuning {
            upper_deg: 25.,
            lower_deg: 25.,
            rate_deg: 10.5,
            acceleration_deg: 32.,
            ramp: 0.70,
            gain: 2.25,
            lag: 0.094,
            autopilot_deg: 4.5,
        },
        pedal_deg: 1.2,
    },
    longitudinal: AttitudeTuning {
        upper_deg: 16.,
        lower_deg: 12.,
        rate_deg: 8.,
        acceleration_deg: 24.,
        ramp: 0.72,
        gain: 2.3,
        lag: 0.11,
        autopilot_deg: 5.,
    },
    half_span: 17.55,
    wing_height: 3.,
    nose: 19.35,
};

#[derive(Clone, Copy)]
struct Handling {
    response: f32,
    auto_level: bool,
}

impl Handling {
    fn read(raw: &str) -> Self {
        let mut fields = raw.split(',');
        let response = match fields.next().unwrap_or("") {
            "gentle" => 0.7,
            "quick" => 1.25,
            _ => 1.0,
        };
        let auto_level = !matches!(fields.next(), Some("0" | "false"));
        Self {
            response,
            auto_level,
        }
    }
}

#[derive(Clone, Copy, Default, Data)]
struct AttitudeAxis {
    angle: f32,
    rate: f32,
    held_seconds: f32,
    direction: i8,
    hold: Option<f32>,
}

impl AttitudeAxis {
    fn reset(&mut self, angle: f32) {
        self.angle = angle;
        self.rate = 0.;
        self.held_seconds = 0.;
        self.direction = 0;
        self.hold = None;
    }

    /// Integrates one positive substep and returns the normalized control-surface demand.
    #[allow(clippy::too_many_arguments)]
    fn advance(
        &mut self,
        h: f32,
        tuning: AttitudeTuning,
        response_scale: f32,
        manual_axis: f32,
        autopilot_rad: Option<f32>,
        autopilot_rate_deg: Option<f32>,
        level: bool,
        auto_level: bool,
        gust_rad: f32,
        offset_rad: f32,
        upper_cap: Option<f32>,
        lower_cap: Option<f32>,
    ) -> f32 {
        let axis = if autopilot_rad.is_none() && !level {
            manual_axis
        } else {
            0.
        };
        let rate = tuning.rate_deg * response_scale * DEG_TO_RAD;
        let acceleration = tuning.acceleration_deg * response_scale * DEG_TO_RAD;
        let mut upper = tuning.upper_deg * DEG_TO_RAD;
        let mut lower = -tuning.lower_deg * DEG_TO_RAD;
        if let Some(cap) = upper_cap {
            upper = upper.min(cap);
        }
        if let Some(cap) = lower_cap {
            lower = lower.max(cap);
        }
        if let Some(ap) = autopilot_rad {
            upper = upper.max(ap);
            lower = lower.min(ap);
        }
        let direction = if axis > 0. {
            1
        } else if axis < 0. {
            -1
        } else {
            0
        };
        // stick noise within a sustained command must not restart the input ramp.
        if direction != self.direction {
            self.held_seconds = 0.;
        }
        self.direction = direction;

        let p = self.rate;
        if autopilot_rad.is_some() || axis != 0. || auto_level {
            self.hold = None;
        } else if level {
            self.hold = Some(0.);
        } else if self.hold.is_none() {
            self.hold = Some(self.angle + (p * p.abs()) / (2. * acceleration));
        }

        let mut target = autopilot_rad.unwrap_or_else(|| self.hold.unwrap_or(0.) + offset_rad);
        let mut max_rate = if autopilot_rad.is_none() {
            rate * 0.78
        } else {
            autopilot_rate_deg.unwrap_or(tuning.autopilot_deg) * DEG_TO_RAD
        };
        if axis != 0. {
            target = axis * if axis > 0. { upper } else { -lower };
            let t = ((self.held_seconds + 0.5 * h) / tuning.ramp).min(1.);
            let authority = 0.38 + 0.62 * t * t * (3. - 2. * t);
            let recovery = ((-axis * self.angle) / (8. * DEG_TO_RAD)).clamp(0., 1.);
            max_rate = rate * authority.max(recovery);
            self.held_seconds += h;
        }
        let error = target.clamp(lower, upper) + gust_rad - self.angle;
        let desired_rate = (error * tuning.gain).clamp(-max_rate, max_rate);
        let change = (damp(p, desired_rate, 1. / tuning.lag, h) - p)
            .clamp(-acceleration * h, acceleration * h);
        self.rate += change;
        self.angle += (p + self.rate) * 0.5 * h;
        (0.42 * change / (acceleration * h) + 0.58 * self.rate / rate).clamp(-1., 1.)
    }
}

struct Runway {
    start: Vec2,
    direction: Vec2,
    length: f32,
    width: f32,
    pearson: bool,
}

impl Runway {
    fn at(index: u8) -> Self {
        let [x, z, x2, z2, width, airport] = RUNWAYS[index as usize];
        let start = Vec2::new(x, z);
        let line = Vec2::new(x2, z2) - start;
        Self {
            start,
            direction: line.normalize(),
            length: line.length(),
            width,
            pearson: airport == 1.,
        }
    }

    fn contains(&self, position: Vec2) -> bool {
        let offset = position - self.start;
        (0.0..=self.length).contains(&self.direction.dot(offset))
            && self.direction.perp_dot(offset).abs() <= self.width * 0.5
    }

    fn accepts(&self, jet: bool) -> bool {
        if jet {
            (location::REGIONAL || self.pearson) && self.length >= 1700.
        } else {
            self.length >= 1000.
        }
    }
}

// the first runway in each airport's group is the selected departure end.
fn base(jet: bool) -> u8 {
    RUNWAYS
        .iter()
        .position(|row| {
            if location::REGIONAL {
                Vec2::new(row[2] - row[0], row[3] - row[1]).length()
                    >= if jet { 1700. } else { 1000. }
            } else {
                (row[5] == 1.) == jet
            }
        })
        .expect("missing airport") as u8
}

// a flyover keeps the dropped pin and uses the closest jet-capable airport for the aircraft and runway.
fn flyover_runway(position: Vec2) -> u8 {
    let mut nearest = base(true);
    let mut distance = f32::INFINITY;
    for (i, strip) in RUNWAYS.iter().enumerate() {
        let gate = Vec2::from_array(location::GATES[strip[5] as usize]);
        let d = position.distance_squared(gate);
        if d < distance && Runway::at(i as u8).accepts(true) {
            nearest = i as u8;
            distance = d;
        }
    }
    nearest
}

// quick actions can use different strips at the same airport. explicit atlas
// selections go straight to spawn or final_approach and keep the chosen strip.
fn preferred_runways(current: u8) -> [u8; 2] {
    let airport = RUNWAYS[current as usize][5];
    location::RUNWAY_PAIRS
        .iter()
        .copied()
        .find(|pair| RUNWAYS[pair[0] as usize][5] == airport)
        .unwrap_or([current, current])
}

// these discriminants are the flight states published to the web instruments.
#[derive(Clone, Copy, Default, PartialEq, Data)]
enum Phase {
    #[default]
    Ready,
    Rolling,
    Airborne,
    Stalled,
    Landed,
    Crashed,
}

#[derive(Default, Resource)]
pub(super) struct Flight {
    active: bool,
    jet: bool,
    runway: u8,
    phase: Phase,
    position: Vec2,
    altitude: f32,
    heading: f32,
    track_heading: f32,
    pitch: f32,
    bank: f32,
    speed: f32,
    throttle: f32,
    vertical: f32,
    roll: AttitudeAxis,
    pitch_axis: AttitudeAxis,
    pedal: f32,
    nose_right: f32,
    transfer_mps: f32,
    manual_pitch: bool,
    aileron: f32,
    elevator: f32,
    rudder: f32,
    g_load: f32,
    flight_time: f32,
    departure: bool,
    guided_until_height: f32,
    return_turn: f32,
    manual_gear: Option<bool>,
    rate_index: u8,
    // the way the air moves in the landing practice. an ordinary flight has none.
    wind: Option<Vec2>,
    // how far the nose still points away from the strip after a touchdown in that wind.
    crab: f32,
}

// the last journey that was made or refused, and the place of one that waits for its map: the
// streets, or the roofs below a plane.
#[derive(Default, Resource)]
pub(super) struct Journey {
    done: String,
    goal: Option<Vec2>,
    aloft: bool,
}

fn disembark(driver: &mut super::Driver, point: Vec2, heading: f32, walking: bool) {
    driver.walking = walking;
    driver.highway = 0;
    driver.position = point;
    driver.heading = heading;
    driver.car = point
        + if walking {
            Vec2::new(math::cos(heading), math::sin(heading)) * 2.2
        } else {
            Vec2::ZERO
        };
    driver.car_heading = heading;
    driver.stop();
}

fn inside(p: Vec2) -> bool {
    let [north, east, south, west] = BOUNDS;
    (north..south).contains(&p.x) && (east..west).contains(&p.y)
}

// where a plane is and how high, while somebody flies.
pub(super) fn aloft(w: &World) -> Option<(Vec2, f32)> {
    let flight = w.resource::<Flight>();
    flight.active.then_some((flight.position, flight.altitude))
}

// the parts of the map that the page should send now, on the ground and for a plane.
pub(super) fn wanted(w: &World) -> [String; 3] {
    let driver = w.resource::<super::Driver>();
    let flight = w.resource::<Flight>();
    let journey = w.resource::<Journey>();
    // the player goes on while a journey waits.
    let ground = &driver.ground;
    let [mut streets, mut roofs, mut region] = if flight.active {
        let (p, height) = (flight.position, flight.altitude);
        [
            Vec::new(),
            ground.roofs_ahead(p, height),
            ground.region_ahead(p, Some(height)),
        ]
    } else {
        let p = driver.position;
        [
            ground.streets_ahead(p),
            Vec::new(),
            ground.region_ahead(p, None),
        ]
    };
    if let Some(goal) = journey.goal {
        if journey.aloft {
            roofs.extend(ground.roofs_ahead(goal, 0.));
        } else {
            streets.extend(ground.streets_ahead(goal));
        }
        region.extend(ground.region_ahead(goal, journey.aloft.then_some(0.)));
    }
    [streets, roofs, region].map(super::ground::names)
}

// whether the map of the place where a journey ends is still missing, and that place.
fn unknown(command: &str, ground: &Ground) -> Option<(Vec2, bool)> {
    let mut fields = command.split(',').skip(1);
    let mode = fields.next()?;
    let args: Vec<f32> = fields.filter_map(|s| s.parse().ok()).collect();
    let place = |i: usize| Some(Vec2::new(*args.get(i)?, *args.get(i + 1)?));
    let goal = place(0).filter(|p| p.is_finite())?;
    let known = match mode {
        "drive" | "walk" => ground.covers(goal),
        "visit" => ground.covers(goal) && ground.covers(place(3).filter(|p| p.is_finite())?),
        "cruise" => ground.clears(goal, 0., 0.),
        _ => true,
    };
    (!known).then_some((goal, mode == "cruise"))
}

// contract inputs persist between ticks. consume each numbered journey only once.
pub(super) fn travel(w: &mut World, options: &super::Options) -> bool {
    let command = options.journey.as_str();
    if command == w.resource::<Journey>().done {
        return false;
    }
    let missing = unknown(command, &w.resource::<super::Driver>().ground);
    if let Some((goal, aloft)) = missing {
        let mut journey = w.resource_mut::<Journey>();
        journey.goal = Some(goal);
        journey.aloft = aloft;
        return false;
    }
    *w.resource_mut::<Journey>() = Journey {
        done: command.to_owned(),
        ..Journey::default()
    };
    let mut fields = command.split(',');
    let (Some(serial), Some(mode)) = (fields.next(), fields.next()) else {
        return false;
    };
    if !location::REGIONAL && (options.holding || serial.parse::<u64>().is_err()) {
        return false;
    }
    let args: Vec<_> = fields.filter_map(|s| s.parse::<f32>().ok()).collect();
    if !args.iter().all(|v| v.is_finite()) || args.len() + 2 != command.split(',').count() {
        return false;
    }
    let next = match (mode, args.as_slice()) {
        // the launch page can select the regular departure, never arbitrary flight coordinates.
        ("bishop", [])
            if !location::REGIONAL
                && location::FLIGHT
                && w.resource::<super::Driver>().visit.room.is_empty() =>
        {
            Flight::spawn(false, base(false))
        }
        ("drive", &[x, z, h, ref layer @ ..]) if !location::REGIONAL => {
            // the expressways cross street-level roads. only an explicit
            // carriageway selection can place the car on its raised deck.
            let highway = match layer {
                [] => 0,
                [id] if f32::from(*id as u8) == *id => *id as u8,
                _ => return false,
            };
            let point = Vec2::new(x, z);
            let mut driver = w.resource_mut::<super::Driver>();
            if !driver.can_arrive(point, h, highway) {
                return false;
            }
            disembark(&mut driver, point, h, false);
            driver.highway = highway;
            Flight::default()
        }
        ("visit", &[x, z, h, wx, wz, wh]) if !location::REGIONAL => {
            let car = Vec2::new(x, z);
            let walk = Vec2::new(wx, wz);
            let mut driver = w.resource_mut::<super::Driver>();
            if !driver.can_arrive(car, h, 0) || !driver.can_visit(walk, car) {
                return false;
            }
            disembark(&mut driver, car, h, false);
            driver.walking = true;
            driver.position = walk;
            driver.heading = wh;
            Flight::default()
        }
        // the landing practice: the usual approach in calm air, or with a wind from one side.
        ("crosswind", &[push])
            if !location::REGIONAL
                && [-1., 0., 1.].contains(&push)
                && w.resource::<Flight>().active =>
        {
            let runway = base(false);
            let along = Runway::at(runway).direction;
            Flight {
                wind: Some(Vec2::new(-along.y, along.x) * (push * CROSSWIND)),
                ..Flight::final_approach(false, runway)
            }
        }
        _ if !location::REGIONAL => return false,
        ("drive" | "walk", &[x, z, h]) if inside(Vec2::new(x, z)) => {
            disembark(
                &mut w.resource_mut::<super::Driver>(),
                Vec2::new(x, z),
                h,
                mode == "walk",
            );
            Flight::default()
        }
        ("fly" | "approach" | "taxi", &[index, kind])
            if index >= 0. && index < RUNWAYS.len() as f32 =>
        {
            let runway = index as u8;
            let jet = kind == 1.;
            let strip = Runway::at(runway);
            if !strip.accepts(jet) {
                return false;
            }
            let mut f = Flight::spawn(jet, runway);
            if mode == "approach" {
                f = Flight::final_approach(jet, runway);
            } else if mode == "taxi" {
                f.position =
                    Vec2::from_array(location::GATES[RUNWAYS[runway as usize][5] as usize]);
            }
            f
        }
        ("cruise", &[x, z, h, y]) if inside(Vec2::new(x, z)) => {
            let position = Vec2::new(x, z);
            let mut f = Flight::spawn(true, flyover_runway(position));
            f.position = position;
            f.heading = h;
            f.track_heading = h;
            let ground = &w.resource::<super::Driver>().ground;
            f.altitude = y.max(ground.roof(x, z) + 250.).clamp(150., CEILING);
            f.phase = Phase::Airborne;
            f.throttle = 0.86;
            f.speed = f.profile().cruise;
            f.manual_pitch = true;
            f
        }
        _ => return false,
    };
    w.resource_mut::<super::Driver>().stop();
    w.publish("flight", next.pose(false));
    w.publish("wind", next.wind());
    *w.resource_mut::<Flight>() = next;
    true
}

// the ground simulation is frozen while flying, including the parked car and props.
pub(super) fn tick(
    w: &mut World,
    input: &Input,
    controls: &Controls,
    weather: &str,
    handling_raw: &str,
) -> bool {
    let active = w.resource::<Flight>().active;
    let toggle = input.pressed("plane");
    let bishop = input.pressed("bishop");
    let pearson = input.pressed("pearson");
    if !active && !toggle && !bishop && !pearson {
        return false;
    }
    let dt = w.dt();
    if location::REGIONAL && toggle && active {
        let f = w.resource::<Flight>();
        if f.phase == Phase::Landed && f.speed < 1. {
            let [x, z, h] = location::ACCESS[RUNWAYS[f.runway as usize][5] as usize];
            disembark(
                &mut w.resource_mut::<super::Driver>(),
                Vec2::new(x, z),
                h,
                true,
            );
            drop(f);
            super::publish_position(w, w.tick_end().tick);
        }
    }
    let mut flight = w.resource_mut::<Flight>();
    let driver = w.resource::<super::Driver>();
    let brake = controls.brake || input.held("brake");
    let [departure, arrival] = preferred_runways(flight.runway);
    if bishop || pearson {
        let runway = if location::REGIONAL && active && Runway::at(departure).accepts(pearson) {
            departure
        } else {
            base(pearson)
        };
        *flight = Flight::spawn(pearson, runway);
    } else if toggle {
        *flight = if active {
            Flight::default()
        } else {
            Flight::spawn(location::REGIONAL, base(location::REGIONAL))
        };
    } else if input.pressed("relaunch") {
        *flight = Flight::spawn(flight.jet, departure);
    } else if input.pressed("approach") {
        *flight = Flight::final_approach(flight.jet, arrival);
    } else {
        if flight.phase == Phase::Crashed {
            return true;
        }
        let mut drive = controls.axes(input.stick("yoke"));
        let throttle_key = u8::from(input.held("throttle_up")) as f32
            - u8::from(input.held("throttle_down")) as f32;
        if throttle_key != 0. {
            drive.y = throttle_key;
        }
        if let Some(power) = controls.throttle {
            flight.throttle = power;
        }
        if input.pressed("gear") && flight.altitude >= 15. {
            flight.manual_gear = Some(flight.gear() < 0.5);
        }
        let pitch = if input.held("climb") || input.held("descend") {
            u8::from(input.held("climb")) as f32 - u8::from(input.held("descend")) as f32
        } else {
            controls.pitch
        };
        let rudder = u8::from(input.held("rudder_right")) as f32
            - u8::from(input.held("rudder_left")) as f32;
        let level = input.held("level") || input.pressed("level");
        let handling = Handling::read(handling_raw);
        let turb = weather_turbulence(weather);

        // steering, pitch, rudder, level and power return control to the pilot.
        // looking around, changing cameras and adjusting time leave the glide intact.
        if flight.guided_until_height > 0.
            && (drive != Vec2::ZERO
                || pitch != 0.
                || rudder != 0.
                || level
                || controls.throttle.is_some())
        {
            flight.guided_until_height = 0.;
            flight.rate_index = 0;
        }
        flight.select_rate(input, brake);
        // hold the plane while the roofs in front of it are on their way.
        let reach = 60. + flight.speed * f32::from(flight.rate()) * dt;
        if !driver
            .ground
            .clears(flight.position, flight.altitude - 60., reach)
        {
            return true;
        }
        // advance in normal physics steps so a fast frame cannot skip a roof,
        // the start of a stall or an automatic turn at the edge of the map.
        for _ in 0..flight.rate() {
            // a parked pilot can still select a rate or release the brakes.
            if flight.speed == 0. && flight.throttle == 0. && drive.y <= 0. {
                break;
            }
            flight.step(
                drive,
                pitch,
                rudder,
                level,
                brake,
                handling,
                turb,
                &driver.ground,
                dt,
            );
            if flight.guided_until_height > 0. && flight.altitude <= flight.guided_until_height {
                flight.guided_until_height = 0.;
                flight.rate_index = 0;
                break;
            }
            if flight.rate() > flight.max_rate(brake) {
                flight.rate_index = 0;
                break;
            }
        }
        if flight.altitude < 15. {
            flight.manual_gear = None;
        }
    }
    let (pose, wind) = (flight.pose(brake), flight.wind());
    w.publish("flight", pose);
    w.publish("wind", wind);
    true
}

impl Flight {
    fn profile(&self) -> &'static Profile {
        if self.jet {
            &A220
        } else {
            &DASH
        }
    }

    fn spawn(jet: bool, runway: u8) -> Self {
        let strip = Runway::at(runway);
        let heading = math::atan2(strip.direction.x, -strip.direction.y);
        Self {
            active: true,
            jet,
            runway,
            position: strip.start + strip.direction * 55.,
            heading,
            track_heading: heading,
            g_load: 1.,
            ..Self::default()
        }
    }

    fn final_approach(jet: bool, runway: u8) -> Self {
        let mut flight = Self::spawn(jet, runway);
        let profile = flight.profile();
        let strip = Runway::at(runway);
        let mut lead = profile.approach * FINAL_SECONDS;
        // the guided segment ends where a normal practice landing starts.
        for &(index, distance) in location::SCENIC_APPROACHES {
            if index == runway {
                flight.guided_until_height = (lead + AIM_POINT) * math::tan(GLIDE);
                lead = distance;
                break;
            }
        }
        flight.phase = Phase::Airborne;
        flight.position = strip.start - strip.direction * lead;
        flight.altitude = (lead + AIM_POINT) * math::tan(GLIDE);
        flight.speed = profile.approach;
        flight.throttle = 0.29;
        flight.pitch = 0.025;
        flight.pitch_axis.reset(0.025);
        flight.vertical = -profile.approach * math::sin(GLIDE);
        flight
    }

    fn rate(&self) -> u8 {
        RATES[self.rate_index as usize].0
    }

    fn max_rate(&self, brake: bool) -> u8 {
        if brake || self.return_turn != 0. {
            return 1;
        }
        match self.phase {
            Phase::Airborne if self.altitude >= 65. => 20,
            // carry the runway setting through rotation, but protect low approaches.
            Phase::Airborne if self.departure => 4,
            Phase::Ready | Phase::Rolling | Phase::Landed => 4,
            _ => 1,
        }
    }

    fn select_rate(&mut self, input: &Input, brake: bool) {
        let limit = self.max_rate(brake);
        if limit == 1 {
            self.rate_index = 0;
        } else if let Some(index) = RATES
            .iter()
            .position(|&(rate, action)| rate <= limit && input.pressed(action))
        {
            self.rate_index = index as u8;
        } else if input.pressed("slower") {
            self.rate_index = self.rate_index.saturating_sub(1);
        } else if input.pressed("faster") && self.rate() < limit {
            self.rate_index += 1;
        }
    }

    fn pose(&self, brake: bool) -> String {
        if !self.active {
            return String::new();
        }
        format!(
            "{:.3},{:.3},{:.3},{:.5},{:.5},{:.5},{:.3},{:.4},{:.3},{},{},{},{},{:.3},{},{},{:.4},{:.4},{:.4},{:.3}",
            self.position.x,
            self.altitude,
            self.position.y,
            self.heading + self.crab,
            self.pitch,
            self.bank,
            self.speed,
            self.throttle,
            self.vertical,
            self.phase as u8,
            u8::from(self.return_turn != 0.),
            u8::from(self.jet),
            self.runway,
            self.gear(),
            self.rate(),
            self.max_rate(brake),
            self.aileron,
            self.elevator,
            self.rudder,
            self.g_load,
        )
    }

    fn wind(&self) -> String {
        self.wind
            .map(|wind| format!("{:.2},{:.2}", wind.x, wind.y))
            .unwrap_or_default()
    }

    fn gear(&self) -> f32 {
        match self.manual_gear {
            Some(down) => u8::from(down) as f32,
            None => ((65. - self.altitude) / 24.).clamp(0., 1.),
        }
    }

    fn forward(&self) -> Vec2 {
        Vec2::new(math::sin(self.heading), -math::cos(self.heading))
    }

    fn track_forward(&self) -> Vec2 {
        Vec2::new(
            math::sin(self.track_heading),
            -math::cos(self.track_heading),
        )
    }

    fn crash(&mut self) {
        self.phase = Phase::Crashed;
        self.speed = 0.;
        self.vertical = 0.;
        self.throttle = 0.;
        self.return_turn = 0.;
        self.roll.reset(self.bank);
        self.pitch_axis.reset(self.pitch);
        self.aileron = 0.;
        self.elevator = 0.;
        self.rudder = 0.;
        self.g_load = 1.;
    }

    #[allow(clippy::too_many_arguments)]
    fn step(
        &mut self,
        drive: Vec2,
        elevator: f32,
        rudder: f32,
        level: bool,
        brake: bool,
        handling: Handling,
        weather_turb: f32,
        ground: &Ground,
        dt: f32,
    ) {
        self.flight_time += dt;
        self.throttle = (self.throttle + drive.y * dt * 0.72).clamp(0., 1.);
        match self.phase {
            Phase::Ready | Phase::Rolling | Phase::Landed => {
                self.roll((drive.x + rudder).clamp(-1., 1.), brake, dt)
            }
            Phase::Airborne | Phase::Stalled => self.fly(
                drive.x,
                elevator,
                rudder,
                level,
                brake || self.guided_until_height > 0.,
                handling,
                weather_turb,
                ground,
                dt,
            ),
            Phase::Crashed => {}
        }
    }

    fn roll(&mut self, steer: f32, brake: bool, dt: f32) {
        let model = self.profile();
        if brake {
            self.throttle = 0.;
        }
        let acceleration = if brake {
            -model.decel
        } else {
            model.power * self.throttle - 0.30 - 0.00013 * self.speed * self.speed
        };
        self.speed = (self.speed + acceleration * dt).max(0.);
        self.heading = wrap_angle(self.heading + steer * (self.speed * 0.009).min(0.16) * dt);
        self.track_heading = self.heading;
        self.crab = damp(self.crab, 0., 5., dt);
        self.position += self.forward() * self.speed * dt;
        let nose_up = if self.throttle > 0.55 {
            (self.speed / model.rotate - 0.90).clamp(0., 0.1)
        } else {
            0.
        };
        self.pitch += (nose_up - self.pitch) * (model.response * dt);
        self.pitch_axis.reset(self.pitch);
        self.roll.reset(0.);
        self.bank = 0.;
        self.pedal = damp(self.pedal, steer, 8., dt);
        self.nose_right = 0.;
        self.aileron = damp(self.aileron, 0., 12., dt);
        self.elevator = damp(self.elevator, nose_up * 3., 8., dt);
        self.rudder = damp(self.rudder, steer * 0.65, 10., dt);
        self.g_load = 1.;
        let runway = Runway::at(self.runway);
        let delta = self.position - runway.start;
        let on_apron = location::REGIONAL
            && self.speed < 16.
            && (0.0..=240.).contains(&delta.dot(runway.direction))
            && (0.0..=92.).contains(&runway.direction.perp_dot(delta));
        if !runway.contains(self.position) && !on_apron {
            self.crash();
        } else if self.speed >= model.rotate && self.throttle > 0.55 {
            self.phase = Phase::Airborne;
            self.departure = true;
            self.manual_pitch = false;
            self.transfer_mps = 0.;
            self.pitch_axis.reset(self.pitch);
        } else if self.phase != Phase::Landed || self.throttle > 0. {
            self.phase = if self.speed > 0. {
                Phase::Rolling
            } else {
                Phase::Ready
            };
        }
    }

    // reserve the bank-in distance and turn radius at the current airspeed.
    // lock the side of the turn until inbound, even at a head-on approach.
    fn guard_airspace(&mut self) {
        let [north, east, south, west] = BOUNDS;
        let p = self.position;
        let forward = self.track_forward();
        let home = Vec2::new((north + south) * 0.5, (east + west) * 0.5) - p;
        let margin = (self.speed * self.speed / 13. + self.speed * 2.5 + 340.).max(1300.);
        if self.return_turn != 0. {
            if home.normalize_or_zero().dot(forward) > 0.94 {
                self.return_turn = 0.;
            }
        } else if (p.x < north + margin && forward.x < 0.)
            || (p.x > south - margin && forward.x > 0.)
            || (p.y < east + margin && forward.y < 0.)
            || (p.y > west - margin && forward.y > 0.)
        {
            self.return_turn = forward.perp_dot(home).signum();
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn fly(
        &mut self,
        steer: f32,
        elevator: f32,
        rudder_input: f32,
        level: bool,
        brake: bool,
        handling: Handling,
        weather_turb: f32,
        ground: &Ground,
        dt: f32,
    ) {
        let model = self.profile();
        self.guard_airspace();
        let returning = self.return_turn != 0.;
        if returning {
            self.throttle = self.throttle.max(0.8);
        }
        let approach = brake && !returning;
        if elevator != 0.
            || level
            || approach
            || self.throttle < 0.55
            || self.altitude >= model.height - 1.
        {
            self.departure = false;
        }

        // a coordinated turn trades vertical lift for lateral acceleration.
        // as load increases, a banked wing stalls sooner.
        let stall_speed = model.stall / math::cos(self.bank).sqrt();
        let stalled = self.speed < stall_speed + if self.phase == Phase::Stalled { 3. } else { 0. };
        self.phase = if stalled {
            Phase::Stalled
        } else {
            Phase::Airborne
        };

        // keep turbulence smooth in cruise and quiet near runways and approach glides.
        let alt_fade = ((self.altitude - 40.) / 60.).clamp(0., 1.);
        let turb = if approach || stalled || returning {
            0.
        } else {
            weather_turb * model.turbulence * alt_fade
        };
        let roll_gust = sample_turbulence(self.flight_time * 0.85, 0.7) * 1.05 * DEG_TO_RAD * turb;
        let pitch_gust = sample_turbulence(self.flight_time * 0.92, 3.1) * 0.85 * DEG_TO_RAD * turb;

        // lateral control: 120 Hz substepped AttitudeAxis + coordinated turn + rudder slip.
        let autopilot_bank = if stalled {
            Some(0.)
        } else if returning {
            Some(self.return_turn * 0.92)
        } else {
            None
        };
        let autopilot_roll_rate = if returning { Some(32.) } else { None };
        // keep the wingtips out of the pavement as the wheels leave the ground.
        let bank_limit = (self.altitude * 0.055 + 0.10).min(1.);
        let substeps = ((dt * 120.).ceil() as u32).max(1);
        let h = dt / substeps as f32;
        let mut turn = 0.;
        for _ in 0..substeps {
            let effective_rudder = if autopilot_bank.is_some() {
                0.
            } else {
                rudder_input
            };
            self.pedal = damp(self.pedal, effective_rudder, 8., h);
            self.nose_right = damp(
                self.nose_right,
                self.pedal * model.lateral.pedal_deg * DEG_TO_RAD,
                5.,
                h,
            );
            let prev_bank = self.roll.angle;
            let demand = self.roll.advance(
                h,
                model.lateral.axis,
                handling.response,
                steer,
                autopilot_bank,
                autopilot_roll_rate,
                level,
                handling.auto_level,
                roll_gust,
                self.nose_right * 1.8,
                Some(bank_limit),
                Some(-bank_limit),
            );
            self.aileron = damp(self.aileron, demand, 16., h);
            self.rudder = (0.18 * self.aileron + 0.65 * self.pedal).clamp(-1., 1.);
            turn += GRAVITY * math::tan((prev_bank + self.roll.angle) * 0.5) * h
                / self.speed.max(model.stall);
        }
        let travel_heading = self.track_heading + turn * 0.5;
        self.track_heading = wrap_angle(self.track_heading + turn);
        self.heading = wrap_angle(self.track_heading + self.nose_right);
        self.bank = self.roll.angle;

        // longitudinal control: 120 Hz substepped AttitudeAxis + smooth vertical handover.
        let flare = ((10. - self.altitude) / 10.).clamp(0., 1.);
        let glide = approach && !stalled && elevator == 0.;
        let assisted = stalled || returning || self.departure || glide;
        if !assisted && !self.manual_pitch {
            // carry excess vertical velocity across the handover without snapping the nose.
            self.transfer_mps = self.vertical - self.speed * math::sin(self.pitch_axis.angle);
            self.manual_pitch = true;
        } else if assisted {
            self.manual_pitch = false;
        }

        let mut pitch_demand = 0.;
        for _ in 0..substeps {
            let prev_vy = self.vertical;
            if assisted {
                let target_path = if stalled {
                    -0.24
                } else if returning || self.departure {
                    ((model.height - self.altitude) * 0.0024).clamp(0., model.climb)
                } else {
                    -GLIDE + 0.035 * flare
                };
                let climb = target_path.min(((CEILING - self.altitude) * 0.003).max(0.));
                let attitude = if glide { 0.025 + 0.055 * flare } else { climb };
                let desired_vy = self.speed * math::sin(climb) - if stalled { 3.5 } else { 0. };
                let vs_lambda = if glide {
                    model.response
                } else if stalled {
                    model.response
                } else {
                    VERTICAL_SPEED_RESPONSE
                };
                self.vertical = damp(self.vertical, desired_vy, vs_lambda, h);
                let ap_rate = if stalled {
                    Some(36.)
                } else if glide {
                    Some(24.)
                } else {
                    None
                };
                let mut long_tuning = model.longitudinal;
                if stalled {
                    long_tuning.acceleration_deg = long_tuning.acceleration_deg.max(180.);
                    long_tuning.lag = 0.04;
                }
                pitch_demand += self.pitch_axis.advance(
                    h,
                    long_tuning,
                    handling.response,
                    0.,
                    Some(attitude),
                    ap_rate,
                    false,
                    true,
                    0.,
                    0.,
                    None,
                    None,
                );
            } else {
                let ceil_cap = ((CEILING - self.altitude) * 0.003).max(0.);
                pitch_demand += self.pitch_axis.advance(
                    h,
                    model.longitudinal,
                    handling.response,
                    elevator,
                    None,
                    None,
                    level,
                    handling.auto_level,
                    pitch_gust,
                    0.,
                    Some(ceil_cap),
                    None,
                );
                self.transfer_mps = damp(self.transfer_mps, 0., VERTICAL_SPEED_RESPONSE, h);
                self.vertical = self.speed * math::sin(self.pitch_axis.angle) + self.transfer_mps;
            }
            self.altitude += (prev_vy + self.vertical) * 0.5 * h;
        }
        pitch_demand /= substeps as f32;
        self.pitch = self.pitch_axis.angle;

        let load_factor = bank_load_factor(self.bank);
        self.elevator = damp(
            self.elevator,
            (pitch_demand + (load_factor - 1.) * 0.45).clamp(-1., 1.),
            7.5,
            dt,
        );
        let turb_g = sample_turbulence(self.flight_time * 2.3, 5.4) * 0.065 * turb;
        self.g_load = damp(self.g_load, load_factor + turb_g, 6., dt);

        if approach {
            self.throttle = 0.29 * (1. - flare);
            let correction = model.approach - self.speed;
            self.speed += correction.clamp(-model.decel * dt, model.power * dt);
        } else {
            let fraction = self.speed / model.cruise;
            let drag = 0.40 + (model.power - 0.40) * fraction * fraction + (load_factor - 1.) * 1.4;
            let acceleration = model.power * self.throttle
                - drag
                - 6.2 * self.vertical / self.speed.max(model.stall * 0.7);
            self.speed =
                (self.speed + acceleration * dt).clamp(model.stall * 0.7, model.cruise * 1.25);
        }
        let horizontal = (self.speed * self.speed - self.vertical * self.vertical)
            .max(0.)
            .sqrt();
        let travel = Vec2::new(math::sin(travel_heading), -math::cos(travel_heading));
        self.position += travel * (horizontal * dt);
        // the aircraft flies in the air, and a wind carries that air along.
        if let Some(wind) = self.wind {
            self.position += wind * dt;
        }
        if self.altitude > CEILING {
            self.altitude = CEILING;
            if self.vertical > 0. {
                self.vertical = 0.;
            }
        }
        if self.altitude < 0. {
            self.altitude = 0.;
        }
        if self.hits_building(ground) {
            self.crash();
        } else if self.altitude <= 0. {
            self.touch_down(stalled);
        }
    }

    // runway identity follows a successful landing, including an arrival on
    // the reciprocal heading or a dash flight between the two airports.
    fn touch_down(&mut self, stalled: bool) {
        if !stalled
            && self.bank.abs() < 0.17
            && self.vertical > -5.
            && self.speed < self.profile().approach + 12.
        {
            for i in 0..RUNWAYS.len() {
                let strip = Runway::at(i as u8);
                let alignment = self.forward().dot(strip.direction);
                if strip.accepts(self.jet)
                    && strip.contains(self.position)
                    && alignment.abs() > 0.97
                {
                    self.phase = Phase::Landed;
                    self.runway = i as u8;
                    let nose = self.heading;
                    self.heading = math::atan2(strip.direction.x, -strip.direction.y)
                        + if alignment < 0. {
                            std::f32::consts::PI
                        } else {
                            0.
                        };
                    // a nose that points into the wind swings around when the wheels hold.
                    if self.wind.is_some_and(|wind| wind != Vec2::ZERO) {
                        self.crab = wrap_angle(nose - self.heading);
                    }
                    self.track_heading = self.heading;
                    self.throttle = 0.;
                    self.vertical = 0.;
                    self.bank = 0.;
                    self.roll.reset(0.);
                    self.pitch_axis.reset(self.pitch);
                    self.pedal = 0.;
                    self.nose_right = 0.;
                    self.transfer_mps = 0.;
                    self.manual_pitch = false;
                    self.aileron = 0.;
                    self.elevator = 0.;
                    self.rudder = 0.;
                    self.g_load = 1.;
                    return;
                }
            }
        }
        self.crash();
    }

    fn hits_building(&self, ground: &Ground) -> bool {
        let model = self.profile();
        let [half_span, wing_root, rise, half_length, center] = if self.jet && location::REGIONAL {
            let airport = RUNWAYS[self.runway as usize][5] as usize;
            location::JET_DIMENSIONS[airport]
        } else {
            [model.half_span, model.wing_height, 0., model.nose, 2.]
        };
        let nose = self.forward();
        let across = Vec2::new(-nose.y, nose.x) * math::cos(self.bank);
        let drop = math::sin(self.bank);
        let hits = |p: Vec2, height: f32| {
            let floor = ground.roof(p.x, p.y);
            (floor > 0. && height <= floor) || height < 0.
        };
        if hits(self.position, self.altitude) {
            return true;
        }
        for i in 1..=7 {
            let fraction = i as f32 / 7.;
            for sign in [-1., 1.] {
                let span = sign * half_span * fraction;
                let wing = self.position + span * across;
                let height = self.altitude + wing_root + rise * fraction - span * drop;
                if hits(wing, height) {
                    return true;
                }
                let along = sign * half_length * fraction;
                let body = self.position + along * nose;
                if hits(body, self.altitude + center + along * math::sin(self.pitch)) {
                    return true;
                }
            }
        }
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_low_pass_intersects_the_tower_and_the_airport_control_building() {
        if location::REGIONAL {
            let ground = Ground::default();
            let [x, z] = Ground::all()
                .flat_map(|block| block.walls())
                .map(|wall| wall[0])
                .find(|[x, z]| ground.roof(*x, *z) > 5.)
                .expect("missing district skyline");
            let mut flight = Flight::final_approach(false, base(false));
            flight.position = Vec2::new(x, z);
            flight.altitude = 4.;
            assert!(flight.hits_building(&ground));
            return;
        }
        for (x, z, height) in [(-209., -357., 300.), (1147., 610., 20.)] {
            let mut flight = Flight::final_approach(false, base(false));
            flight.position = Vec2::new(x, z);
            flight.altitude = height;
            flight.step(
                Vec2::ZERO,
                0.,
                0.,
                false,
                false,
                Handling::read(""),
                0.08,
                &Ground::default(),
                1. / 60.,
            );
            assert!(flight.phase == Phase::Crashed, "{}", flight.pose(false));
        }
    }

    #[test]
    fn reciprocal_touchdowns_select_the_new_runway_and_exclude_unsuitable_strips() {
        for jet in [false, true] {
            for index in 0..RUNWAYS.len() as u8 {
                let strip = Runway::at(index);
                let mut flight = Flight::final_approach(jet, base(jet));
                flight.position = strip.start + strip.direction * (strip.length - 230.);
                flight.altitude = 0.005;
                flight.heading = math::atan2(-strip.direction.x, strip.direction.y);
                flight.track_heading = flight.heading;
                flight.step(
                    Vec2::ZERO,
                    0.,
                    0.,
                    false,
                    true,
                    Handling::read(""),
                    0.08,
                    &Ground::default(),
                    1. / 60.,
                );
                let suitable = if location::REGIONAL {
                    strip.accepts(jet)
                } else {
                    index >= 2 || (index == 0 && !jet)
                };
                if suitable {
                    assert!(
                        flight.phase == Phase::Landed,
                        "{index} {}",
                        flight.pose(true)
                    );
                    assert_eq!(flight.runway, index);
                    assert!(flight.forward().dot(strip.direction) < -0.999);
                } else {
                    assert!(
                        flight.phase == Phase::Crashed,
                        "{index} {}",
                        flight.pose(true)
                    );
                }
            }
        }
    }
}
