use domain::{
    rules::{
        jump::push_back_squares,
        pitch_squares::{PushLanding, is_open_push_square, push_landing_at},
    },
    skill::Skill,
    skills::{rules::keywords::matches_keyword, skill_in_effect::has_skill_in_effect},
    square::Square,
    state::{player::Player, words::ConditionKind},
};

use crate::{
    block_dice::{BlockFaces, Face},
    board::{Board, carrier_of, neighbours},
};

const WALL_FALL: f64 = 1.0 / 2.0;

#[derive(Clone, Copy)]
pub struct Matchup<'a> {
    pub attacker: &'a Player,
    pub defender: &'a Player,
    pub is_blitz: bool,
    pub attacker_at: Option<Square>,
    pub defender_at: Option<Square>,
}

impl<'a> Matchup<'a> {
    #[must_use]
    pub const fn of(attacker: &'a Player, defender: &'a Player) -> Self {
        Self {
            attacker,
            defender,
            is_blitz: false,
            attacker_at: None,
            defender_at: None,
        }
    }

    fn by(&self) -> Option<Square> {
        self.attacker_at.or(self.attacker.at)
    }

    fn from(&self) -> Option<Square> {
        self.defender_at.or(self.defender.at)
    }

    fn has_juggernaut(&self) -> bool {
        self.is_blitz && self.attacker.has(Skill::Juggernaut)
    }
}

#[derive(Clone, Copy)]
struct Blocks {
    attacker: bool,
    defender: bool,
}

fn blocks_of(attacker: &Player, defender: &Player) -> Blocks {
    Blocks {
        attacker: attacker.has(Skill::Block),
        defender: has_skill_in_effect(defender, Skill::Block),
    }
}

const fn both_down_rank(blocks: Blocks) -> f64 {
    match (blocks.attacker, blocks.defender) {
        (true, false) => 4.0,
        (true, true) => 2.5,
        (false, true) => 0.5,
        (false, false) => 1.0,
    }
}

fn wrestle_value(board: &Board, attacker: &Player, defender: &Player) -> f64 {
    let carrier = carrier_of(board).map(|carrier| carrier.id);
    if carrier == Some(attacker.id) {
        return 0.0;
    }
    if carrier == Some(defender.id) {
        4.5
    } else {
        2.0
    }
}

fn is_hungry(board: &Board, attacker: &Player) -> bool {
    let active = board
        .game
        .active
        .as_ref()
        .filter(|active| active.player == attacker.id);
    active.is_some_and(|active| active.bloodlust_unsated == Some(true))
}

#[must_use]
pub fn takes_wrestle(board: &Board, attacker: &Player, defender: &Player) -> bool {
    let blocks = blocks_of(attacker, defender);
    attacker.has(Skill::Wrestle)
        && (!blocks.attacker || blocks.defender)
        && !(blocks.attacker && is_hungry(board, attacker))
        && wrestle_value(board, attacker, defender) > both_down_rank(blocks)
}

#[must_use]
pub fn defender_wrestles(attacker: &Player, defender: &Player) -> bool {
    defender.has(Skill::Wrestle)
        && !defender.has_condition(ConditionKind::Distracted)
        && attacker.has(Skill::Block)
        && !has_skill_in_effect(defender, Skill::Block)
}

#[must_use]
pub fn strips_on_push(matchup: &Matchup) -> bool {
    let Matchup {
        attacker, defender, ..
    } = matchup;
    attacker.has(Skill::StripBall)
        && !has_skill_in_effect(defender, Skill::SureHands)
        && !has_skill_in_effect(defender, Skill::MonstrousMouth)
        && !immovable(matchup)
}

#[must_use]
pub fn hates(matchup: &Matchup) -> bool {
    let Matchup {
        attacker, defender, ..
    } = matchup;
    attacker.has(Skill::Hatred)
        && matches_keyword(defender, attacker.skills.parameter(Skill::Hatred))
}

const fn face(rank: f64, knockdown: f64) -> Face {
    Face {
        rank,
        knockdown,
        strip: 0.0,
        is_attacker_down: false,
    }
}

#[must_use]
pub fn block_faces(board: &Board, matchup: &Matchup) -> BlockFaces {
    let Matchup {
        attacker, defender, ..
    } = matchup;
    let does_dodge = has_skill_in_effect(defender, Skill::Dodge) && !attacker.has(Skill::Tackle);
    let mut pushed = push_face(pinned_landing(board, matchup));
    if strips_on_push(matchup) && carrier_of(board).is_some_and(|carrier| carrier.id == defender.id)
    {
        pushed.strip = 1.0 - pushed.knockdown;
    }
    BlockFaces {
        pow: face(5.0, 1.0),
        pow_dodge: if does_dodge { pushed } else { face(4.5, 1.0) },
        push: pushed,
        both_down: both_down_face(board, matchup, pushed),
        skull: Face {
            is_attacker_down: true,
            ..face(0.0, 0.0)
        },
        does_reroll_skull: hates(matchup),
    }
}

