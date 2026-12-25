// the walls, poles, parked cars and streets that the player can touch, in blocks of 512 m.
// scene/pack/ground.mjs writes them.
//
// a block holds everything that reaches into its cell, so a question about one place needs one
// block. the program carries those around the start, and the page sends the others while the
// player moves. so a larger city costs the simulation nothing. a plane asks for the roofs of
// the cells below it in the same way.
use super::district::{BOUNDS, TALLEST};
use super::location::{self, CELLS, HIGHEST, RASTER, REGIONAL, SIDE, UNIT};
use super::road_data::G63;
use exact_game::*;
use std::fmt::Write;
use std::sync::LazyLock;

const CELL: f32 = 512.;
const TILE: f32 = 32.;
const TILES: usize = (CELL / TILE) as usize;
// metres around the player in which the page should have sent every block, and metres in which
// the world waits for them.
const AHEAD: f32 = 320.;
const NEED: f32 = 24.;
// roofs are squares of 4 m. a plane asks for those that it can reach within a second or two.
const ROOF: f32 = 4.;
const ROOFS: usize = (CELL / ROOF) as usize;
const SKY: f32 = 1000.;
// the oldest piece leaves when there are more.
const KEEP: usize = 96;

pub(crate) type Cell = (i32, i32);

// radius and mass of each kind of street furniture, in the order of deck/props.js.
const KINDS: [[f32; 2]; 19] = [
    [0.19, 1.],
    [0.2, 1.3],
    [0.08, 0.42],
    [0.14, 0.6],
    // a bin, a hydrant, a bench, a rack, a bicycle, a moped, a box for papers and one for letters.
    [0.36, 0.5],
    [0.15, 1.1],
    [0.5, 0.65],
    [0.08, 0.25],
    [0.3, 0.15],
    [0.35, 0.55],
    [0.25, 0.22],
    [0.33, 0.8],
    // a planter, a table, a chair, a board, a cart with food, a meter and crates of fruit.
    [0.45, 1.2],
    [0.35, 0.16],
    [0.24, 0.05],
    [0.28, 0.07],
    [0.7, 1.6],
    [0.07, 0.3],
    [0.42, 0.4],
];

#[derive(Clone, Copy)]
pub(crate) struct Prop {
    pub id: u32,
    pub at: Vec2,
    pub radius: f32,
    pub mass: f32,
}

// a car that still stands where the map has it.
#[derive(Clone, Copy)]
pub(crate) struct Still {
    pub id: u32,
    pub at: Vec2,
    pub angle: f32,
}

// what lies near each square of a block, as positions in its lists.
#[derive(Default)]
struct Tile {
    walls: Vec<u16>,
    parks: Vec<u16>,
    obstacles: Vec<u16>,
    props: Vec<u16>,
    roads: Vec<u16>,
}

#[derive(Default)]
pub(crate) struct Block {
    cell: Cell,
    walls: Vec<Vec<[f32; 2]>>,
    parks: Vec<Vec<[f32; 2]>>,
    obstacles: Vec<[f32; 3]>,
    props: Vec<Prop>,
    parked: Vec<Still>,
    roads: Vec<[f32; 5]>,
    tiles: Vec<Tile>,
}

// the part of a block around one place.
pub(crate) struct Around<'a> {
    block: &'a Block,
    tile: &'a Tile,
}

impl<'a> Around<'a> {
    pub fn walls(&self) -> impl Iterator<Item = &'a [[f32; 2]]> {
        let block = self.block;
        self.tile.walls.iter().map(|&i| &*block.walls[i as usize])
    }
    pub fn parks(&self) -> impl Iterator<Item = &'a [[f32; 2]]> {
        let block = self.block;
        self.tile.parks.iter().map(|&i| &*block.parks[i as usize])
    }
    pub fn obstacles(&self) -> impl Iterator<Item = [f32; 3]> + 'a {
        let block = self.block;
        self.tile
            .obstacles
            .iter()
            .map(|&i| block.obstacles[i as usize])
    }
    pub fn props(&self) -> impl Iterator<Item = Prop> + 'a {
        let block = self.block;
        self.tile.props.iter().map(|&i| block.props[i as usize])
    }
    pub fn roads(&self) -> impl Iterator<Item = [f32; 5]> + 'a {
        let block = self.block;
        self.tile.roads.iter().map(|&i| block.roads[i as usize])
    }
    // a block has few of them, so they need no tiles.
    pub fn parked(&self) -> impl Iterator<Item = Still> + 'a {
        self.block.parked.iter().copied()
    }
}

struct Reader<'a> {
    bytes: &'a [u8],
    corner: (i32, i32),
    place: (i32, i32),
}

