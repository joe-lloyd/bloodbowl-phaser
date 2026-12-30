use alloc::vec::Vec;

use domain::{
    commands::Command,
    ids::PlayerId,
    rules::pitch_squares::{PushLanding, push_landing_at},
    square::Square,
    state::{
        questions::{BlockDicePending, ChoiceStage, PushPending},
        words::{Action, AfterPush, BlockFace},
    },
};

use crate::{
    block_activations::target_value,
    block_dice::{BlockFaces, Chooser, kept_type},
    board::{
        Board, FieldPlayer, carried_by, carrier_of, middle_row, pitch_centre, standing, to_goal_of,
    },
    chance::dodge_out,
    chomp_pin::pin_kept,
    decision_picks::{best, first},
    frenzy::frenzy_price,
    pricing::Asked,
    pro_reroll::{DiceWorth, pro_pick},
    wrestle::{Matchup, block_faces, chooser_faces},
};

const CROWD_PUSH: f64 = 200.0;
const WALL_PUSH: f64 = 100.0;

#[must_use]
pub fn is_blitzing(board: &Board) -> bool {
    board.game.active.as_ref().is_some_and(|active| active.action == Some(Action::Blitz))
}

fn chooser_of(pending: &BlockDicePending) -> Chooser {
    if pending.stage == Some(ChoiceStage::AttackerReroll) { Chooser::Defender } else { Chooser::Attacker }
}

struct Rolled<'b, 'a> {
    asked: Asked<'b, 'a>,
    pending: &'b BlockDicePending,
    attacker: &'b FieldPlayer,
    defender: &'b FieldPlayer,
    faces: BlockFaces,
}

impl<'b, 'a> Rolled<'b, 'a> {
    fn of(asked: Asked<'b, 'a>, pending: &'b BlockDicePending) -> Option<Self> {
        let board = asked.board;
        let (attacker, defender) = (board.find(pending.attacker)?, board.find(pending.defender)?);
        let matchup = Matchup { is_blitz: is_blitzing(board), ..Matchup::of(attacker, defender) };
        Some(Self { asked, pending, attacker, defender, faces: chooser_faces(board, &matchup) })
    }

    fn is_ours(&self) -> bool {
        self.attacker.team == self.asked.board.us
    }

    fn rank(&self, face: BlockFace) -> f64 {
        self.faces.of(face).rank
    }

    fn does_fall(&self) -> bool {
        let types: Vec<BlockFace> = self.pending.options.iter().map(|die| die.0).collect();
        let kept = kept_type(&types, |face| self.rank(face), chooser_of(self.pending));
        self.is_ours() && kept.is_some_and(|kept| self.faces.of(kept).is_attacker_down)
    }

    fn pro_choice(&self) -> Option<usize> {
        let Self { asked, pending, attacker, defender, .. } = self;
        let is_offered = pending.pro == Some(true) || pending.brawler == Some(true);
        let price = asked.price.filter(|_| is_offered && self.is_ours() && attacker.team != defender.team)?;
        let c = price.price();
        let worth = DiceWorth {
            faces: self.faces,
            gain: target_value(c, attacker, defender),
            strip_gain: c.w.ball_loss,
            loss: c.turnover + c.w.own_down,
            chooser: chooser_of(pending),
        };
        pro_pick(&worth, pending, asked.candidates)
    }

    fn result(&self) -> Option<usize> {
        let candidates = self.asked.candidates;
        if chooser_of(self.pending) == Chooser::Defender {
            return first(candidates, |command| matches!(command, Command::KeepBlockDice(_)));
        }
        best(candidates, |command| {
            let Command::ChooseBlockResult(chosen) = command else {
                return None;
            };
            let option = self.pending.options.get(usize::try_from(chosen.index).ok()?)?;
            let rank = self.rank(option.0);
            Some(if self.is_ours() { rank } else { -rank })
        })
    }
}

#[must_use]
pub fn block_dice_choice(asked: Asked, pending: &BlockDicePending) -> Option<usize> {
    let rolled = Rolled::of(asked, pending)?;
    let does_fall = rolled.does_fall();
    let saved = |test: fn(&Command) -> bool| if does_fall { first(asked.candidates, test) } else { None };
    saved(|command| matches!(command, Command::VeteranRerollBlock(_)))
        .or_else(|| rolled.pro_choice())
        .or_else(|| saved(|command| matches!(command, Command::BrawlerRerollBlock(_))))
        .or_else(|| saved(|command| matches!(command, Command::TeamRerollBlock(_))))
        .or_else(|| rolled.result())
}

