use alloc::{rc::Rc, vec::Vec};

use domain::{
    rules::{
        jump::push_back_squares,
        pitch_squares::{PushLanding, push_landing_at},
    },
    square::Square,
    state::{player::Player, words::ConditionKind},
    variants::Format,
};

use crate::{
    activation::Activation,
    activation_context::Context,
    block_assists::{Contact, Placed, block_strengths},
    block_dice::{BlockFaces, Face},
    block_strength::{BlockRoll, BlockStage, Pools, block_pools, expected_block},
    board::{
        BallView, Board, BoardMove, FieldPlayer, carrier_of, distance, first_ball, project_board,
    },
    chance::{d6, dodge_out},
    exact::pow,
    late_plans::{lone_blitzer_strip, reaches_goal},
    threat_targets::{pace, reliability},
    wrestle::{Matchup, block_faces, immovable},
};

const BITES: f64 = d6(3);
const STAYS: f64 = 0.0;
const MOVES: f64 = 1.0;

const fn frees(face: Face, least: f64) -> Face {
    let knockdown = if face.is_attacker_down {
        0.0
    } else {
        face.knockdown.max(least)
    };
    Face { knockdown, ..face }
}

const fn freeing_faces(faces: &BlockFaces, pushed: f64) -> BlockFaces {
    BlockFaces {
        pow: frees(faces.pow, STAYS),
        pow_dodge: frees(faces.pow_dodge, pushed),
        push: frees(faces.push, pushed),
        both_down: frees(faces.both_down, STAYS),
        skull: frees(faces.skull, STAYS),
        does_reroll_skull: faces.does_reroll_skull,
    }
}

struct HitOn {
    share: f64,
    pools: Pools,
    faces: BlockFaces,
    pushed: f64,
}

impl HitOn {
    fn of(board: &Board, chomper: &FieldPlayer, hitter: &FieldPlayer) -> Self {
        let contact = Contact {
            attacker: Placed {
                player: hitter,
                at: hitter.at,
            },
            defender: Placed {
                player: chomper,
                at: chomper.at,
            },
            active_team: hitter.team,
        };
        let matchup = Matchup {
            is_blitz: true,
            ..Matchup::of(hitter, chomper)
        };
        Self {
            share: reliability(hitter),
            pools: block_pools(
                &matchup,
                block_strengths(board, contact),
                BlockStage::Declared,
            ),
            faces: block_faces(board, &matchup),
            pushed: if immovable(&matchup) { STAYS } else { MOVES },
        }
    }

    fn odds(&self, pushed: f64) -> f64 {
        let roll = BlockRoll {
            pools: self.pools,
            faces: freeing_faces(&self.faces, pushed),
            reroll: 0.0,
        };
        self.share * expected_block(&roll).knockdown
    }

    fn down(&self) -> f64 {
        self.odds(STAYS)
    }

    fn free(&self) -> f64 {
        self.odds(self.pushed)
    }
}

fn mates_free(board: &Board, chomper: &FieldPlayer, target: &FieldPlayer) -> f64 {
    let is_near = |mate: &&FieldPlayer| {
        mate.at.is_beside(chomper.at)
            && mate.id != target.id
            && mate.team == target.team
            && mate.has_tackle_zone()
    };
    let mates = board.everyone().iter().filter(is_near);
    mates.fold(0.0, |best: f64, mate| {
        best.max(HitOn::of(board, chomper, mate).free())
    })
}

#[derive(Clone, Copy)]
struct Spot<'b> {
    target: &'b FieldPlayer,
    chomper: &'b FieldPlayer,
}

impl Spot<'_> {
    fn is_marked_at(&self, board: &Board, at: Square) -> bool {
        board.everyone().iter().any(|player| {
            player.at.is_beside(at)
                && player.team != self.target.team
                && player.id != self.chomper.id
                && player.has_tackle_zone()
        })
    }

    fn escape_at(&self, board: &Board, at: Square) -> f64 {
        if self.is_marked_at(board, at) {
            dodge_out(self.target)
        } else {
            1.0
        }
    }
}

fn scoring(c: &Context, target: &FieldPlayer) -> f64 {
    let late = pow(c.w.stop_score, c.board.opponent_turns_left - 1);
    c.w.touchdown * late * reaches_goal(&c.board, target)
}

fn run_worth(c: &Context, target: &FieldPlayer) -> f64 {
    let is_theirs = match first_ball(&c.board) {
        BallView::Carried { carrier, .. } if carrier.id == target.id => {
            return c.w.carrier_marked * pace(target) + scoring(c, target);
        }
        BallView::Carried { carrier, .. } => carrier.team == target.team,
        BallView::Loose { .. } => true,
        BallView::None { .. } => false,
    };
    if is_theirs {
        c.removal(target).scorer * scoring(c, target)
    } else {
        0.0
    }
}

fn blitzed_from(c: &Context, target: &FieldPlayer, at: Square) -> f64 {
    let slowed = target.changed(|player| {
        player.now.at = Some(at);
        player.now.stats.ma = player.now.stats.ma.saturating_sub(1);
    });
    run_worth(c, &slowed)
}

fn threat_worth(c: &Context, target: &FieldPlayer) -> f64 {
    let carrier = carrier_of(&c.board).filter(|carrier| carrier.team == c.board.us);
    carrier.map_or(0.0, |carrier| {
        c.w.ball_loss * lone_blitzer_strip(c, carrier, target)
    })
}

