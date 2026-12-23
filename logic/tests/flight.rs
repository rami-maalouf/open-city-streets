use exact_game::{Args, Sim};
use toronto_drive_logic::{Options, TorontoDrive};

type Game = Sim<TorontoDrive>;

fn game() -> Game {
    Sim::new(Options::default()).unwrap()
}

fn published(game: &Game, name: &str) -> String {
    game.world()
        .published(name)
        .unwrap()
        .as_str()
        .unwrap()
        .into()
}

fn flight(game: &Game) -> [f32; 20] {
    let fields: Vec<f32> = published(game, "flight")
        .split(',')
        .map(|v| v.parse().unwrap())
        .collect();
    assert!(fields.iter().all(|v| v.is_finite()));
    fields.try_into().unwrap()
}

fn tap(game: &mut Game, key: &str) {
    game.tap(key);
    game.run(34.);
}

#[test]
fn fast_forward_matches_the_same_flight_time_at_normal_speed() {
    let mut fast = game();
    let mut normal = game();
    for g in [&mut fast, &mut normal] {
        tap(g, "KeyP");
        g.hold("KeyW", 35000.);
    }
    // include the selection tick in each half-second interval.
    for (key, rate) in [
        ("Digit2", 2.),
        ("Digit3", 4.),
        ("Digit4", 8.),
        ("Digit5", 10.),
        ("Digit6", 20.),
        ("Digit1", 1.),
    ] {
        fast.tap(key);
        fast.run(500.);
        normal.run(500. * rate);
        let p = flight(&fast);
        assert_eq!(&p[14..16], &[rate as f32, 20.]);
        assert_eq!(&p[..14], &flight(&normal)[..14], "{key}");
        assert_eq!(&p[16..], &flight(&normal)[16..], "{key}");
    }
}

#[test]
fn runway_rates_match_normal_physics_and_carry_into_climb() {
    for airport in ["KeyY", "KeyP"] {
        let mut fast = game();
        let mut normal = game();
        for g in [&mut fast, &mut normal] {
            tap(g, airport);
            assert_eq!(&flight(g)[14..16], &[1., 4.]);
        }
        for (key, rate) in [
            ("BracketRight", 2.),
            ("BracketRight", 4.),
            ("BracketRight", 4.),
            ("Digit6", 4.),
            ("BracketLeft", 2.),
            ("Digit0", 1.),
            ("Digit3", 4.),
        ] {
            tap(&mut fast, key);
            assert_eq!(&flight(&fast)[14..16], &[rate, 4.], "{airport} {key}");
        }
        fast.key_down("KeyW");
        normal.key_down("KeyW");
        let mut rolling = false;
        let mut climbing = false;
        for _ in 0..18 {
            fast.run(500.);
            normal.run(2000.);
            let p = flight(&fast);
            assert_eq!(&p[..14], &flight(&normal)[..14], "{airport} {p:?}");
            assert_eq!(p[14], 4.);
            if p[1] >= 65. {
                assert_eq!(p[15], 20.);
                break;
            }
            assert_eq!(p[15], 4.);
            rolling |= p[9] == 1. && p[6] > 0.;
            climbing |= p[9] == 2. && p[1] > 0.;
        }
        assert!(rolling && climbing && flight(&fast)[1] >= 65.);
        tap(&mut fast, "Digit6");
        assert_eq!(flight(&fast)[14], 20.);
    }
}

#[test]
fn brake_resets_runway_time_and_releases_even_when_parked() {
    let mut g = game();
    tap(&mut g, "KeyF");
    for moving in [false, true] {
        tap(&mut g, "Digit3");
        if moving {
            g.hold("KeyW", 500.);
            assert!(flight(&g)[6] > 0.);
        }
        assert_eq!(&flight(&g)[14..16], &[4., 4.]);
        g.key_down("Space");
        tap(&mut g, "BracketRight");
        assert_eq!(&flight(&g)[14..16], &[1., 1.]);
        g.key_up("Space");
        g.run(34.);
        assert_eq!(&flight(&g)[14..16], &[1., 4.]);
    }
}