impl Reader<'_> {
    fn number(&mut self) -> Option<i32> {
        let (mut value, mut shift) = (0u32, 0);
        loop {
            let (&byte, rest) = self.bytes.split_first()?;
            self.bytes = rest;
            value |= u32::from(byte & 127) << shift;
            if byte < 128 {
                return Some((value >> 1) as i32 ^ -((value & 1) as i32));
            }
            shift += 7;
            if shift > 28 {
                return None;
            }
        }
    }
    // no list is longer than the bytes that are left, whatever a broken block says.
    fn list<T>(&mut self, mut item: impl FnMut(&mut Self) -> Option<T>) -> Option<Vec<T>> {
        self.place = self.corner;
        let count = self.number()?;
        if count < 0 || count as usize > self.bytes.len() {
            return None;
        }
        (0..count).map(|_| item(self)).collect()
    }
    fn go(&mut self) -> Option<[f32; 2]> {
        self.place.0 = self.place.0.checked_add(self.number()?)?;
        self.place.1 = self.place.1.checked_add(self.number()?)?;
        Some([self.place.0 as f32 / 100., self.place.1 as f32 / 100.])
    }
    fn fine(&mut self) -> Option<f32> {
        Some(self.number()? as f32 / 1000.)
    }
    fn outlines(&mut self) -> Option<Vec<Vec<[f32; 2]>>> {
        self.list(|r| {
            let corners = r.number()?;
            if corners < 3 || corners as usize > r.bytes.len() {
                return None;
            }
            (0..corners).map(|_| r.go()).collect()
        })
    }
}

impl Block {
    fn new(cell: Cell, bytes: &[u8]) -> Option<Self> {
        let limit = |n: i32| (-400..400).contains(&n);
        if !limit(cell.0) || !limit(cell.1) {
            return None;
        }
        let corner = (cell.0 * CELL as i32 * 100, cell.1 * CELL as i32 * 100);
        if bytes.is_empty() {
            return Some(Self {
                cell,
                ..Self::default()
            });
        }
        let mut r = Reader {
            bytes,
            corner,
            place: corner,
        };
        let walls = r.outlines()?;
        let parks = r.outlines()?;
        let obstacles = r.list(|r| {
            let [x, z] = r.go()?;
            Some([x, z, r.fine()?])
        })?;
        let mut id = 0;
        let props = r.list(|r| {
            id += r.number()?;
            let at = Vec2::from_array(r.go()?);
            let [radius, mass] = *KINDS.get(r.number()? as usize)?;
            Some(Prop {
                id: id as u32,
                at,
                radius,
                mass,
            })
        })?;
        id = 0;
        let parked = r.list(|r| {
            id += r.number()?;
            Some(Still {
                id: id as u32,
                at: Vec2::from_array(r.go()?),
                angle: r.fine()?,
            })
        })?;
        let roads = r.list(|r| {
            let ([x, z], [u, v]) = (r.go()?, r.go()?);
            Some([x, z, u, v, r.fine()?])
        })?;
        let mut block = Self {
            cell,
            walls,
            parks,
            obstacles,
            props,
            parked,
            roads,
            tiles: Vec::new(),
        };
        block.sort()?;
        Some(block)
    }

    // file every shape in the squares that its expanded box touches.
    fn sort(&mut self) -> Option<()> {
        let mut tiles: Vec<Tile> = (0..TILES * TILES).map(|_| Tile::default()).collect();
        let (left, top) = (self.cell.0 as f32 * CELL, self.cell.1 as f32 * CELL);
        let mut add = |[x, z, u, v]: [f32; 4],
                       margin: f32,
                       index: usize,
                       list: fn(&mut Tile) -> &mut Vec<u16>|
         -> Option<()> {
            let first = |v: f32| (v / TILE).floor().clamp(0., TILES as f32) as usize;
            let last = |v: f32| ((v / TILE).floor() + 1.).clamp(0., TILES as f32) as usize;
            let index = u16::try_from(index).ok()?;
            for col in first(x - margin - left)..last(u + margin - left) {
                for row in first(z - margin - top)..last(v + margin - top) {
                    list(&mut tiles[col * TILES + row]).push(index);
                }
            }
            Some(())
        };
        let bounds = |outline: &[[f32; 2]]| {
            let [x, z] = outline[0];
            outline.iter().fold([x, z, x, z], |[a, b, c, d], &[x, z]| {
                [a.min(x), b.min(z), c.max(x), d.max(z)]
            })
        };
        for (i, wall) in self.walls.iter().enumerate() {
            add(bounds(wall), G63.half_width, i, |t| &mut t.walls)?;
        }
        for (i, park) in self.parks.iter().enumerate() {
            add(bounds(park), G63.half_length, i, |t| &mut t.parks)?;
        }
        for (i, &[x, z, r]) in self.obstacles.iter().enumerate() {
            add([x, z, x, z], G63.half_width + r, i, |t| &mut t.obstacles)?;
        }
        for (i, prop) in self.props.iter().enumerate() {
            let [x, z] = prop.at.to_array();
            add([x, z, x, z], G63.half_width + prop.radius, i, |t| {
                &mut t.props
            })?;
        }
        for (i, &[x, z, u, v, width]) in self.roads.iter().enumerate() {
            add([x.min(u), z.min(v), x.max(u), z.max(v)], width, i, |t| {
                &mut t.roads
            })?;
        }
        self.tiles = tiles;
        Some(())
    }
}

