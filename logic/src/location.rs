// bremner, 275 m along the original route in the right-hand lane.
use super::ground::{Cell, Ground};
use exact_game::Vec2;
pub const START: Vec2 = Vec2::new(21.745, -268.604);
pub const HEADING: f32 = -0.47884;
pub const FLIGHT: bool = true;
pub const REGIONAL: bool = false;
pub const RUNWAY_PAIRS: &[[u8; 2]] = &[];
pub const SCENIC_APPROACHES: &[(u8, f32)] = &[];
pub const ACCESS: &[[f32; 3]] = &[];
pub const JET_DIMENSIONS: &[[f32; 5]] = &[];
pub const GATES: &[[f32; 2]] = &[];
// all of this city comes in blocks. the land of a region comes in squares, see scene/editions/regional.rs.
pub const SIDE: usize = 1;
pub const HIGHEST: f32 = 0.;
pub static LAND_START: &[u8] = &[];
#[cfg(not(target_arch = "wasm32"))]
pub static LAND: &[u8] = &[];
pub fn square(_: Vec2) -> Cell {
    (0, 0)
}
pub fn nearby(_: &Ground, _: f32, _: f32) -> impl Iterator<Item = [f32; 6]> {
    std::iter::empty()
}
pub fn terrain(_: &Ground, _: f32, _: f32) -> f32 {
    0.
}
pub fn roof(_: &Ground, x: f32, z: f32) -> f32 {
    super::airports::roof(x, z)
}