#[test]
fn rate_steps_clamp_and_only_apply_to_the_current_flight() {
    let mut g = game();
    tap(&mut g, "KeyF");
    tap(&mut g, "Digit6");
    assert_eq!(&flight(&g)[14..16], &[1., 4.]);
    g.hold("KeyW", 24500.);
    assert_eq!(&flight(&g)[14..16], &[1., 20.]);
    for rate in [2., 4., 8., 10., 20., 20.] {
        tap(&mut g, "BracketRight");
        assert_eq!(flight(&g)[14], rate);
    }
    for rate in [10., 8., 4., 2., 1., 1.] {
        tap(&mut g, "BracketLeft");
        assert_eq!(flight(&g)[14], rate);
    }
    for key in ["Digit0", "KeyL", "KeyX"] {
        tap(&mut g, "Digit6");
        assert_eq!(flight(&g)[14], 20.);
        tap(&mut g, key);
        assert_eq!(flight(&g)[14], 1., "{key}");
    }
    g.hold("KeyW", 24500.);
    tap(&mut g, "Digit6");
    tap(&mut g, "KeyF");
    assert_eq!(published(&g, "flight"), "");
    tap(&mut g, "KeyF");
    assert_eq!(&flight(&g)[14..16], &[1., 4.]);
}

#[test]
fn fast_forward_stops_on_braking_descent_below_65m_stall_or_turnback() {
    for key in [Some("Space"), Some("ArrowDown"), Some("KeyS"), None] {
        let mut g = game();
        tap(&mut g, "KeyF");
        g.hold("KeyW", 24500.);
        tap(&mut g, "Digit6");
        assert_eq!(flight(&g)[14], 20.);
        if let Some(key) = key {
            g.key_down(key);
        }
        for _ in 0..60 {
            g.run(100.);
            if flight(&g)[14] == 1. {
                break;
            }
        }
        let p = flight(&g);
        assert_eq!(&p[14..16], &[1., 1.], "{key:?} {p:?}");
        match key {
            Some("Space") => assert!(p[1] > 65. && p[9] == 2.),
            Some("ArrowDown") => assert!(p[1] < 65. && p[9] == 2.),
            Some("KeyS") => assert_eq!(p[9], 3.),
            None => assert_eq!(p[10], 1.),
            _ => unreachable!(),
        }
        tap(&mut g, "BracketRight");
        assert_eq!(flight(&g)[14], 1.);
    }
}

#[test]
fn plane_freezes_ground_and_returns_to_the_same_walker() {
    let mut g = game();
    tap(&mut g, "KeyL");
    assert_eq!(published(&g, "flight"), "");
    g.hold("ArrowUp", 650.);
    g.hold("Space", 1100.);
    tap(&mut g, "KeyE");
    let pose = published(&g, "pose");
    assert_eq!(pose.split(',').nth(6), Some("1"));
    tap(&mut g, "KeyF");
    let start = flight(&g);
    assert_eq!(&start[11..13], &[0., 0.]);
    assert_eq!(start[9], 0.);
    g.hold("KeyW", 1800.);
    assert_eq!(flight(&g)[9], 1.);
    assert_eq!(published(&g, "pose"), pose);
    tap(&mut g, "KeyX");
    assert_eq!(flight(&g), start);
    tap(&mut g, "KeyF");
    assert_eq!(published(&g, "flight"), "");
    assert_eq!(published(&g, "pose"), pose);
}