// base64 as every browser writes it.
pub(crate) fn unpack(text: &str) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(text.len() / 4 * 3);
    let (mut bits, mut count) = (0u32, 0);
    for c in text.trim_end_matches('=').bytes() {
        let six = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => return None,
        };
        bits = (bits << 6 | u32::from(six)) & 0xffff;
        count += 6;
        if count >= 8 {
            count -= 8;
            out.push((bits >> count) as u8);
        }
    }
    Some(out)
}

// the highest point in every square of a cell, in metres.
#[derive(Default)]
struct Roofs {
    cell: Cell,
    heights: Vec<u16>,
}

impl Roofs {
    // a height lasts for some squares, then it changes by a step.
    fn new(cell: Cell, bytes: &[u8]) -> Option<Self> {
        let mut r = Reader {
            bytes,
            corner: (0, 0),
            place: (0, 0),
        };
        let (mut heights, mut height) = (Vec::with_capacity(ROOFS * ROOFS), 0);
        while !r.bytes.is_empty() {
            let run = r.number()?;
            height += r.number()?;
            if run < 1 || heights.len() + run as usize > ROOFS * ROOFS {
                return None;
            }
            heights.resize(heights.len() + run as usize, u16::try_from(height).ok()?);
        }
        Some(Self { cell, heights })
    }
}

// a square of the land around a district, see scene/editions/world/region-ground.js.
struct Land {
    cell: Cell,
    // the corners of its steps on the raster of the region, row after row.
    heights: Vec<f32>,
    houses: Vec<[f32; 6]>,
}

// a place on the raster of the land: its square, its step in there, and how far it is into that step. the
// corner of a step is a whole number, so the way from there loses nothing.
fn spot(x: f32, z: f32) -> (Cell, usize, [f32; 2]) {
    let [north, west, dx, dz] = RASTER;
    let r = (((x - north) / dx) as usize).min(CELLS[0] - 1);
    let c = (((west - z) / dz) as usize).min(CELLS[1] - 1);
    (
        ((r / SIDE) as i32, (c / SIDE) as i32),
        r % SIDE * (SIDE + 1) + c % SIDE,
        [
            ((x - (north + r as f32 * dx)) / dx).clamp(0., 1.),
            (((west - c as f32 * dz) - z) / dz).clamp(0., 1.),
        ],
    )
}

impl Land {
    fn new(cell: Cell, bytes: &[u8]) -> Option<Self> {
        const CORNERS: usize = (SIDE + 1) * (SIDE + 1);
        if bytes.is_empty() {
            return Some(Self {
                cell,
                heights: vec![0.; CORNERS],
                houses: Vec::new(),
            });
        }
        let mut r = Reader {
            bytes,
            corner: (0, 0),
            place: (0, 0),
        };
        let mut height = 0i32;
        let mut heights = Vec::with_capacity(CORNERS);
        for _ in 0..CORNERS {
            height = height.checked_add(r.number()?)?;
            heights.push(height as f32 * UNIT);
        }
        let houses = r.list(|r| {
            let [x, z] = r.go()?;
            let mut size = || Some(r.number()? as f32 / 100.);
            Some([x, z, size()?, size()?, size()?, r.number()? as f32 / 1e4])
        })?;
        r.bytes.is_empty().then_some(Self {
            cell,
            heights,
            houses,
        })
    }
}

// one piece of the map: what stands on the ground of a cell, how high it reaches, or a square of the land.
enum Piece {
    Block(Block),
    Roofs(Roofs),
    Land(Land),
}

