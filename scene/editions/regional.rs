static TERRAIN: &[u8] = include_bytes!("terrain.bin");
static OFFSETS: &[u8] = include_bytes!("cells.bin");
static BLOCKS: &[u8] = include_bytes!("blocks.bin");

pub fn terrain(x: f32, z: f32) -> f32 {
    let ground = ground(x, z);
    DECKS
        .iter()
        .filter_map(|deck| over(deck, x, z))
        .fold(ground, f32::max)
}

// the height of a walkway at a place, if it lies on it.
fn over(&[a, b, c, d, half, from, to]: &[f32; 7], x: f32, z: f32) -> Option<f32> {
    let (dx, dz, u, v) = (c - a, d - b, x - a, z - b);
    let long = dx * dx + dz * dz;
    let (t, off) = ((u * dx + v * dz) / long, u * dz - v * dx);
    ((0. ..=1.).contains(&t) && off * off <= half * half * long).then(|| from + (to - from) * t)
}

fn ground(x: f32, z: f32) -> f32 {
    // a town in the first grid may have finer posts of its own.
    let mut start = GRIDS.iter().map(|(_, [r, c], _)| (r + 1) * (c + 1)).sum();
    for &patch in PATCHES {
        let ([north, west, dx, dz], [rows, cols], _) = patch;
        if x >= north && x <= north + dx * rows as f32 && z <= west && z >= west - dz * cols as f32
        {
            return level(patch, start, x, z);
        }
        start += (rows + 1) * (cols + 1);
    }
    // the second grid begins where the first one ends in the west.
    let second = GRIDS.len() > 1 && z > GRIDS[0].0[1];
    let start = if second {
        (GRIDS[0].1[0] + 1) * (GRIDS[0].1[1] + 1)
    } else {
        0
    };
    level(GRIDS[second as usize], start, x, z)
}

fn level(grid: ([f32; 4], [usize; 2], f32), start: usize, x: f32, z: f32) -> f32 {
    let ([north, west, dx, dz], [rows, cols], metre) = grid;
    let height = |r: usize, c: usize| {
        let i = 2 * (start + r * (cols + 1) + c);
        i16::from_le_bytes([TERRAIN[i], TERRAIN[i + 1]]) as f32 * metre
    };
    let u = ((x - north) / dx).clamp(0., rows as f32);
    let v = ((west - z) / dz).clamp(0., cols as f32);
    let r = (u as usize).min(rows - 1);
    let c = (v as usize).min(cols - 1);
    let (a, b) = (u - r as f32, v - c as f32);
    if a + b <= 1. {
        (1. - a - b) * height(r, c) + a * height(r + 1, c) + b * height(r, c + 1)
    } else {
        (a + b - 1.) * height(r + 1, c + 1)
            + (1. - a) * height(r, c + 1)
            + (1. - b) * height(r + 1, c)
    }
}

pub fn nearby(x: f32, z: f32) -> impl Iterator<Item = [f32; 6]> {
    let [n, e, s, w] = BOUNDS;
    let (r, c) = (((x - n) / TILE) as usize, ((z - e) / TILE) as usize);
    let index = r * COLS + c;
    let offset =
        |i: usize| u32::from_le_bytes(OFFSETS[4 * i..4 * i + 4].try_into().unwrap()) as usize * 12;
    let bytes = if (n..s).contains(&x) && (e..w).contains(&z) {
        &BLOCKS[offset(index)..offset(index + 1)]
    } else {
        &[]
    };
    // decimetres from the corner of the square, three sizes, and the angle.
    let corner = [n + r as f32 * TILE, e + c as f32 * TILE, 0., 0., 0., 0.];
    bytes.chunks_exact(12).map(move |b| {
        std::array::from_fn(|i| {
            let small = i16::from_le_bytes([b[2 * i], b[2 * i + 1]]) as f32;
            corner[i] + small * if i < 5 { 0.1 } else { 0.0001 }
        })
    })
}

pub fn roof(x: f32, z: f32) -> f32 {
    let mut level = terrain(x, z);
    for [a, b, w, d, h, angle] in nearby(x, z) {
        let (u, v) = (x - a, z - b);
        if u.abs() + v.abs() > w + d {
            continue;
        }
        let (c, s) = (exact_game::math::cos(angle), exact_game::math::sin(angle));
        if (u * c + v * s).abs() <= w * 0.5 && (v * c - u * s).abs() <= d * 0.5 {
            level = level.max(terrain(a, b) + h);
        }
    }
    level
}
