use alloc::{rc::Rc, vec::Vec};
use core::{cell::OnceCell, cmp::Reverse};

use domain::{
    ids::TeamId,
    managers::turn_manager::get_turn_number,
    rules::roll_preview::{CatchTargetArgs, catch_target},
    skill::Skill,
    skills::contexts::CatchOrigin,
    square::Square,
    state::words::Stat,
};

use crate::{
    activation::Role,
    activation_context::{Context, ContextArgs, Goal, context, for_activation},
    available::ListedActions,
    board::{
        BallView, Board, FieldPlayer, can_carry, distance, map_balls, neighbours, on_pitch,
        standing,
    },
    chance::{d6, with_reroll},
    moved_to::moved_to,
    reposition_activations::RoleSquare,
    weights::Weights,
};

const CLOSING: f64 = 0.5;
const LANE: f64 = 0.05;
const CLOSING_FROM: i32 = 12;
const LIKELY_RECEIVERS: usize = 2;

#[derive(Default)]
struct Known {
    receivers: OnceCell<Vec<FieldPlayer>>,
    squares: OnceCell<Rc<[RoleSquare]>>,
}

pub struct KickoffGround<'a> {
    pub c: Context<'a>,
    pub kicking: bool,
    pub landing: Option<Square>,
    known: Rc<Known>,
}

pub struct KickoffGroundArgs<'b, 'a> {
    pub board: &'b Board<'a>,
    pub w: &'b Rc<Weights>,
    pub available: ListedActions,
    pub limit: Option<i32>,
}

fn landing_square(board: &Board) -> Option<Square> {
    let game = board.game;
    let is_touchback = game.kick.as_ref().is_some_and(|kick| kick.touchback);
    let at = game
        .balls
        .first()
        .and_then(|ball| ball.at)
        .filter(|_| !is_touchback);
    at.filter(|at| on_pitch(&game.format, *at))
}

fn kicked_board<'a>(read: &Board<'a>) -> Board<'a> {
    let game = read.game;
    let mut board = read.with_balls(map_balls(read, |ball| BallView::None { id: ball.id() }));
    board.turns_left = (game.format.rules.turns_per_half - get_turn_number(game, read.us)).max(0);
    board
}

#[must_use]
pub fn kickoff_ground<'a>(args: KickoffGroundArgs<'_, 'a>) -> KickoffGround<'a> {
    let KickoffGroundArgs {
        board,
        w,
        available,
        limit,
    } = args;
    let count = i32::try_from(available.len()).unwrap_or(i32::MAX);
    let others = limit.unwrap_or(count).min(count).saturating_sub(1).max(0);
    let kicking_team: Option<TeamId> = board.game.kick.as_ref().map(|kick| kick.kicking_team);
    let c = context(ContextArgs {
        board: Rc::new(kicked_board(board)),
        w: Rc::clone(w),
        available: available.into(),
        skill_plans: true,
    });
    KickoffGround {
        c: Context {
            turnover: w.turnover_base + w.turnover_per_player * f64::from(others),
            goal: Goal::Attack,
            ..c
        },
        kicking: kicking_team == Some(board.us),
        landing: landing_square(board),
        known: Rc::default(),
    }
}

impl<'a> KickoffGround<'a> {
    #[must_use]
    pub fn with_turn_left(&self, player: &FieldPlayer, lost: f64) -> KickoffGround<'a> {
        Self {
            c: for_activation(&self.c, player, lost),
            known: Rc::clone(&self.known),
            ..*self
        }
    }
}

#[must_use]
pub fn catch_chance(ground: &KickoffGround, player: &FieldPlayer, at: Square) -> f64 {
    if !can_carry(player) {
        return 0.0;
    }
    let board = &ground.c.board;
    let catcher = moved_to(board, player, at);
    let args = CatchTargetArgs {
        player: &catcher,
        opponents: board.theirs(),
        origin: CatchOrigin::Handoff,
    };
    let chance = d6(catch_target(board.game, &args));
    if player.has(Skill::Catch) {
        with_reroll(chance)
    } else {
        chance
    }
}

fn find_receivers(ground: &KickoffGround) -> Vec<FieldPlayer> {
    let theirs = ground.c.board.theirs().iter();
    let mut able: Vec<FieldPlayer> = theirs
        .filter(|rival| standing(rival) && can_carry(rival))
        .cloned()
        .collect();
    let Some(landing) = ground.landing else {
        able.sort_by_key(|rival| Reverse(rival.stats.ma));
        able.truncate(LIKELY_RECEIVERS);
        return able;
    };
    if let Some(under) = able.iter().find(|rival| rival.at == landing) {
        return Vec::from([under.clone()]);
    }
    let away = |rival: &FieldPlayer| distance(rival.at, landing);
    able.retain(|rival| away(rival) <= rival.stats.get(Stat::Ma));
    able.sort_by_key(|rival| (away(rival), rival.stats.ag));
    able.truncate(LIKELY_RECEIVERS);
    able
}

#[must_use]
pub fn likely_receivers<'b>(ground: &'b KickoffGround) -> &'b [FieldPlayer] {
    ground
        .known
        .receivers
        .get_or_init(|| find_receivers(ground))
}

const fn at_large(role: Role, at: Square, value: f64) -> RoleSquare {
    RoleSquare {
        role,
        at,
        value,
        only: None,
    }
}

fn closing_squares(ground: &KickoffGround, landing: Square) -> impl Iterator<Item = RoleSquare> {
    let format = ground.c.board.game.format;
    let chase = ground.c.w.chase;
    let (cols, rows) = (format.layout.cols, format.layout.rows);
    let squares = (0..cols).flat_map(move |x| (0..rows).map(move |y| Square::new(x, y)));
    squares.filter_map(move |at| {
        let away = distance(at, landing);
        if !on_pitch(&format, at) || away == 0 || away >= CLOSING_FROM {
            return None;
        }
        let closing = if away == 1 {
            chase
        } else {
            CLOSING * f64::from(CLOSING_FROM - away)
        };
        Some(at_large(
            Role::Chase,
            at,
            closing - LANE * f64::from((at.row() - landing.row()).abs()),
        ))
    })
}

fn mark_squares(ground: &KickoffGround, squares: &mut Vec<RoleSquare>) {
    let Context { board, w, .. } = &ground.c;
    for receiver in likely_receivers(ground) {
        let at = receiver.at;
        let markers: i32 = board
            .ours()
            .iter()
            .filter(|own| standing(own) && own.at.is_beside(at))
            .map(|_| 1)
            .sum();
        let value = w.mark_carrier / f64::from(1 + markers);
        squares
            .extend(neighbours(&board.game.format, at).map(|at| at_large(Role::Mark, at, value)));
    }
}

#[must_use]
pub fn under_square(ground: &KickoffGround, player: &FieldPlayer) -> Option<RoleSquare> {
    let landing = ground.landing?;
    let value = ground.c.w.pickup * catch_chance(ground, player, landing);
    (value > 0.0).then_some(RoleSquare {
        only: Some(player.id),
        ..at_large(Role::Chase, landing, value)
    })
}

#[must_use]
pub fn team_squares(ground: &KickoffGround) -> Rc<[RoleSquare]> {
    let squares = ground.known.squares.get_or_init(|| {
        let mut squares: Vec<RoleSquare> = ground
            .landing
            .into_iter()
            .flat_map(|landing| closing_squares(ground, landing))
            .collect();
        if ground.kicking {
            mark_squares(ground, &mut squares);
        }
        squares.into()
    });
    Rc::clone(squares)
}
