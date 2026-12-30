// bridges and their approaches share the exact same samples as the terrain renderer.
use super::super::ground::Ground;
use super::*;

const DATA: &[u8] = include_bytes!("motorways.bin");
const HEADER: usize = 32;
const STRIDE: usize = 40;

fn index(offset: usize) -> i32 {
    i32::from_le_bytes(DATA[offset..offset + 4].try_into().unwrap())
}

fn nearby(p: Vec2) -> &'static [u8] {
    let tile = index(8) as f32;
    let i = math::floor(p.x / tile) as i32 - index(12);
    let j = math::floor(p.y / tile) as i32 - index(16);
    if i < 0 || j < 0 || i >= index(20) || j >= index(24) {
        return &[];
    }
    let offsets = HEADER + STRIDE * index(4) as usize;
    let data = offsets + 4 * index(28) as usize;
    let cell = offsets + 4 * (i * index(24) + j) as usize;
    &DATA[data + 4 * index(cell) as usize..data + 4 * index(cell + 4) as usize]
}

struct Deck {
    tangent: Vec2,
    width: f32,
    rise: f32,
    grade: f32,
    side: f32,
}

// the driver's highway byte records the last relative clearance in decimetres.
// don't jump to the closest centreline at a stacked crossing. allow a stationary
// atlas arrival to target a raised lane when already pointing along its axis.
fn find_deck(ground: &Ground, p: Vec2, facing: Vec2, level: u8, arrival: bool) -> Option<Deck> {
    let mut best = f32::MAX;
    let mut result = None;
    for bytes in nearby(p).chunks_exact(4) {
        let i = HEADER + u32::from_le_bytes(bytes.try_into().unwrap()) as usize * STRIDE;
        let get = |n: usize| f32::from_bits(index(i + 4 * n) as u32);
        let a = Vec2::new(get(0), get(1));
        let b = Vec2::new(get(2), get(3));
        let delta = b - a;
        let length = delta.length();
        let tangent = delta / length;
        let along = (p - a).dot(tangent);
        let t = (along / length).clamp(0., 1.);
        let side = (p - a).dot(right(tangent));
        let width = get(6);
        let alignment = tangent.dot(facing).abs();
        let reach = width * 0.5 + if level > 5 { 2.5 } else { -0.42 };
        let distance = (p - (a + delta * t)).length_squared();
        if distance > reach * reach || level <= 5 && alignment < 0.68 {
            continue;
        }
        let rise = get(4) + (get(5) - get(4)) * t;
        let error = (rise - level as f32 * 0.1).abs();
        if !(arrival && alignment > 0.94) && error > 0.45 {
            continue;
        }
        let score =
            distance + 8. * (1. - alignment) + if arrival { 0. } else { error * error * 3. };
        if score < best {
            best = score;
            let left = p - tangent * 2.;
            let right = p + tangent * 2.;
            let height = |p: Vec2| ground.terrain(p.x, p.y);
            let slope = (height(right) - height(left)) * 0.25;
            result = Some(Deck {
                tangent,
                width,
                rise,
                side,
                grade: slope + (get(5) - get(4)) / length,
            });
        }
    }
    result
}

// regional teleports are resolved by the atlas, separate from district grids.
pub(super) fn can_arrive(_: Vec2, _: f32, _: u8) -> bool {
    false
}

impl Driver {
    pub(crate) fn highway_pose(&self) -> String {
        if self.highway == 0 {
            return String::new();
        }
        let p = self.position;
        let Some(deck) = find_deck(&self.ground, p, self.forward(), self.highway, false) else {
            return String::new();
        };
        let pitch = math::atan2(deck.grade * self.forward().dot(deck.tangent), 1.);
        format!(
            "1,{:.3},{:.5}",
            self.ground.terrain(p.x, p.y) + deck.rise + 0.12,
            pitch
        )
    }

    pub(super) fn on_highway(&mut self, _: Vec2, dt: f32) -> bool {
        if self.walking || !self.visit.room.is_empty() {
            return false;
        }
        let arrival = self.highway == 0 && self.velocity.length_squared() < 0.09;
        let Some(deck) = find_deck(
            &self.ground,
            self.position,
            self.forward(),
            self.highway,
            arrival,
        ) else {
            self.highway = 0;
            return false;
        };
        self.highway = (deck.rise * 10. + 0.5) as u8;
        if self.highway == 0 {
            return false;
        }
        if deck.rise > 1.2 {
            let normal = right(deck.tangent) * deck.side.signum();
            let extent = CAR_RADIUS + AXLE * normal.dot(self.forward()).abs();
            let penetration = deck.side.abs() + extent - deck.width * 0.5 + 0.19;
            if penetration > 0. {
                self.position -= normal * penetration;
                let closing = self.velocity.dot(normal).max(0.);
                self.velocity -= normal * (1.06 * closing);
                self.impact = self.impact.max(((closing - 1.) / 12.).clamp(0., 1.));
                let target = deck.tangent * self.forward().dot(deck.tangent).signum();
                let delta = math::atan2(target.x, -target.y) - self.heading;
                self.heading += math::atan2(math::sin(delta), math::cos(delta)) * dt * 8.;
            }
        }
        if self.velocity.length_squared() > 1. {
            self.velocity -= deck.tangent * (9.81 * deck.grade * dt);
        }
        true
    }
}