fn blitzes_free(c: &Context, spot: Spot) -> f64 {
    let Spot { target, chomper } = spot;
    let hit = HitOn::of(&c.board, chomper, target);
    let (down, free) = (hit.down(), hit.free());
    let stay = blitzed_from(c, target, target.at) * spot.escape_at(&c.board, target.at);
    let follow = blitzed_from(c, target, chomper.at);
    let into_down = follow * spot.escape_at(&c.board, chomper.at);
    let into_pushed = follow * dodge_out(target);
    down * stay.max(into_down) + (free - down) * stay.max(into_pushed)
}

fn held_worth(c: &Context, spot: Spot) -> f64 {
    let Spot { target, chomper } = spot;
    if c.board.opponent_turns_left == 0 || distance(chomper.at, target.at) != 1 {
        return 0.0;
    }
    let free = run_worth(c, target) + threat_worth(c, target);
    let freed_by_mate =
        mates_free(&c.board, chomper, target) * spot.escape_at(&c.board, target.at) * free;
    let broken = blitzes_free(c, spot).max(freed_by_mate);
    (dodge_out(target) * free - broken).max(0.0)
}

#[must_use]
pub fn pin_worth(c: &Context, chomper: &FieldPlayer, target: &FieldPlayer) -> f64 {
    if target.has_condition(ConditionKind::Chomped) {
        0.0
    } else {
        BITES * held_worth(c, Spot { target, chomper })
    }
}

fn chomper_of<'b>(board: &'b Board, target: &Player) -> Option<&'b FieldPlayer> {
    let by = target.condition(ConditionKind::Chomped)?.by?;
    board.find(by).filter(|chomper| chomper.has_tackle_zone())
}

#[must_use]
pub fn pin_hold(board: &Board, target: &FieldPlayer) -> f64 {
    let Some(chomper) = chomper_of(board, target) else {
        return 0.0;
    };
    1.0 - HitOn::of(board, chomper, target)
        .free()
        .max(mates_free(board, chomper, target))
}

#[derive(Clone, Copy)]
struct Pin {
    chomper_at: Square,
    held: f64,
}

fn pin_on(c: &Context, target: &FieldPlayer) -> Option<Pin> {
    let chomper = chomper_of(&c.board, target)?;
    Some(Pin {
        chomper_at: chomper.at,
        held: held_worth(c, Spot { target, chomper }),
    })
}

impl Pin {
    fn does_keep(&self, format: &Format, (from, square): (Square, Square)) -> bool {
        push_landing_at(format, from, square) != PushLanding::Pitch
            || distance(self.chomper_at, square) == 1
    }
}

#[derive(Clone, Copy)]
pub struct PinKept<'b> {
    format: &'b Format,
    from: Square,
    pin: Option<Pin>,
}

impl PinKept<'_> {
    #[must_use]
    pub fn at(&self, square: Square) -> f64 {
        let pin = self
            .pin
            .filter(|pin| pin.does_keep(self.format, (self.from, square)));
        pin.map_or(0.0, |pin| pin.held)
    }
}

#[must_use]
pub fn pin_kept<'b, 'a>(
    board: &'b Board<'a>,
    target: &FieldPlayer,
    price: impl FnOnce() -> Context<'a>,
) -> PinKept<'b> {
    let pin = chomper_of(board, target).map(|chomper| Pin {
        chomper_at: chomper.at,
        held: held_worth(&price(), Spot { target, chomper }),
    });
    PinKept {
        format: &board.game.format,
        from: target.at,
        pin,
    }
}

#[must_use]
pub fn pin_broken(c: &Context, from: Square, target: &FieldPlayer) -> f64 {
    let Some(pin) = pin_on(c, target) else {
        return 0.0;
    };
    let at = target.at;
    let is_kept = push_back_squares(from, at)
        .into_iter()
        .any(|square| pin.does_keep(&c.board.game.format, (at, square)));
    if is_kept { 0.0 } else { pin.held }
}

fn held_on(c: &Context, target: &FieldPlayer) -> f64 {
    pin_on(c, target).map_or(0.0, |pin| pin.held)
}

fn pin_change(c: &Context, plan: &Activation, pinned: &[&FieldPlayer]) -> f64 {
    let Some(to) = plan.intent.route().map(|route| route.to) else {
        return 0.0;
    };
    let board = Rc::new(project_board(
        &c.board,
        &[BoardMove {
            player: &plan.player,
            at: to,
        }],
    ));
    let after = Context { board, ..c.clone() };
    let aim = plan.intent.target().map(|target| target.id);
    let others = pinned.iter().filter(|target| aim != Some(target.id));
    others.fold(0.0, |change, target| {
        change + (held_on(&after, target) - held_on(c, target))
    })
}

#[must_use]
pub fn with_pin_moves(c: &Context, mut plans: Vec<Activation>) -> Vec<Activation> {
    let is_pinned = |target: &&FieldPlayer| target.has_condition(ConditionKind::Chomped);
    let pinned: Vec<&FieldPlayer> = c.board.theirs().iter().filter(is_pinned).collect();
    if pinned.is_empty() {
        return plans;
    }
    for plan in &mut plans {
        plan.value += pin_change(c, plan, &pinned);
    }
    plans
}