impl Piece {
    // a message of the page: the kind, the two numbers of the cell and the bytes as base64.
    fn read(text: &str) -> Option<Self> {
        let mut fields = text.splitn(4, ' ');
        let kind = fields.next()?;
        let cell = (fields.next()?.parse().ok()?, fields.next()?.parse().ok()?);
        let bytes = unpack(fields.next().unwrap_or(""))?;
        match kind {
            "ground" => Block::new(cell, &bytes).map(Self::Block),
            "roofs" => Roofs::new(cell, &bytes).map(Self::Roofs),
            "land" if location::REGIONAL => Land::new(cell, &bytes).map(Self::Land),
            _ => None,
        }
    }
}

// the pieces of a program one after the other: cell, size and bytes of each.
fn shelf(mut bytes: &[u8]) -> impl Iterator<Item = (Cell, &[u8])> {
    std::iter::from_fn(move || {
        let ([a, b, c, d, size @ ..], rest) = bytes.split_first_chunk::<8>()?;
        let cell = (
            i16::from_le_bytes([*a, *b]).into(),
            i16::from_le_bytes([*c, *d]).into(),
        );
        let (piece, rest) = rest.split_at(u32::from_le_bytes(*size) as usize);
        bytes = rest;
        Some((cell, piece))
    })
}
fn open<T>(bytes: &[u8], read: fn(Cell, &[u8]) -> Option<T>) -> Vec<T> {
    shelf(bytes)
        .map(|(cell, piece)| read(cell, piece).expect("broken piece of the map"))
        .collect()
}

// the page brings what lies further away. without a page the program carries the whole city.
// the pieces are in the order of their cells.
#[cfg(any(target_arch = "wasm32", test))]
static START: LazyLock<Vec<Block>> =
    LazyLock::new(|| open(include_bytes!("start.bin"), Block::new));
#[cfg(any(target_arch = "wasm32", test))]
static NEAR: LazyLock<Vec<Land>> = LazyLock::new(|| open(location::LAND_START, Land::new));
#[cfg(not(target_arch = "wasm32"))]
static GROUND: &[u8] = include_bytes!("ground.bin");
#[cfg(not(target_arch = "wasm32"))]
static ROOFTOPS: &[u8] = include_bytes!("skyline.bin");
#[cfg(not(target_arch = "wasm32"))]
static CITY: LazyLock<Vec<Block>> = LazyLock::new(|| open(GROUND, Block::new));
#[cfg(not(target_arch = "wasm32"))]
static SKYLINE: LazyLock<Vec<Roofs>> = LazyLock::new(|| open(ROOFTOPS, Roofs::new));
#[cfg(not(target_arch = "wasm32"))]
static REGION: LazyLock<Vec<Land>> = LazyLock::new(|| open(location::LAND, Land::new));