#[test]
fn switch_airports_from_the_car_and_in_flight() {
    let mut g = game();
    let car = published(&g, "pose");
    tap(&mut g, "KeyP");
    let jet = flight(&g);
    assert_eq!(&jet[11..13], &[1., 2.]);
    assert!(
        (jet[0] + 3752.7).abs() < 1. && (jet[2] - 21902.).abs() < 1.,
        "{jet:?}"
    );
    g.hold("KeyW", 2500.);
    tap(&mut g, "KeyX");
    assert_eq!(flight(&g), jet);
    tap(&mut g, "KeyY");
    let dash = flight(&g);
    assert_eq!(&dash[11..13], &[0., 0.]);
    assert!(
        (dash[0] - 1452.6).abs() < 1. && (dash[2] - 900.4).abs() < 1.,
        "{dash:?}"
    );
    g.hold("KeyW", 23000.);
    tap(&mut g, "KeyP");
    assert_eq!(flight(&g), jet);
    tap(&mut g, "KeyF");
    assert_eq!(published(&g, "flight"), "");
    assert_eq!(published(&g, "pose"), car);
    tap(&mut g, "KeyF");
    assert_eq!(flight(&g), dash);
}

#[test]
fn both_departures_clear_obstacles_and_bank_back_at_the_boundary() {
    for (key, hold, cruise, altitude) in
        [("KeyY", 20000., 112., 420.), ("KeyP", 27500., 141., 610.)]
    {
        let mut g = game();
        tap(&mut g, key);
        g.hold("KeyW", hold);
        let airborne = flight(&g);
        assert_eq!(airborne[9], 2., "{airborne:?}");
        assert!(airborne[1] > 4. && airborne[8] > 4., "{airborne:?}");
        let mut turned = false;
        let mut inbound = false;
        for second in 0..175 {
            g.run(1000.);
            let p = flight(&g);
            assert_eq!(p[9], 2., "{key} {second} {p:?}");
            assert!(
                (-14400.0..8600.0).contains(&p[0]) && (-8800.0..25700.0).contains(&p[2]),
                "{p:?}"
            );
            if second == 83 {
                assert!(
                    (altitude - p[1]).abs() < 2. && (cruise - p[6]).abs() < 7.,
                    "{p:?}"
                );
            }
            turned |= p[10] == 1.;
            inbound |= turned && p[10] == 0.;
        }
        assert!(inbound, "{key} {:?}", flight(&g));
    }
}

#[test]
fn assisted_approach_lands_stops_and_can_depart_again_at_both_airports() {
    for (key, speed, stop_time, takeoff_time) in
        [("KeyY", 60., 41000., 20000.), ("KeyP", 69., 46000., 27500.)]
    {
        let mut g = game();
        tap(&mut g, key);
        let start = flight(&g);
        tap(&mut g, "KeyL");
        let initial = flight(&g);
        assert!(
            initial[1] > 70. && initial[9] == 2. && (initial[6] - speed).abs() < 1.,
            "{initial:?}"
        );
        g.hold("Space", stop_time);
        let end = flight(&g);
        assert_eq!(end[9], 4., "{end:?}");
        assert!(end[1] == 0. && end[6] == 0. && end[7] == 0. && end[8] == 0.);
        assert_eq!(&end[11..13], &start[11..13]);
        tap(&mut g, "Digit3");
        assert_eq!(&flight(&g)[14..16], &[4., 4.]);
        g.hold("KeyW", takeoff_time / 4.);
        assert_eq!(flight(&g)[9], 2., "{:?} after {end:?}", flight(&g));
    }
}

#[test]
fn power_can_change_while_the_pilot_pitches_up_or_down() {
    let mut g = game();
    tap(&mut g, "KeyF");
    tap(&mut g, "KeyL");
    g.key_down("ArrowUp");
    g.hold("KeyW", 1050.);
    g.key_up("ArrowUp");
    let climb = flight(&g);
    assert!(climb[4] > 0.2 && climb[7] > 0.75, "{climb:?}");
    g.key_down("ArrowDown");
    g.hold("KeyS", 2200.);
    g.key_up("ArrowDown");
    let descent = flight(&g);
    assert!(descent[4] < -0.2 && descent[7] < 0.35, "{descent:?}");
}

