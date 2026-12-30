// bremner, 275 m along the original route in the right-hand lane.
use exact_game::Vec2;
pub const START: Vec2 = Vec2::new(21.745, -268.604);
pub const HEADING: f32 = -0.47884;
pub const FLIGHT: bool = true;
pub const REGIONAL: bool = false;
// the greater toronto road survey extends beyond the two-airport flight chart.
pub const DRIVING_BOUNDS: [f32; 4] = [-98304., -79872., 61440., 110592.];
pub const RUNWAY_PAIRS: &[[u8; 2]] = &[];
pub const SCENIC_APPROACHES: &[(u8, f32)] = &[];
pub const ACCESS: &[[f32; 3]] = &[];
pub const JET_DIMENSIONS: &[[f32; 5]] = &[];
pub const GATES: &[[f32; 2]] = &[];
pub fn nearby(_: f32, _: f32) -> impl Iterator<Item = [f32; 6]> {
    std::iter::empty()
}
pub fn terrain(_: f32, _: f32) -> f32 {
    0.
}