fn stays_up(board: &Board, pending: &PushPending, defender: &FieldPlayer) -> bool {
    if let Some(after) = pending.after_push {
        return after != AfterPush::Down;
    }
    if pending.result == BlockFace::Push.word() {
        return true;
    }
    let falls_less = |attacker| block_faces(board, &Matchup::of(attacker, defender)).pow_dodge.knockdown < 1.0;
    pending.result == BlockFace::PowDodge.word()
        && board.find(pending.attacker).is_some_and(|attacker| falls_less(attacker))
}

fn ready_carrier<'b>(board: &'b Board) -> Option<&'b FieldPlayer> {
    let carrier = carrier_of(board).filter(|carrier| carrier.team == board.us && standing(carrier))?;
    let game = board.game;
    let is_active = game.active.as_ref().is_some_and(|active| active.player == carrier.id);
    if is_active || game.turn.activated.contains(&carrier.id) { None } else { Some(carrier) }
}

fn rival<'b>(board: &'b Board, player: PlayerId) -> Option<&'b FieldPlayer> {
    board.theirs().iter().find(|rival| rival.id == player)
}

fn sole_marked<'b>(board: &'b Board, pending: &PushPending) -> Option<&'b FieldPlayer> {
    let defender = rival(board, pending.defender)?;
    let carrier = ready_carrier(board)?;
    if !defender.has_tackle_zone() || !stays_up(board, pending, defender) {
        return None;
    }
    let marks = i32::from(defender.at.is_beside(carrier.at));
    if board.marks_at(carrier.at) > marks { None } else { Some(carrier) }
}

struct Marking {
    carrier_at: Square,
    cost: f64,
}

fn marking_price(asked: Asked, pending: &PushPending) -> Option<Marking> {
    let price = asked.price?;
    let carrier = sole_marked(asked.board, pending)?;
    let c = price.price();
    Some(Marking { carrier_at: carrier.at, cost: (1.0 - dodge_out(carrier)) * (c.turnover + c.w.ball_loss) })
}

impl Marking {
    fn at(&self, square: Square) -> f64 {
        if square.is_beside(self.carrier_at) { self.cost } else { 0.0 }
    }
}

fn wideness(board: &Board, square: Square) -> f64 {
    let format = &board.game.format;
    if board.rivals.len() == 1 {
        return f64::from((square.row() - middle_row(format)).abs());
    }
    let centre = pitch_centre(format);
    (f64::from(square.column()) - centre.x).abs().max((f64::from(square.row()) - centre.y).abs())
}

const fn off_pitch_push(landing: PushLanding) -> Option<f64> {
    match landing {
        PushLanding::Pitch => None,
        PushLanding::Crowd | PushLanding::Pit => Some(CROWD_PUSH),
        PushLanding::Wall => Some(WALL_PUSH),
    }
}

#[must_use]
pub fn push_choice(asked: Asked, pending: &PushPending) -> Option<usize> {
    let Asked { board, price, candidates } = asked;
    let defender = board.find(pending.defender)?;
    let does_push_them = defender.team != board.us;
    let is_scoring =
        standing(defender) && carried_by(board, defender.id).is_some() && stays_up(board, pending, defender);
    let frenzy = price
        .filter(|_| pending.after_push == Some(AfterPush::Frenzy))
        .map(|price| frenzy_price((board, price.weights()), pending.attacker, defender));
    let marking = marking_price(asked, pending);
    let pinned = price
        .filter(|_| does_push_them)
        .map(|price| pin_kept(board, defender, || price.price().clone()));
    let pushed = |square: Square| {
        let wide = wideness(board, square) * 2.0;
        if does_push_them {
            wide - marking.as_ref().map_or(0.0, |marking| marking.at(square))
                + pinned.as_ref().map_or(0.0, |pinned| pinned.at(square))
        } else {
            -wide - f64::from(board.marks_at(square))
        }
    };
    best(candidates, |command| {
        let Command::ChoosePushDirection(push) = command else {
            return None;
        };
        let square = Square::of(push.x, push.y);
        if let Some(worth) = off_pitch_push(push_landing_at(&board.game.format, defender.at, square)) {
            return does_push_them.then_some(worth);
        }
        if is_scoring && to_goal_of(board, square, defender.team) == 0 {
            return Some(if does_push_them { f64::MIN } else { f64::MAX });
        }
        Some(pushed(square) + frenzy.as_ref().map_or(0.0, |frenzy| frenzy.at(square)))
    })
}
