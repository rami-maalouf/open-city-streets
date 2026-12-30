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
// all of this city comes in blocks. the land of a region comes in squares, see Land in ground.rs.
pub const RASTER: [f32; 4] = [0., 0., 1., 1.];
pub const CELLS: [usize; 2] = [1, 1];
pub const UNIT: f32 = 1.;
pub const SIDE: usize = 1;
pub const DETAIL: &[[i32; 5]] = &[];
pub const DECKS: &[[f32; 7]] = &[];
pub const HIGHEST: f32 = 0.;
#[cfg(any(target_arch = "wasm32", test))]
pub static LAND_START: &[u8] = &[];
#[cfg(not(target_arch = "wasm32"))]
pub static LAND: &[u8] = &[];