#[cfg(test)]
thread_local! {
    // a test can play as a page does.
    pub(crate) static PAGE: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

struct Home {
    blocks: &'static [Block],
    roofs: &'static [Roofs],
    land: &'static [Land],
    whole: bool,
}

fn home() -> Home {
    #[cfg(any(target_arch = "wasm32", test))]
    if cfg!(target_arch = "wasm32") || paged() {
        return Home {
            blocks: &START,
            roofs: &[],
            land: &NEAR,
            whole: false,
        };
    }
    #[cfg(not(target_arch = "wasm32"))]
    return Home {
        blocks: &CITY,
        roofs: &SKYLINE,
        land: &REGION,
        whole: true,
    };
    #[cfg(target_arch = "wasm32")]
    unreachable!()
}

#[cfg(test)]
fn paged() -> bool {
    PAGE.get()
}
#[cfg(all(target_arch = "wasm32", not(test)))]
fn paged() -> bool {
    true
}

fn cell_of(p: Vec2) -> Cell {
    ((p.x / CELL).floor() as i32, (p.y / CELL).floor() as i32)
}

#[derive(Default, Data)]
pub(crate) struct Ground {
    // what the page sent, in its own words. a save holds these, and never the whole city.
    given: Vec<String>,
    #[data(skip)]
    read: Vec<Piece>,
}

impl Ground {
    // the blocks of a save are only text at first.
    pub fn open(&mut self) {
        if self.read.len() != self.given.len() {
            self.given.retain(|text| Piece::read(text).is_some());
            self.read = self.given.iter().filter_map(|t| Piece::read(t)).collect();
        }
    }

    pub fn receive(&mut self, messages: &[String]) {
        for text in messages {
            let known = match Piece::read(text) {
                Some(Piece::Block(block)) if self.block(block.cell).is_none() => {
                    Piece::Block(block)
                }
                Some(Piece::Roofs(roofs)) if self.roofs(roofs.cell).is_none() => {
                    Piece::Roofs(roofs)
                }
                Some(Piece::Land(land)) if self.land(land.cell).is_none() => Piece::Land(land),
                _ => continue,
            };
            if self.given.len() == KEEP {
                self.given.remove(0);
                self.read.remove(0);
            }
            self.given.push(text.clone());
            self.read.push(known);
        }
    }

    fn block(&self, cell: Cell) -> Option<&Block> {
        let home = home().blocks;
        match home.binary_search_by_key(&cell, |block| block.cell) {
            Ok(i) => Some(&home[i]),
            Err(_) => self.read.iter().find_map(|piece| match piece {
                Piece::Block(block) if block.cell == cell => Some(block),
                _ => None,
            }),
        }
    }

    fn roofs(&self, cell: Cell) -> Option<&Roofs> {
        let home = home().roofs;
        match home.binary_search_by_key(&cell, |roofs| roofs.cell) {
            Ok(i) => Some(&home[i]),
            Err(_) => self.read.iter().find_map(|piece| match piece {
                Piece::Roofs(roofs) if roofs.cell == cell => Some(roofs),
                _ => None,
            }),
        }
    }

    // none is flat land without a house, or land that the page still has to bring.
    fn land(&self, cell: Cell) -> Option<&Land> {
        let home = home().land;
        match home.binary_search_by_key(&cell, |land| land.cell) {
            Ok(i) => Some(&home[i]),
            Err(_) => self.read.iter().find_map(|piece| match piece {
                Piece::Land(land) if land.cell == cell => Some(land),
                _ => None,
            }),
        }
    }

    // how high the land of a region is. the seam of a step runs from the south-west to the north-east.
    pub fn terrain(&self, x: f32, z: f32) -> f32 {
        if !REGIONAL {
            return 0.;
        }
        let (cell, at, [a, b]) = spot(x, z);
        let Some(Land { heights, .. }) = self.land(cell) else {
            return 0.;
        };
        let height = |r: usize, c: usize| heights[at + r * (SIDE + 1) + c];
        if a + b <= 1. {
            (1. - a - b) * height(0, 0) + a * height(1, 0) + b * height(0, 1)
        } else {
            (a + b - 1.) * height(1, 1) + (1. - a) * height(0, 1) + (1. - b) * height(1, 0)
        }
    }

    // the houses of the land that a car or a wing may touch here: the middle, the width and the depth, the
    // height of the roof above the sea, and the angle.
    pub fn houses(&self, x: f32, z: f32) -> impl Iterator<Item = [f32; 6]> + '_ {
        REGIONAL
            .then(|| self.land(spot(x, z).0))
            .flatten()
            .into_iter()
            .flat_map(|land| land.houses.iter().copied())
    }

    // how high the city, its airports and the land reach at a place.
    pub fn roof(&self, x: f32, z: f32) -> f32 {
        let mut level = self
            .skyline(x, z)
            .max(super::airports::roof(x, z))
            .max(self.terrain(x, z));
        for [a, b, w, d, top, angle] in self.houses(x, z) {
            let (u, v) = (x - a, z - b);
            if u.abs() + v.abs() > w + d {
                continue;
            }
            let (c, s) = (math::cos(angle), math::sin(angle));
            if (u * c + v * s).abs() <= w * 0.5 && (v * c - u * s).abs() <= d * 0.5 {
                level = level.max(top);
            }
        }
        level
    }

    fn skyline(&self, x: f32, z: f32) -> f32 {
        let cell = cell_of(Vec2::new(x, z));
        let square = |v: f32, edge: i32| ((v - edge as f32 * CELL) / ROOF) as usize;
        let place = square(x, cell.0).min(ROOFS - 1) * ROOFS + square(z, cell.1).min(ROOFS - 1);
        self.roofs(cell)
            .and_then(|roofs| roofs.heights.get(place))
            .map_or(0., |&height| height.into())
    }

    pub fn around(&self, p: Vec2) -> Option<Around<'_>> {
        let cell = cell_of(p);
        let block = self.block(cell)?;
        let square = |v: f32, edge: i32| ((v - edge as f32 * CELL) / TILE) as usize;
        let (col, row) = (square(p.x, cell.0), square(p.y, cell.1));
        let tile = block
            .tiles
            .get(col.min(TILES - 1) * TILES + row.min(TILES - 1))?;
        Some(Around { block, tile })
    }

    // the cells of the map that are missing around a place, the nearest first.
    fn missing(&self, p: Vec2, reach: f32, here: impl Fn(Cell) -> bool) -> Vec<Cell> {
        if home().whole {
            return Vec::new();
        }
        let [north, east, south, west] = BOUNDS;
        let low = cell_of(Vec2::new(
            (p.x - reach).max(north),
            (p.y - reach).max(east),
        ));
        let high = cell_of(Vec2::new(
            (p.x + reach).min(south),
            (p.y + reach).min(west),
        ));
        let mut cells: Vec<_> = (low.0..=high.0)
            .flat_map(|i| (low.1..=high.1).map(move |j| (i, j)))
            .filter(|&cell| !here(cell))
            .collect();
        let away = |&(i, j): &Cell| {
            let gap = |v: f32, n: i32| (n as f32 * CELL - v).max(v - (n + 1) as f32 * CELL).max(0.);
            (gap(p.x, i).max(gap(p.y, j)) * 100.) as i32
        };
        cells.sort_by_key(|cell| (away(cell), *cell));
        cells
    }

    // the squares of the land that are missing around a place, the nearest first.
    fn beyond(&self, p: Vec2, height: f32, reach: f32) -> Vec<Cell> {
        if home().whole || !REGIONAL || height > HIGHEST {
            return Vec::new();
        }
        let reach = Vec2::splat(reach);
        let square = |p: Vec2| spot(p.x, p.y).0;
        let (a, b, middle) = (square(p - reach), square(p + reach), square(p));
        // the raster counts from the west.
        let mut cells: Vec<_> = (a.0..=b.0)
            .flat_map(|i| (b.1..=a.1).map(move |j| (i, j)))
            .filter(|&cell| self.land(cell).is_none())
            .collect();
        cells.sort_by_key(|&(i, j)| ((i - middle.0).abs().max((j - middle.1).abs()), i, j));
        cells
    }

    // whether the land is here that a step at this place can touch. a road on a bridge needs it too.
    pub fn stands(&self, p: Vec2) -> bool {
        self.beyond(p, 0., NEED).is_empty()
    }

    // whether everything is here that a step at this place can touch.
    pub fn covers(&self, p: Vec2) -> bool {
        self.stands(p)
            && self
                .missing(p, NEED, |cell| self.block(cell).is_some())
                .is_empty()
    }

    // the same for a wing that comes this far before the next look. nothing stands above the
    // tallest roof.
    pub fn clears(&self, p: Vec2, height: f32, reach: f32) -> bool {
        self.beyond(p, height, reach.min(SKY)).is_empty()
            && (height > TALLEST
                || self
                    .missing(p, reach.min(SKY), |cell| self.roofs(cell).is_some())
                    .is_empty())
    }

    // what the page should send for a player on the ground.
    pub fn streets_ahead(&self, p: Vec2) -> Vec<Cell> {
        self.missing(p, AHEAD, |cell| self.block(cell).is_some())
    }

    // the land around a player on the ground, and around a pilot.
    pub fn land_ahead(&self, p: Vec2, height: Option<f32>) -> Vec<Cell> {
        match height {
            Some(height) => self.beyond(p, height - 200., SKY),
            None => self.beyond(p, 0., AHEAD),
        }
    }

    // and for a pilot, who climbs and sinks slowly.
    pub fn roofs_ahead(&self, p: Vec2, height: f32) -> Vec<Cell> {
        if height > TALLEST + 200. {
            return Vec::new();
        }
        self.missing(p, SKY, |cell| self.roofs(cell).is_some())
    }

    #[cfg(test)]
    pub fn all() -> impl Iterator<Item = &'static Block> {
        CITY.iter()
    }
}

