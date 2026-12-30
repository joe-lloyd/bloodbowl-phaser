use alloc::vec::Vec;

use domain::{
    commands::Command,
    skills::rerolls::PRO_TARGET,
    state::{questions::BlockDicePending, words::BlockFace},
};

use crate::{
    block_dice::{
        BlockFaces, Chooser, DIE_FACES, Face, PickedOdds, each_outcome, kept_type, picked_face_odds,
    },
    candidates::Candidate,
    chance::{BlockOdds, d6},
    decision_picks::best,
};

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct DiceWorth {
    pub faces: BlockFaces,
    pub gain: f64,
    pub strip_gain: f64,
    pub loss: f64,
    pub chooser: Chooser,
}

const MOST_DICE: usize = 3;

impl DiceWorth {
    fn kept(&self, types: &[BlockFace]) -> Option<&Face> {
        let kept = kept_type(types, |face| self.faces.of(face).rank, self.chooser)?;
        Some(self.faces.of(kept))
    }
}

fn worth_of(types: &[BlockFace], worth: &DiceWorth) -> f64 {
    let Some(face) = worth.kept(types) else {
        return 0.0;
    };
    let gain = face.knockdown * worth.gain + face.strip * worth.strip_gain;
    gain - if face.is_attacker_down {
        worth.loss
    } else {
        0.0
    }
}

fn each_reroll(types: &[BlockFace], index: usize, mut visit: impl FnMut(&[BlockFace])) {
    let mut held = [BlockFace::Skull; MOST_DICE];
    let Some(dice) = held.get_mut(..types.len()) else {
        return;
    };
    dice.copy_from_slice(types);
    for face in DIE_FACES {
        if let Some(die) = dice.get_mut(index) {
            *die = face;
        }
        visit(dice);
    }
}

fn rerolled_worth(types: &[BlockFace], index: usize, worth: &DiceWorth) -> f64 {
    let mut sum = 0.0;
    each_reroll(types, index, |dice| sum += worth_of(dice, worth));
    sum / 6.0
}

fn brawled(types: &[BlockFace]) -> Option<usize> {
    types.iter().position(|face| *face == BlockFace::BothDown)
}

fn brawler_gain(types: &[BlockFace], worth: &DiceWorth) -> f64 {
    brawled(types).map_or(0.0, |index| {
        rerolled_worth(types, index, worth) - worth_of(types, worth)
    })
}

fn reroll_gain(command: &Command, types: &[BlockFace], worth: &DiceWorth) -> Option<f64> {
    if matches!(command, Command::BrawlerRerollBlock(_)) {
        return Some(brawler_gain(types, worth));
    }
    let Command::ProRerollBlock(pro) = command else {
        return None;
    };
    let mean = rerolled_worth(types, usize::try_from(pro.die_index).ok()?, worth);
    Some(d6(PRO_TARGET) * (mean - worth_of(types, worth)))
}

#[must_use]
pub fn pro_pick(
    worth: &DiceWorth,
    pending: &BlockDicePending,
    candidates: &[Candidate],
) -> Option<usize> {
    let types: Vec<BlockFace> = pending.options.iter().map(|die| die.0).collect();
    best(candidates, |command| {
        reroll_gain(command, &types, worth).filter(|gain| *gain > 0.0)
    })
}

fn brawls(types: &[BlockFace], worth: &DiceWorth) -> bool {
    worth.kept(types).is_some_and(|face| face.is_attacker_down) || brawler_gain(types, worth) > 0.0
}

struct Tally<'b> {
    worth: &'b DiceWorth,
    fresh: PickedOdds,
    odds: BlockOdds,
}

impl Tally<'_> {
    fn add(&mut self, types: &[BlockFace], weight: f64, open: f64) {
        let Some(face) = self.worth.kept(types) else {
            return;
        };
        let Self { fresh, odds, .. } = self;
        let again = if face.is_attacker_down { open } else { 0.0 };
        odds.strip += weight * (again * fresh.strip + (1.0 - again) * face.strip);
        odds.knockdown += weight * (again * fresh.knockdown + (1.0 - again) * face.knockdown);
        let stays_down = if face.is_attacker_down {
            1.0 - again
        } else {
            0.0
        };
        odds.attacker_down += weight * (again * fresh.attacker_down + stays_down);
    }
}

#[derive(Clone, Copy)]
pub struct BrawlerOddsArgs<'b> {
    pub worth: &'b DiceWorth,
    pub dice: usize,
    pub reroll: f64,
}

#[must_use]
pub fn brawler_block_odds(args: BrawlerOddsArgs) -> BlockOdds {
    let BrawlerOddsArgs {
        worth,
        dice,
        reroll,
    } = args;
    let fresh = picked_face_odds(&worth.faces, dice, worth.chooser);
    let mut tally = Tally {
        worth,
        fresh,
        odds: BlockOdds::default(),
    };
    each_outcome(dice, &worth.faces, |types, weight| {
        match brawled(types).filter(|_| brawls(types, worth)) {
            Some(index) => each_reroll(types, index, |dice| tally.add(dice, weight / 6.0, 0.0)),
            None => tally.add(types, weight, reroll),
        }
    });
    tally.odds
}