fn friendly_rank(face: Face) -> f64 {
    if face.is_attacker_down {
        return 0.0;
    }
    if face.knockdown > 0.0 { 1.0 } else { 2.0 }
}

fn spare_face(face: Face) -> Face {
    Face {
        rank: friendly_rank(face),
        knockdown: face.knockdown,
        strip: 0.0,
        is_attacker_down: face.is_attacker_down || face.knockdown > 0.0,
    }
}

#[must_use]
pub fn chooser_faces(board: &Board, matchup: &Matchup) -> BlockFaces {
    let faces = block_faces(board, matchup);
    if matchup.attacker.team != matchup.defender.team {
        return faces;
    }
    BlockFaces {
        pow: spare_face(faces.pow),
        pow_dodge: spare_face(faces.pow_dodge),
        push: spare_face(faces.push),
        both_down: spare_face(faces.both_down),
        skull: spare_face(faces.skull),
        does_reroll_skull: false,
    }
}

fn both_down_face(board: &Board, matchup: &Matchup, pushed: Face) -> Face {
    let Matchup {
        attacker, defender, ..
    } = matchup;
    let does_wrestle = takes_wrestle(board, attacker, defender)
        || (!matchup.has_juggernaut() && defender_wrestles(attacker, defender));
    if does_wrestle {
        let value = wrestle_value(board, attacker, defender);
        let falls_hungry = is_hungry(board, attacker);
        return Face {
            is_attacker_down: value <= 0.0 || falls_hungry,
            ..face(if falls_hungry { value - 0.1 } else { value }, 1.0)
        };
    }
    if matchup.has_juggernaut() {
        return pushed;
    }
    let blocks = blocks_of(attacker, defender);
    Face {
        is_attacker_down: !blocks.attacker,
        ..face(
            both_down_rank(blocks),
            if blocks.defender { 0.0 } else { 1.0 },
        )
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Pinned {
    Wall,
    Out,
}

const fn push_face(pinned: Option<Pinned>) -> Face {
    match pinned {
        None => face(3.0, 0.0),
        Some(Pinned::Wall) => face(3.5, WALL_FALL),
        Some(Pinned::Out) => face(4.4, 1.0),
    }
}

fn is_taken(board: &Board, matchup: &Matchup, square: Square) -> bool {
    matchup.by() == Some(square)
        || board
            .occupant(square)
            .is_some_and(|there| there.id != matchup.attacker.id)
}

fn is_any_square_open(board: &Board, matchup: &Matchup, from: Square) -> bool {
    let Matchup {
        attacker,
        defender,
        is_blitz,
        ..
    } = matchup;
    let does_grab = attacker.has(Skill::Grab);
    let does_sidestep = defender.has(Skill::Sidestep)
        && !defender.has_condition(ConditionKind::Distracted)
        && !does_grab;
    let format = &board.game.format;
    (does_sidestep || (does_grab && !is_blitz))
        && neighbours(format, from).any(|square| {
            is_open_push_square(format, from, square) && !is_taken(board, matchup, square)
        })
}

#[must_use]
pub fn immovable(matchup: &Matchup) -> bool {
    let defender = matchup.defender;
    if defender.has_condition(ConditionKind::Rooted) {
        return true;
    }
    defender.has(Skill::StandFirm)
        && !matchup.has_juggernaut()
        && !defender.has_condition(ConditionKind::Distracted)
}

const fn pinned_by(landing: PushLanding) -> Option<Pinned> {
    match landing {
        PushLanding::Pitch => None,
        PushLanding::Wall => Some(Pinned::Wall),
        PushLanding::Crowd | PushLanding::Pit => Some(Pinned::Out),
    }
}

fn pinned_landing(board: &Board, matchup: &Matchup) -> Option<Pinned> {
    let (by, from) = matchup.by().zip(matchup.from())?;
    if immovable(matchup) || is_any_square_open(board, matchup, from) {
        return None;
    }
    let mut landing = None;
    for square in push_back_squares(by, from) {
        match pinned_by(push_landing_at(&board.game.format, from, square)) {
            None if !is_taken(board, matchup, square) => return None,
            None => {}
            pinned if landing != Some(Pinned::Out) => landing = pinned,
            Some(_) => {}
        }
    }
    landing
}