// cells as the page reads them: "x_z x_z".
pub(crate) fn names(cells: Vec<Cell>) -> String {
    let mut out = String::new();
    for (i, j) in cells {
        write!(out, "{}{i}_{j}", if out.is_empty() { "" } else { " " }).unwrap();
    }
    out
}

#[cfg(test)]
impl Block {
    // things with one place are also in the blocks beside it.
    fn own(&self, p: Vec2) -> bool {
        cell_of(p) == self.cell
    }
    pub fn own_props(&self) -> impl Iterator<Item = &Prop> {
        self.props.iter().filter(|prop| self.own(prop.at))
    }
    pub fn own_parked(&self) -> impl Iterator<Item = &Still> {
        self.parked.iter().filter(|car| self.own(car.at))
    }
    pub fn walls(&self) -> &[Vec<[f32; 2]>] {
        &self.walls
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Options, TorontoDrive};

    type Game = Sim<TorontoDrive>;

    // yonge street, a kilometre without a bend and far from the start of the game. in a region the ways from its
    // airports, over land that comes in squares.
    fn ways() -> Vec<String> {
        if location::ACCESS.is_empty() {
            return vec!["1,drive,-2346.35,-666.15,-1.862".into()];
        }
        let way = |[x, z, heading]: &[f32; 3]| format!("1,drive,{x},{z},{heading}");
        location::ACCESS.iter().map(way).collect()
    }
    fn away() -> String {
        ways().swap_remove(0)
    }