#[test]
fn pitch_and_bank_can_be_combined_without_changing_engine_power() {
    let mut g = game();
    tap(&mut g, "KeyF");
    tap(&mut g, "KeyL");
    let initial = flight(&g);
    g.key_down("ArrowUp");
    g.hold("ArrowRight", 1600.);
    g.key_up("ArrowUp");
    let rising = flight(&g);
    assert!(
        rising[4] > 0.2
            && rising[5] > 0.42
            && rising[3] > initial[3] + 0.05
            && rising[7] == 0.29,
        "{rising:?}"
    );
    g.run(3200.);
    let level = flight(&g);
    assert!(level[4].abs() < 0.02 && level[5].abs() < 0.02, "{level:?}");
    g.hold("ArrowDown", 1100.);
    let falling = flight(&g);
    assert!(falling[4] < -0.2 && falling[7] == 0.29, "{falling:?}");
}

#[test]
fn diving_into_the_lake_crashes_and_x_resets_the_plane() {
    let mut g = game();
    tap(&mut g, "KeyF");
    let spawn = flight(&g);
    tap(&mut g, "KeyL");
    g.hold("ArrowDown", 12000.);
    let hit = flight(&g);
    assert_eq!(hit[9], 5., "{hit:?}");
    assert_eq!(hit[6], 0.);
    g.hold("KeyW", 900.);
    assert_eq!(flight(&g), hit);
    tap(&mut g, "KeyX");
    assert_eq!(flight(&g), spawn);
}

#[test]
fn flight_control_and_turn_inertia_survive_restore() {
    let mut g = game();
    tap(&mut g, "KeyF");
    g.hold("KeyW", 29500.);
    g.key_down("KeyA");
    g.run(520.);
    let mut restored = game();
    restored.restore(&g.save().unwrap()).unwrap();
    for sim in [&mut g, &mut restored] {
        sim.run(600.);
        sim.key_up("KeyA");
        sim.run(300.);
    }
    assert_eq!(flight(&g), flight(&restored));
    assert_eq!(g.world().hash(), restored.world().hash());
}

#[test]
fn holding_up_levels_at_the_ceiling() {
    let mut g = game();
    tap(&mut g, "KeyF");
    g.hold("KeyW", 21000.);
    g.hold("ArrowUp", 89500.);
    let p = flight(&g);
    assert!(
        p[1] > 1599. && p[1] <= 1600. && p[8].abs() < 0.1 && p[9] == 2.,
        "{p:?}"
    );
}

#[test]
fn a_stalled_plane_drops_its_nose_and_recovers_under_power() {
    let mut g = game();
    tap(&mut g, "KeyF");
    g.hold("KeyW", 24500.);
    g.key_down("KeyS");
    for _ in 0..470 {
        g.run(100.);
        if flight(&g)[9] == 3. {
            break;
        }
    }
    g.run(300.);
    g.key_up("KeyS");
    let stall = flight(&g);
    assert!(
        stall[9] == 3. && stall[4] < -0.1 && stall[8] < -3.,
        "{stall:?}"
    );
    g.hold("KeyW", 4200.);
    let recovered = flight(&g);
    assert!(
        recovered[9] == 2. && recovered[6] > 48. && recovered[8].abs() < 0.5,
        "{recovered:?}"
    );
}

#[test]
fn lever_retains_power_while_pitch_and_roll_change_and_gear_locks_near_ground() {
    use exact_game::Args;

    let mut sim = game();
    tap(&mut sim, "KeyF");
    tap(&mut sim, "KeyG");
    assert_eq!(flight(&sim)[13], 1.);
    let mut settings = Options {
        controller: "0,0,0,0,0.97".into(),
        ..Options::default()
    };
    sim.bind(&settings.values(), None).unwrap();
    sim.run(24000.);
    assert!(flight(&sim)[1] > 65.);
    assert_eq!(flight(&sim)[13], 0.);
    tap(&mut sim, "KeyG");
    assert_eq!(flight(&sim)[13], 1.);
    settings.controller = "0.5,0,-0.35,0,".into();
    sim.bind(&settings.values(), None).unwrap();
    sim.run(1200.);
    let p = flight(&sim);
    assert!(p[4] < 0. && p[5] > 0.2 && p[7] == 0.97, "{p:?}");
    settings.controller.clear();
    sim.bind(&settings.values(), None).unwrap();
    tap(&mut sim, "KeyL");
    sim.hold("Space", 41000.);
    assert_eq!(flight(&sim)[9], 4.);
    assert_eq!(flight(&sim)[13], 1.);
}

