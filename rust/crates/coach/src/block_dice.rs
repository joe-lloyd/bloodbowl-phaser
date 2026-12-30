use domain::state::words::BlockFace;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Chooser {
    Attacker,
    Defender,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Face {
    pub rank: f64,
    pub knockdown: f64,
    pub strip: f64,
    pub is_attacker_down: bool,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct BlockFaces {
    pub pow: Face,
    pub pow_dodge: Face,
    pub push: Face,
    pub both_down: Face,
    pub skull: Face,
    pub does_reroll_skull: bool,
}

pub const DIE_FACES: [BlockFace; 6] = [
    BlockFace::Skull,
    BlockFace::BothDown,
    BlockFace::Push,
    BlockFace::Push,
    BlockFace::Pow,
    BlockFace::PowDodge,
];
const SIDES: f64 = 6.0;
const NO_FACE: Face = Face {
    rank: 0.0,
    knockdown: 0.0,
    strip: 0.0,
    is_attacker_down: false,
};

impl BlockFaces {
    #[must_use]
    pub const fn of(&self, face: BlockFace) -> &Face {
        match face {
            BlockFace::BothDown => &self.both_down,
            BlockFace::Skull => &self.skull,
            BlockFace::Push => &self.push,
            BlockFace::Pow => &self.pow,
            BlockFace::PowDodge => &self.pow_dodge,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct PickedOdds {
    pub knockdown: f64,
    pub strip: f64,
    pub attacker_down: f64,
    pub both: f64,
}

impl PickedOdds {
    fn add(&mut self, chosen: &Face, weight: f64) {
        self.knockdown += weight * chosen.knockdown;
        self.strip += weight * chosen.strip;
        if chosen.is_attacker_down {
            self.attacker_down += weight;
            self.both += weight * chosen.knockdown;
        }
    }
}

fn is_better(rank: f64, kept: f64, chooser: Chooser) -> bool {
    match chooser {
        Chooser::Attacker => rank > kept,
        Chooser::Defender => rank < kept,
    }
}

#[must_use]
pub fn kept_type(
    types: &[BlockFace],
    rank: impl Fn(BlockFace) -> f64,
    chooser: Chooser,
) -> Option<BlockFace> {
    let (first, rest) = types.split_first()?;
    let better = |kept: BlockFace, next: &BlockFace| {
        if is_better(rank(*next), rank(kept), chooser) {
            *next
        } else {
            kept
        }
    };
    Some(rest.iter().fold(*first, better))
}

fn weight_of(count: usize) -> f64 {
    let outcomes: u32 = (0..count).map(|_| 6).product();
    1.0 / f64::from(outcomes)
}

fn next_roll(types: &mut [usize]) -> bool {
    for side in types.iter_mut().rev() {
        *side = (*side + 1) % DIE_FACES.len();
        if *side != 0 {
            return true;
        }
    }
    false
}

pub fn each_outcome(dice: usize, faces: &BlockFaces, mut visit: impl FnMut(&[BlockFace], f64)) {
    let count = dice.clamp(1, 3);
    let weight = weight_of(count);
    let mut sides = [0_usize; 3];
    let mut types = [BlockFace::Skull; 3];
    let (Some(sides), Some(types)) = (sides.get_mut(..count), types.get_mut(..count)) else {
        return;
    };
    loop {
        for (kind, side) in types.iter_mut().zip(sides.iter()) {
            *kind = DIE_FACES.get(*side).copied().unwrap_or(BlockFace::Skull);
        }
        let skull = types
            .iter()
            .position(|kind| *kind == BlockFace::Skull)
            .filter(|_| faces.does_reroll_skull);
        if skull.is_none() {
            visit(types, weight);
        }
        for face in DIE_FACES.into_iter().filter(|_| skull.is_some()) {
            if let Some(kind) = skull.and_then(|skull| types.get_mut(skull)) {
                *kind = face;
            }
            visit(types, weight / SIDES);
        }
        if !next_roll(sides) {
            return;
        }
    }
}

struct Tally {
    sides: [Face; 6],
    chooser: Chooser,
    weight: f64,
    odds: PickedOdds,
}

impl Tally {
    fn roll(&mut self, dice: usize, kept: Option<Face>) {
        for face in self.sides {
            let kept = match kept {
                Some(kept) if !is_better(face.rank, kept.rank, self.chooser) => kept,
                Some(_) | None => face,
            };
            if dice > 1 {
                self.roll(dice - 1, Some(kept));
            } else {
                self.odds.add(&kept, self.weight);
            }
        }
    }
}

#[must_use]
pub fn picked_face_odds(faces: &BlockFaces, dice: usize, chooser: Chooser) -> PickedOdds {
    let count = dice.clamp(1, 3);
    if !faces.does_reroll_skull {
        let sides = DIE_FACES.map(|face| *faces.of(face));
        let mut tally = Tally {
            sides,
            chooser,
            weight: weight_of(count),
            odds: PickedOdds::default(),
        };
        tally.roll(count, None);
        return tally.odds;
    }
    let mut odds = PickedOdds::default();
    each_outcome(count, faces, |types, weight| {
        let kept = kept_type(types, |face| faces.of(face).rank, chooser);
        odds.add(kept.map_or(&NO_FACE, |face| faces.of(face)), weight);
    });
    odds
}