    fn play(page: bool, journey: &str) -> Game {
        PAGE.set(page);
        Game::new(Options {
            journey: journey.into(),
            ..Options::default()
        })
        .unwrap()
    }
    fn step(game: &mut Game) {
        let tick = game.world().tick();
        while game.world().tick() == tick {
            game.run(2.);
        }
    }
    fn read(game: &Game, name: &str) -> String {
        let value = game.world().published(name);
        value
            .and_then(|v| v.as_str().map(String::from))
            .unwrap_or_default()
    }

    fn base64(bytes: &[u8]) -> String {
        let sign = |n: u32| match n as u8 {
            n @ 0..26 => (b'A' + n) as char,
            n @ 26..52 => (b'a' + n - 26) as char,
            n @ 52..62 => (b'0' + n - 52) as char,
            62 => '+',
            _ => '/',
        };
        let mut out = String::new();
        for part in bytes.chunks(3) {
            let n = (0..3).fold(0, |n, i| n << 8 | u32::from(*part.get(i).unwrap_or(&0)));
            for i in 0..4 {
                out.push(if i <= part.len() {
                    sign(n >> (18 - 6 * i) & 63)
                } else {
                    '='
                });
            }
        }
        out
    }
    fn piece(kind: &str, cell: Cell) -> String {
        let bytes = match kind {
            "ground" => GROUND,
            "roofs" => ROOFTOPS,
            _ => location::LAND,
        };
        let found = shelf(bytes).find(|(at, _)| *at == cell);
        let text = base64(found.map_or(&[], |(_, bytes)| bytes));
        format!("{kind} {} {} {text}", cell.0, cell.1)
    }
    // answer like deck/map-supply.js. true when there was a question.
    fn answer(game: &mut Game) -> bool {
        let mut asked = false;
        for kind in ["ground", "roofs", "land"] {
            for cell in read(game, kind).split_whitespace() {
                let (x, z) = cell.split_once('_').unwrap();
                game.post(piece(kind, (x.parse().unwrap(), z.parse().unwrap())));
                asked = true;
            }
        }
        asked
    }
    // the state of every tick, from the moment that a journey has begun.
    fn record(page: bool, journey: &str, name: &str, keys: &[&str], ticks: usize) -> Vec<String> {
        let mut game = play(page, journey);
        let before = read(&game, name);
        for _ in 0..60 {
            if read(&game, name) != before {
                break;
            }
            answer(&mut game);
            step(&mut game);
        }
        assert_ne!(read(&game, name), before, "the journey never began");
        for key in keys {
            game.key_down(key);
        }
        (0..ticks)
            .map(|_| {
                answer(&mut game);
                step(&mut game);
                read(&game, name)
            })
            .collect()
    }

    #[test]
    fn a_drive_on_the_pieces_of_the_page_is_the_drive_through_the_whole_city() {
        let whole = record(false, &away(), "pose", &["KeyW"], 1100);
        assert_eq!(record(true, &away(), "pose", &["KeyW"], 1100), whole);
        let at = |pose: &String| {
            let mut fields = pose.split(',').map(|s| s.parse::<f32>().unwrap());
            Vec2::new(fields.next().unwrap(), fields.next().unwrap())
        };
        // yonge street goes through more than one cell.
        let far = at(&whole[0]).distance(at(whole.last().unwrap()));
        assert!(far > if REGIONAL { 100. } else { CELL }, "only {far} m");
    }

    #[test]
    fn the_world_stands_still_at_the_edge_of_what_it_knows_and_then_goes_on() {
        let speed = |pose: &str| pose.split(',').nth(7).unwrap().parse::<f32>().unwrap();
        // nobody steers, and the way from an airport may bend before the edge. then the next one shows it.
        let edge = |journey: String| {
            let mut game = play(true, &journey);
            for _ in 0..4 {
                answer(&mut game);
                step(&mut game);
            }
            game.key_down("KeyW");
            let mut last = String::new();
            for _ in 0..2400 {
                step(&mut game);
                if read(&game, "pose") == last {
                    break;
                }
                last = read(&game, "pose");
            }
            (speed(&last) > 20.).then_some((game, last))
        };
        let (mut game, last) = ways()
            .into_iter()
            .find_map(edge)
            .expect("no car came to the edge at speed");
        for _ in 0..60 {
            step(&mut game);
            assert_eq!(read(&game, "pose"), last);
        }
        assert!(answer(&mut game));
        step(&mut game);
        step(&mut game);
        assert_ne!(read(&game, "pose"), last);
        assert!(speed(&read(&game, "pose")) > 20.);
    }