#[test]
fn tap_vs_sustained_bank_ramps_smoothly_and_rolls_out_without_bounce() {
    let mut g = game();
    tap(&mut g, "KeyF");
    g.hold("KeyW", 29500.);
    g.hold("KeyD", 200.);
    let tapped = flight(&g);
    let deg = 180. / std::f32::consts::PI;
    assert!(tapped[5] * deg > 1. && tapped[5] * deg < 4., "{tapped:?}");
    let mut min_bank = tapped[5];
    for _ in 0..180 {
        g.run(1000. / 60.);
        min_bank = min_bank.min(flight(&g)[5]);
    }
    assert!(min_bank * deg > -0.25, "bounce: {}", min_bank * deg);
    assert!(flight(&g)[5].abs() < 0.01, "{:?}", flight(&g));

    g.hold("KeyD", 5000.);
    let steady = flight(&g);
    assert!((steady[5] * deg - 30.).abs() < 0.5, "{steady:?}");
    assert!(steady[16].abs() < 0.05, "aileron should settle near neutral: {steady:?}");
    assert!(steady[19] > 1.10, "bank should build load factor: {steady:?}");
}

#[test]
fn heavy_jet_rolls_slower_and_uses_a_tighter_bank_limit_than_the_prop() {
    let mut prop = game();
    let mut jet = game();
    tap(&mut prop, "KeyY");
    prop.hold("KeyW", 29500.);
    tap(&mut jet, "KeyP");
    jet.hold("KeyW", 36000.);

    prop.hold("KeyD", 1000.);
    jet.hold("KeyD", 1000.);
    assert!(jet_bank(&jet) < prop_bank(&prop) * 0.65);

    jet.hold("KeyD", 6000.);
    let deg = 180. / std::f32::consts::PI;
    assert!((jet_bank(&jet) * deg - 25.).abs() < 0.5, "{:?}", flight(&jet));

    fn prop_bank(g: &Game) -> f32 {
        flight(g)[5]
    }
    fn jet_bank(g: &Game) -> f32 {
        flight(g)[5]
    }
}

#[test]
fn rudder_pedals_deflect_surface_couple_bank_and_damp_on_release() {
    let mut g = game();
    tap(&mut g, "KeyF");
    g.hold("KeyW", 29500.);
    let before = flight(&g);
    g.hold("Period", 1500.);
    let slipping = flight(&g);
    assert!(slipping[18] > 0.5, "rudder should deflect right: {slipping:?}");
    assert!(slipping[5] > 0.03, "dihedral should couple right bank: {slipping:?}");
    assert!(slipping[3] > before[3] + 0.02, "{slipping:?}");
    g.run(3500.);
    let settled = flight(&g);
    assert!(settled[18].abs() < 0.05 && settled[5].abs() < 0.01, "{settled:?}");
}

