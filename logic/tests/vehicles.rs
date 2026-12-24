use exact_game::{Args, Sim};
use toronto_drive_logic::{Options, TorontoDrive};

fn launch(model: &str) -> (Sim<TorontoDrive>, Options) {
    let settings = Options {
        vehicle: model.to_owned(),
        ..Options::default()
    };
    let mut game = Sim::new(Options::default()).unwrap();
    game.bind(&settings.values(), None).unwrap();
    game.key_down("KeyW");
    game.run(1300.);
    game.key_up("KeyW");
    (game, settings)
}

fn fields(game: &Sim<TorontoDrive>) -> Vec<f32> {
    game.world()
        .published("pose")
        .unwrap()
        .as_str()
        .unwrap()
        .split(',')
        .map(|x| x.parse().unwrap())
        .collect()
}

#[test]
fn garage_cars_have_independent_powertrains() {
    let speed = |model: &str| fields(&launch(model).0)[7];
    let speeds = ["trail", "sedan", "gt", "track"].map(speed);
    // both 911s share the flat six and pdk. the wing changes the high
    // speed balance, with almost no effect on the first second of launch.
    assert!(speeds[1] > speeds[0] + 0.6, "{speeds:?}");
    assert!(speeds[2].min(speeds[3]) > speeds[1] + 0.9, "{speeds:?}");
    assert!((speeds[2] - speeds[3]).abs() < 0.08, "{speeds:?}");
}

#[test]
fn a_nearby_car_can_take_one_impulse_and_repairs_require_stopping() {
    let (mut game, mut settings) = launch("gt");
    let pose = fields(&game);
    let damage =
        |g: &Sim<TorontoDrive>| g.world().published("damage").unwrap().as_number().unwrap();
    for invalid in ["0,100,100,0,-1,0,0", "1,0,0,NaN,0,0,0", "2,0"] {
        settings.traffic = invalid.to_owned();
        game.bind(&settings.values(), None).unwrap();
        game.run(18.);
        assert_eq!(damage(&game), 0.);
    }
    settings.traffic = format!("3,{},{},0,-1,0,4", pose[0], pose[1] - 3.);
    game.bind(&settings.values(), None).unwrap();
    game.run(18.);
    let after = fields(&game)[7];
    let loss = damage(&game);
    assert!(after < pose[7] - 4. && loss > 0.);
    settings.vehicle = "gt,1".into();
    game.bind(&settings.values(), None).unwrap();
    game.run(50.);
    assert_eq!(damage(&game), loss);
    assert!((fields(&game)[7] - after).abs() < 1.);
    game.key_down("Space");
    game.run(1400.);
    assert_eq!(damage(&game), 0.);
}

#[test]
fn map_travel_keeps_the_selected_vehicle_and_its_damage() {
    let (mut g, mut settings) = launch("gt");
    let pose = fields(&g);
    settings.traffic = format!("1,{},{},0,-1,0,4", pose[0], pose[1] - 3.);
    g.bind(&settings.values(), None).unwrap();
    g.run(18.);
    let damage =
        |g: &Sim<TorontoDrive>| g.world().published("damage").unwrap().as_number().unwrap();
    let loss = damage(&g);
    assert!(loss > 0.);
    settings.journey = "1,drive,9,-333,0.98".into();
    g.bind(&settings.values(), None).unwrap();
    g.run(100.);
    assert_eq!(&fields(&g)[..3], &[9., -333., 0.98]);
    // reconfiguring a different vehicle would have cleared the damage at rest.
    assert_eq!(damage(&g), loss);
    settings.vehicle = "track".into();
    g.bind(&settings.values(), None).unwrap();
    g.run(34.);
    assert_eq!(damage(&g), 0.);
}

#[test]
fn steering_does_not_release_the_accelerator() {
    for model in ["track", "sedan", "gt", "trail"] {
        let mut game = Sim::<TorontoDrive>::new(Options {
            vehicle: model.to_owned(),
            ..Options::default()
        })
        .unwrap();
        game.key_down("KeyW");
        game.run(1100.);
        game.key_down("KeyA");
        game.run(300.);
        let pose = fields(&game);
        assert_eq!(pose[13], 1., "{model} pedal pressure");
        assert!(pose[8] < -0.98, "{model} rack input {}", pose[8]);
        game.key_up("KeyA");
        game.run(170.);
        let pose = fields(&game);
        assert_eq!(pose[13], 1.);
        assert_eq!(pose[8], 0.);
    }
}