    #[test]
    fn a_save_keeps_the_pieces_around_the_player() {
        let mut game = play(true, &away());
        for _ in 0..4 {
            answer(&mut game);
            step(&mut game);
        }
        assert_eq!(read(&game, "ground"), "");
        let mut other = play(true, "");
        other.restore(&game.save().unwrap()).unwrap();
        for game in [&mut game, &mut other] {
            game.key_down("KeyW");
            for _ in 0..120 {
                step(game);
            }
        }
        assert_eq!(read(&other, "pose"), read(&game, "pose"));
    }

    #[test]
    fn a_broken_or_strange_piece_changes_nothing() {
        PAGE.set(true);
        let mut ground = Ground::default();
        let good = piece("ground", (-5, -2));
        for text in [
            "",
            "ground",
            "ground 0",
            "ground 0 x AAAA",
            "ground 9999 0 ",
            "lakes 0 0 ",
            "ground -5 -2 A?AA",
            &good[..good.len() / 2],
            "roofs -5 -2 ////////",
        ] {
            assert!(Piece::read(text).is_none(), "{text}");
            ground.receive(&[text.into()]);
        }
        assert!(ground.given.is_empty());
        ground.receive(&[good.clone(), good]);
        assert_eq!(ground.given.len(), 1);
    }

    // the land of a region comes in squares, and nobody may notice that.
    #[test]
    fn a_region_in_squares_is_the_whole_region() {
        if !REGIONAL {
            return;
        }
        let [north, east, south, west] = crate::airports::BOUNDS;
        let near = |p: Vec2| {
            let ([n, e, s, w], d) = (BOUNDS, 24.);
            p.x > n - d && p.x < s + d && p.y > e - d && p.y < w + d
        };
        PAGE.set(true);
        let mut ground = Ground::default();
        let mut places = Vec::new();
        // a spiral around the start of the game, and then places all over the region.
        for i in 0..8000 {
            let part = |n: f32| (i as f32 * n) % 1.;
            let p = if i < 6000 {
                let (turn, far) = (i as f32 * 0.7, 0.5 * (south - north) * (i as f32 / 6000.));
                location::START + Vec2::new(math::cos(turn), math::sin(turn)) * far
            } else {
                Vec2::new(north, east)
                    + Vec2::new(part(0.754_877_7), part(0.569_840_3))
                        * Vec2::new(south - north, west - east)
            };
            if (north..south).contains(&p.x) && (east..west).contains(&p.y) {
                places.push(p);
            }
        }
        let look = |ground: &Ground, p: Vec2| {
            let mut near: Vec<_> = ground.houses(p.x, p.y).collect();
            near.retain(|[x, z, ..]| p.distance(Vec2::new(*x, *z)) < 60.);
            (ground.terrain(p.x, p.y), ground.roof(p.x, p.y), near)
        };
        let mut paged = Vec::new();
        for &p in &places {
            let wanted = ground.beyond(p, 0., NEED);
            assert!(!near(p) || wanted.is_empty(), "the start lacks {wanted:?}");
            let roofs = ground.missing(p, 1., |cell| ground.roofs(cell).is_some());
            let messages: Vec<_> = (wanted.iter().map(|&cell| piece("land", cell)))
                .chain(roofs.iter().map(|&cell| piece("roofs", cell)))
                .collect();
            ground.receive(&messages);
            assert!(ground.stands(p), "{p}");
            paged.push(look(&ground, p));
        }
        assert!(ground.given.len() <= KEEP);
        PAGE.set(false);
        let whole = Ground::default();
        let mut high = 0;
        for (&p, paged) in places.iter().zip(paged) {
            high += usize::from(paged.1 > 1.);
            assert_eq!(look(&whole, p), paged, "{p}");
        }
        assert!(high > 100, "only {high} places are high");
    }

    // a jet over the houses beyond the district, from the page and from the whole region.
    #[test]
    fn a_plane_meets_the_same_land_from_the_page() {
        if !REGIONAL {
            return;
        }
        let [x, z] = [location::START.x + 5000., location::START.y + 2000.];
        let cruise = format!("1,cruise,{x},{z},0.7,300");
        let keys = ["KeyW", "ShiftLeft"];
        let whole = record(false, &cruise, "flight", &keys, 2400);
        assert_eq!(record(true, &cruise, "flight", &keys, 2400), whole);
    }

    #[test]
    fn a_plane_meets_the_same_roofs_from_the_page() {
        if REGIONAL {
            return;
        }
        let keys = ["KeyW", "ShiftLeft"];
        let whole = record(false, "1,bishop", "flight", &keys, 2400);
        assert_eq!(record(true, "1,bishop", "flight", &keys, 2400), whole);
    }
}