#[test]
fn attitude_hold_keeps_bank_and_pitch_until_level_command() {
    use exact_game::Args;

    let mut g = game();
    let hold_opts = Options {
        handling: "standard,0".into(),
        ..Options::default()
    };
    g.bind(&hold_opts.values(), None).unwrap();
    tap(&mut g, "KeyF");
    g.hold("KeyW", 29500.);
    g.key_down("KeyD");
    g.hold("ArrowUp", 1000.);
    g.key_up("KeyD");
    g.run(1500.);
    let held = flight(&g);
    assert!(held[5] > 0.25 && held[4] > 0.2, "should hold bank & pitch: {held:?}");
    g.run(1500.);
    let still_held = flight(&g);
    assert!((still_held[5] - held[5]).abs() < 0.02, "{still_held:?}");
    assert!((still_held[4] - held[4]).abs() < 0.02, "{still_held:?}");
    tap(&mut g, "KeyV");
    g.run(3500.);
    let leveled = flight(&g);
    assert!(leveled[5].abs() < 0.02 && leveled[4].abs() < 0.02, "{leveled:?}");
}

#[test]
fn turn_response_scales_manual_bank_and_equals_minus_adjust_throttle() {
    use exact_game::Args;

    let bank_after = |mode: &str| {
        let mut g = game();
        let opts = Options {
            handling: format!("{mode},1"),
            ..Options::default()
        };
        g.bind(&opts.values(), None).unwrap();
        tap(&mut g, "KeyF");
        g.hold("KeyW", 29500.);
        g.hold("KeyD", 900.);
        flight(&g)[5]
    };
    let gentle = bank_after("gentle");
    let standard = bank_after("standard");
    let quick = bank_after("quick");
    assert!(gentle < standard && standard < quick, "{gentle} {standard} {quick}");

    let mut g = game();
    tap(&mut g, "KeyF");
    tap(&mut g, "KeyL");
    let base = flight(&g)[7];
    g.hold("Equal", 500.);
    assert!(flight(&g)[7] > base + 0.25);
    g.hold("Minus", 600.);
    assert!(flight(&g)[7] < base);
}

#[test]
fn manual_pitch_handover_from_assisted_climb_has_no_vertical_jump() {
    let mut g = game();
    tap(&mut g, "KeyF");
    g.hold("KeyW", 22000.);
    let before = flight(&g);
    assert!(before[8] > 5., "should be climbing: {before:?}");
    g.hold("ArrowDown", 1000. / 60.);
    let after = flight(&g);
    assert!(
        (after[4] - before[4]).abs() < 0.03 && (after[8] - before[8]).abs() < 1.5,
        "handover jumped: before={before:?} after={after:?}"
    );
}

// one number for every published state of a flight, in the order of its ticks.
fn trace(g: &mut Game, sum: &mut u64, ms: f32) {
    for _ in 0..(ms / 20.) as usize {
        g.run(20.);
        for byte in published(g, "flight").bytes() {
            *sum = (*sum ^ u64::from(byte)).wrapping_mul(0x100_0000_01b3);
        }
    }
}

// the wind is an option. without it nobody may feel that it exists: these numbers come from
// the flight as it was before there was any wind.
#[test]
fn calm_air_keeps_every_tick_as_it_was() {
    let mut sums = Vec::new();
    for (airport, weather) in [("KeyY", ""), ("KeyP", ""), ("KeyY", "rain")] {
        let mut g: Game = Sim::new(Options {
            weather: weather.into(),
            ..Options::default()
        })
        .unwrap();
        let mut sum = 0xcbf2_9ce4_8422_2325;
        // a departure with turns, a climb and a dive.
        tap(&mut g, airport);
        for (key, ms) in [("KeyW", 30000.), ("KeyA", 3000.), ("ArrowUp", 2000.), ("Period", 1500.), ("KeyD", 5000.), ("ArrowDown", 2500.), ("KeyV", 1500.)] {
            g.key_down(key);
            trace(&mut g, &mut sum, ms);
            g.key_up(key);
            trace(&mut g, &mut sum, 1000.);
        }
        // an approach by hand, and one with the glide of the brake down to the stop.
        for hold in ["KeyA", "Space"] {
            tap(&mut g, "KeyL");
            g.key_down(hold);
            trace(&mut g, &mut sum, if hold == "Space" { 60000. } else { 1200. });
            g.key_up(hold);
            trace(&mut g, &mut sum, 4000.);
        }
        sums.push(sum);
    }
    assert_eq!(
        sums,
        [
            1_123_772_230_782_659_532,
            2_919_933_712_068_327_225,
            17_537_592_246_628_925_426
        ]
    );
}

