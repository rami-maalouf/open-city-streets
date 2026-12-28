// the walls, poles, parked cars and streets that the player can touch, in blocks of 512 m.
// scene/pack/ground.mjs writes them.
//
// a block holds everything that reaches into its cell, so a question about one place needs one
// block. the program carries those around the start, and the page sends the others while the
// player moves. so a larger city costs the simulation nothing. a plane asks for the roofs of
// the cells below it in the same way.
use super::district::{BOUNDS, TALLEST};
use super::location::{DRIVING_BOUNDS, REGIONAL};
use super::physics::in_district;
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
const KEEP: usize = 64;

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
    relief: Option<[i16; 25]>,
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
            relief: None,
        };
        block.sort()?;
        Some(block)
    }

    // the regional page appends five rows of five decimetre heights to the
    // same block format as the district. adjacent cells share their edges.
    fn region(cell: Cell, bytes: &[u8]) -> Option<Self> {
        if bytes.len() < 56 {
            return None;
        }
        let (block, grid) = bytes.split_at(bytes.len() - 50);
        let mut block = Self::new(cell, block)?;
        let mut relief = [0; 25];
        for (sample, pair) in relief.iter_mut().zip(grid.chunks_exact(2)) {
            *sample = i16::from_le_bytes([pair[0], pair[1]]);
        }
        block.relief = Some(relief);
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

// one piece of the map: what stands on the ground of a cell, or how high it reaches.
enum Piece {
    Block(Block),
    Region(Block),
    Roofs(Roofs),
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
            "region" if !REGIONAL => Block::region(cell, &bytes).map(Self::Region),
            "roofs" => Roofs::new(cell, &bytes).map(Self::Roofs),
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
#[cfg(not(target_arch = "wasm32"))]
static GROUND: &[u8] = include_bytes!("ground.bin");
#[cfg(not(target_arch = "wasm32"))]
static ROOFTOPS: &[u8] = include_bytes!("skyline.bin");
#[cfg(not(target_arch = "wasm32"))]
static CITY: LazyLock<Vec<Block>> = LazyLock::new(|| open(GROUND, Block::new));
#[cfg(not(target_arch = "wasm32"))]
static SKYLINE: LazyLock<Vec<Roofs>> = LazyLock::new(|| open(ROOFTOPS, Roofs::new));

#[cfg(test)]
thread_local! {
    // a test can play as a page does.
    pub(crate) static PAGE: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

struct Home {
    blocks: &'static [Block],
    roofs: &'static [Roofs],
    whole: bool,
}

fn home() -> Home {
    #[cfg(any(target_arch = "wasm32", test))]
    if cfg!(target_arch = "wasm32") || paged() {
        return Home {
            blocks: &START,
            roofs: &[],
            whole: false,
        };
    }
    #[cfg(not(target_arch = "wasm32"))]
    return Home {
        blocks: &CITY,
        roofs: &SKYLINE,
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
                Some(Piece::Region(block)) if self.region(block.cell).is_none() => {
                    Piece::Region(block)
                }
                Some(Piece::Roofs(roofs)) if self.roofs(roofs.cell).is_none() => {
                    Piece::Roofs(roofs)
                }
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

    fn region(&self, cell: Cell) -> Option<&Block> {
        self.read.iter().find_map(|piece| match piece {
            Piece::Region(block) if block.cell == cell => Some(block),
            _ => None,
        })
    }

    // triangles in the same direction as the terrain mesh, from east to west.
    pub fn height(&self, p: Vec2) -> f32 {
        if REGIONAL {
            return super::location::terrain(p.x, p.y);
        }
        if in_district(p) {
            return 0.;
        }
        let cell = cell_of(p);
        let Some(h) = self.region(cell).and_then(|block| block.relief.as_ref()) else {
            return 0.;
        };
        let a = (p.x - cell.0 as f32 * CELL) / (CELL / 4.);
        let b = (p.y - cell.1 as f32 * CELL) / (CELL / 4.);
        let (i, j) = ((a as usize).min(3), (b as usize).min(3));
        let (x, z) = (a - i as f32, b - j as f32);
        let at = |offset: usize| f32::from(h[i * 5 + j + offset]) * 0.1;
        if x >= z {
            at(0) * (1. - x) + at(5) * (x - z) + at(6) * z
        } else {
            at(0) * (1. - z) + at(1) * (z - x) + at(6) * x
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

    // how high the city reaches at a place.
    pub fn roof(&self, x: f32, z: f32) -> f32 {
        let cell = cell_of(Vec2::new(x, z));
        let square = |v: f32, edge: i32| ((v - edge as f32 * CELL) / ROOF) as usize;
        let place = square(x, cell.0).min(ROOFS - 1) * ROOFS + square(z, cell.1).min(ROOFS - 1);
        self.roofs(cell)
            .and_then(|roofs| roofs.heights.get(place))
            .map_or(0., |&height| height.into())
    }

    pub fn around(&self, p: Vec2) -> Option<Around<'_>> {
        let cell = cell_of(p);
        let block = if !REGIONAL && !in_district(p) {
            self.region(cell)?
        } else {
            self.block(cell)?
        };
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
        Self::absent(p, reach, BOUNDS, here)
    }

    fn absent(p: Vec2, reach: f32, bounds: [f32; 4], here: impl Fn(Cell) -> bool) -> Vec<Cell> {
        let [north, east, south, west] = bounds;
        let low = cell_of(Vec2::new((p.x - reach).max(north), (p.y - reach).max(east)));
        let high = cell_of(Vec2::new((p.x + reach).min(south), (p.y + reach).min(west)));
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

    // some cells straddle the edge of the detailed survey. keep both layers
    // there so coming back into town restores the same walls and parked cars.
    fn region_missing(&self, p: Vec2, reach: f32) -> Vec<Cell> {
        if REGIONAL {
            return Vec::new();
        }
        let [n, e, s, w] = BOUNDS;
        if p.x >= n + reach && p.x <= s - reach && p.y >= e + reach && p.y <= w - reach {
            return Vec::new();
        }
        Self::absent(p, reach, DRIVING_BOUNDS, |(i, j)| {
            let (x, z) = (i as f32 * CELL, j as f32 * CELL);
            (x >= n && x + CELL <= s && z >= e && z + CELL <= w) || self.region((i, j)).is_some()
        })
    }

    pub fn region_ahead(&self, p: Vec2) -> Vec<Cell> {
        self.region_missing(p, if in_district(p) { 160. } else { AHEAD })
    }

    // whether everything is here that a step at this place can touch.
    pub fn covers(&self, p: Vec2) -> bool {
        self.missing(p, NEED, |cell| self.block(cell).is_some())
            .is_empty()
            && self.region_missing(p, NEED).is_empty()
    }

    // the same for a wing that comes this far before the next look. nothing stands above the
    // tallest roof.
    pub fn clears(&self, p: Vec2, height: f32, reach: f32) -> bool {
        height > TALLEST
            || self
                .missing(p, reach.min(SKY), |cell| self.roofs(cell).is_some())
                .is_empty()
    }

    // what the page should send for a player on the ground.
    pub fn streets_ahead(&self, p: Vec2) -> Vec<Cell> {
        self.missing(p, AHEAD, |cell| self.block(cell).is_some())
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

    // yonge street, a kilometre without a bend and far from the start of the game.
    const YONGE: &str = "1,drive,-2346.35,-666.15,-1.862";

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
        let bytes = if kind == "ground" { GROUND } else { ROOFTOPS };
        let found = shelf(bytes).find(|(at, _)| *at == cell);
        let text = base64(found.map_or(&[], |(_, bytes)| bytes));
        format!("{kind} {} {} {text}", cell.0, cell.1)
    }
    // answer like deck/map-supply.js. true when there was a question.
    fn answer(game: &mut Game) -> bool {
        let mut asked = false;
        for kind in ["ground", "roofs"] {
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
        let whole = record(false, YONGE, "pose", &["KeyW"], 1100);
        assert_eq!(record(true, YONGE, "pose", &["KeyW"], 1100), whole);
        // it went through more than one cell.
        let north = |pose: &String| pose.split(',').next().unwrap().parse::<f32>().unwrap();
        assert!(north(&whole[0]) - north(whole.last().unwrap()) > CELL);
    }

    #[test]
    fn the_world_stands_still_at_the_edge_of_what_it_knows_and_then_goes_on() {
        let mut game = play(true, YONGE);
        for _ in 0..4 {
            answer(&mut game);
            step(&mut game);
        }
        game.key_down("KeyW");
        let mut last = String::new();
        for _ in 0..1200 {
            step(&mut game);
            if read(&game, "pose") == last {
                break;
            }
            last = read(&game, "pose");
        }
        let speed = |pose: &str| pose.split(',').nth(7).unwrap().parse::<f32>().unwrap();
        assert!(speed(&last) > 20., "it stopped at {last}");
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
    fn an_out_of_town_drive_waits_for_the_street_and_uses_the_same_hills_after_a_save() {
        if REGIONAL {
            return;
        }
        let mut game = play(true, "1,drive,19072,92416,3.141593");
        let start = read(&game, "pose");
        step(&mut game);
        assert_eq!(read(&game, "pose"), start);
        assert!(read(&game, "region").starts_with("37_180"));
        // a 9.3 m street through the middle of the cell, from z=92288 to z=92544.
        let mut block = vec![
            0, 0, 0, 0, 0, 2, 128, 200, 1, 128, 200, 1, 0, 128, 144, 3, 212, 72,
        ];
        for i in 0..25_i16 {
            block.extend_from_slice(&(2500 + 10 * i).to_le_bytes());
        }
        game.post(format!("region 37 180 {}", base64(&block)));
        step(&mut game);
        let point = Vec2::new(19072., 92416.);
        let driver = game.world().resource::<crate::Driver>();
        assert_eq!(driver.position, point);
        assert_eq!(driver.ground.height(point), 257.);
        assert_eq!(driver.ground.height(point + Vec2::new(32., 96.)), 259.);
        assert_eq!(driver.ground.height(point + Vec2::new(96., 32.)), 261.);
        assert!(!driver.can_arrive(point + Vec2::X * 10., 0., 0));
        drop(driver);
        let mut restored = play(true, "");
        restored.restore(&game.save().unwrap()).unwrap();
        for game in [&mut game, &mut restored] {
            game.key_down("KeyW");
            for _ in 0..60 {
                step(game);
            }
            assert!(game.world().resource::<crate::Driver>().position.y > point.y);
        }
        assert_eq!(read(&restored, "pose"), read(&game, "pose"));
    }

    #[test]
    fn a_save_keeps_the_pieces_around_the_player() {
        let mut game = play(true, YONGE);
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
            "region 37 180 AAAA",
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

    #[test]
    fn a_plane_meets_the_same_roofs_from_the_page() {
        let keys = ["KeyW", "ShiftLeft"];
        let whole = record(false, "1,bishop", "flight", &keys, 2400);
        assert_eq!(record(true, "1,bishop", "flight", &keys, 2400), whole);
    }
}
