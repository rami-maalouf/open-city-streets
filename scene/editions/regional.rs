// the land beyond the streets of the district: how high it is, and its houses. it comes in squares, those
// around the player from the page, see ground.rs and scene/editions/world/region-ground.js.
use super::ground::{Cell, Ground, Land};
use exact_game::Vec2;

pub static LAND_START: &[u8] = include_bytes!("land-start.bin");
#[cfg(not(target_arch = "wasm32"))]
pub static LAND: &[u8] = include_bytes!("land.bin");

// a place on the raster of the heights: its square, its step in there, and how far it is into that step.
fn spot(x: f32, z: f32) -> (Cell, usize, [f32; 2]) {
    let [north, west, dx, dz] = RASTER;
    let u = ((x - north) / dx).clamp(0., CELLS as f32);
    let v = ((west - z) / dz).clamp(0., CELLS as f32);
    let r = (u as usize).min(CELLS - 1);
    let c = (v as usize).min(CELLS - 1);
    (
        ((r / SIDE) as i32, (c / SIDE) as i32),
        r % SIDE * (SIDE + 1) + c % SIDE,
        [u - r as f32, v - c as f32],
    )
}

pub fn square(p: Vec2) -> Cell {
    spot(p.x, p.y).0
}

pub fn terrain(ground: &Ground, x: f32, z: f32) -> f32 {
    let (cell, at, [a, b]) = spot(x, z);
    let Some(Land { heights, .. }) = ground.land(cell) else {
        return 0.;
    };
    let height = |r: usize, c: usize| heights[at + r * (SIDE + 1) + c];
    if a + b <= 1. {
        (1. - a - b) * height(0, 0) + a * height(1, 0) + b * height(0, 1)
    } else {
        (a + b - 1.) * height(1, 1) + (1. - a) * height(0, 1) + (1. - b) * height(1, 0)
    }
}

// the houses that a car or a wing may touch here: the middle, the width and the depth, the height of the
// roof above the sea, and the angle.
pub fn nearby(ground: &Ground, x: f32, z: f32) -> impl Iterator<Item = [f32; 6]> + '_ {
    ground
        .land(square(Vec2::new(x, z)))
        .into_iter()
        .flat_map(|land| land.houses.iter().copied())
}

pub fn roof(ground: &Ground, x: f32, z: f32) -> f32 {
    let mut level = terrain(ground, x, z);
    for [a, b, w, d, top, angle] in nearby(ground, x, z) {
        let (u, v) = (x - a, z - b);
        if u.abs() + v.abs() > w + d {
            continue;
        }
        let (c, s) = (exact_game::math::cos(angle), exact_game::math::sin(angle));
        if (u * c + v * s).abs() <= w * 0.5 && (v * c - u * s).abs() <= d * 0.5 {
            level = level.max(top);
        }
    }
    level
}