const WIND: f32 = 6.;

// the landing practice with the wind that pushes to one side: right is 1, left is -1.
fn practice(serial: u32, push: i8) -> Game {
    let mut g = game();
    tap(&mut g, "KeyY");
    let options = Options {
        journey: format!("{serial},crosswind,{push}"),
        ..Options::default()
    };
    g.bind(&options.values(), None).unwrap();
    g.run(20.);
    g
}

// metres to the right of the middle line of the runway, and metres beyond its threshold.
fn off_course(g: &Game) -> [f32; 2] {
    let mut start = game();
    tap(&mut start, "KeyY");
    let (at, p) = (flight(&start), flight(g));
    let (sin, cos) = at[3].sin_cos();
    let (x, z) = (p[0] - at[0], p[2] - at[2]);
    [x * cos + z * sin, x * sin - z * cos]
}

#[test]
fn the_other_wind_drifts_to_the_other_side_and_calm_air_not_at_all() {
    let [right, calm, left] = [1, 0, -1].map(|push| {
        let mut g = practice(1, push);
        g.run(10000.);
        off_course(&g)[0]
    });
    assert!((right - 10. * WIND).abs() < 1., "{right}");
    assert!((right + left).abs() < 0.2, "{right} {left}");
    assert!(calm.abs() < 0.1, "{calm}");
}

#[test]
fn calm_practice_is_the_ordinary_approach_and_a_new_flight_has_no_wind() {
    let mut ordinary = game();
    tap(&mut ordinary, "KeyY");
    ordinary.tap("KeyL");
    ordinary.run(20.);
    let mut calm = practice(1, 0);
    assert!(published(&calm, "wind").split(',').all(|v| v.parse() == Ok(0_f32)));
    for g in [&mut ordinary, &mut calm] {
        g.key_down("Space");
    }
    for _ in 0..3000 {
        assert_eq!(published(&ordinary, "flight"), published(&calm, "flight"));
        ordinary.run(20.);
        calm.run(20.);
    }
    assert_eq!(flight(&calm)[9], 4.);
    // the same wind again in the next try, and none in a new flight.
    let mut windy = practice(2, -1);
    let wind = published(&windy, "wind");
    tap(&mut windy, "KeyL");
    assert_eq!(published(&windy, "wind"), wind);
    for key in ["KeyX", "KeyY", "KeyP", "KeyF"] {
        let mut g = practice(3, 1);
        tap(&mut g, key);
        assert_eq!(published(&g, "wind"), "", "{key}");
    }
}

#[test]
fn a_nose_that_points_into_the_wind_lands_and_then_swings_onto_the_runway() {
    for push in [1, -1] {
        let mut g = practice(1, push);
        let strip = flight(&g)[3];
        let mut nose = 0.;
        g.key_down("Space");
        while flight(&g)[9] == 2. {
            let p = flight(&g);
            nose = p[3] - strip;
            // turn until the way over the ground leads back to the middle line.
            let back = (off_course(&g)[0] * -0.25).clamp(-8., 8.) - WIND * f32::from(push);
            let more = ((back / p[6] - nose) * 3.).clamp(-0.3, 0.3) - p[5];
            if more.abs() > 0.04 {
                let key = if more > 0. { "KeyD" } else { "KeyA" };
                g.key_down(key);
                g.run(100.);
                g.key_up(key);
            }
            g.run(100.);
        }
        assert_eq!(flight(&g)[9], 4., "{:?}", off_course(&g));
        assert!(off_course(&g)[0].abs() < 8., "{:?}", off_course(&g));
        assert!(nose * f32::from(push) < -0.07, "{nose}");
        g.run(1500.);
        assert!((flight(&g)[3] - strip).abs() < 0.002);
    }
}
