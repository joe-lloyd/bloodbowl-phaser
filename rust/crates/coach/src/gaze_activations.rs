use alloc::{rc::Rc, vec::Vec};
use core::cell::OnceCell;

use domain::{
    ids::PlayerId,
    skill::Skill,
    square::Square,
    state::words::{Action, ConditionKind},
};

use crate::{
    activation::{Activation, Intent, Tier},
    activation_context::{Bet, Context, ContextArgs, context, gamble, score_chance_of},
    block_activations::{blitz_activations_on, block_activations, block_activations_on},
    board::{
        Board, BoardMove, FieldPlayer, carrier_of, loose_ball, neighbours, project_board, standing,
    },
    board_memo::Family,
    cells::{Key, key},
    chance::{CERTAIN, d6},
    feeding::{FeedingCostArgs, UnfedChanceArgs, feeding_cost, unfed_chance},
    routes::{Route, Routes},
};

const WORTH_A_GAZE: f64 = 1.0;

fn distracted_board<'a>(board: &Board<'a>, target: &FieldPlayer) -> Board<'a> {
    let distracted = target.changed(|player| player.add_condition(ConditionKind::Distracted, None));
    board
        .with_players(&[distracted])
        .with_less_marks_near(target.at)
}

fn strongest_hit(c: &Context, player: &FieldPlayer, carrier: &FieldPlayer) -> f64 {
    let targets = core::slice::from_ref(carrier);
    let can = |action| c.available.allows(player.id, action);
    let blocks = if can(Action::Block) {
        block_activations_on(c, player, targets)
    } else {
        Vec::new()
    };
    let blitzes = if can(Action::Blitz) {
        blitz_activations_on(c, player, targets)
    } else {
        Vec::new()
    };
    blocks
        .iter()
        .chain(&blitzes)
        .fold(0.0, |most, hit| most.max(hit.value))
}

fn followup_value(c: &Context, gazer: PlayerId) -> f64 {
    let Some(carrier) = carrier_of(&c.board) else {
        return 0.0;
    };
    if carrier.team == c.board.us {
        let can_run = carrier.id != gazer && c.available.allows(carrier.id, Action::Move);
        return if can_run {
            score_chance_of(c, carrier) * c.w.touchdown
        } else {
            0.0
        };
    }
    let Some(target) = c
        .board
        .theirs()
        .iter()
        .find(|target| target.id == carrier.id)
    else {
        return 0.0;
    };
    let others = c.board.ours().iter().filter(|player| player.id != gazer);
    others.fold(0.0, |most: f64, player| {
        most.max(strongest_hit(c, player, target))
    })
}

struct Projected;

impl Family for Projected {
    type Key = (u32, Key, Option<Key>);
    type Value = f64;
}

fn projected_value(
    c: &Context,
    (player, at): (&FieldPlayer, Square),
    target: Option<&FieldPlayer>,
) -> f64 {
    let slot = (
        c.board.serial_of(player),
        key(at),
        target.map(|target| key(target.at)),
    );
    c.shared_memo().get_or::<Projected>(slot, || {
        let placed = project_board(&c.board, &[BoardMove { player, at }]);
        let board = match target {
            Some(target) => distracted_board(&placed, target),
            None => placed,
        };
        let args = ContextArgs {
            board: Rc::new(board),
            w: Rc::clone(&c.w),
            available: c.available.clone(),
            skill_plans: c.skill_plans,
        };
        followup_value(&context(args), player.id)
    })
}

struct Gazer<'b> {
    player: &'b FieldPlayer,
    routes: Rc<Routes>,
    baseline: OnceCell<f64>,
    alternative: OnceCell<f64>,
}

impl Gazer<'_> {
    fn baseline(&self, c: &Context) -> f64 {
        *self
            .baseline
            .get_or_init(|| followup_value(c, self.player.id))
    }

    fn alternative(&self, c: &Context) -> f64 {
        *self.alternative.get_or_init(|| {
            if !c.available.allows(self.player.id, Action::Block) {
                return 0.0;
            }
            block_activations(c, self.player)
                .iter()
                .fold(0.0, |most, plan| most.max(plan.value))
        })
    }

    fn ways_to(&self, c: &Context, target: &FieldPlayer) -> impl Iterator<Item = Option<&Route>> {
        let is_here = standing(self.player) && self.player.at.is_beside(target.at);
        let ball = loose_ball(&c.board);
        let beside =
            neighbours(&c.board.game.format, target.at).filter(move |at| Some(*at) != ball);
        is_here
            .then_some(None)
            .into_iter()
            .chain(beside.filter_map(|at| self.routes.get(at)).map(Some))
    }

    fn gaze(&self, c: &Context, target: &FieldPlayer, route: Option<&Route>) -> Option<Activation> {
        let player = self.player;
        let at = route.map_or(player.at, |route| route.to);
        let after = projected_value(c, (player, at), Some(target));
        let baseline = self.baseline(c);
        if after - baseline <= WORTH_A_GAZE {
            return None;
        }
        let before = projected_value(c, (player, at), None);
        let gain = after - before.max(baseline);
        if gain <= WORTH_A_GAZE {
            return None;
        }
        let action = Action::Gaze;
        let alternative = self.alternative(c);
        let fed = 1.0 - unfed_chance(c, UnfedChanceArgs { player, action, at });
        let worth = before.max(alternative) + fed * d6(3) * gain;
        let bet = route.map_or(Bet::from(CERTAIN), Bet::from);
        let cost = feeding_cost(
            c,
            FeedingCostArgs {
                player,
                action,
                at,
                carrying: None,
            },
        );
        Some(Activation {
            player: player.clone(),
            action,
            intent: Intent::Gaze {
                target: target.clone(),
                route: route.cloned(),
            },
            tier: Tier::Prepare,
            value: gamble(c, bet, worth) - cost - alternative,
            own: None,
            rolls: route.map_or_default(Route::rolls),
        })
    }
}

#[must_use]
pub fn gaze_activations(c: &Context, player: &FieldPlayer) -> Vec<Activation> {
    let is_ready = player.has(Skill::HypnoticGaze)
        && carrier_of(&c.board).is_some_and(|carrier| carrier.id != player.id);
    if !is_ready {
        return Vec::new();
    }
    let gazer = Gazer {
        player,
        routes: c.plain_routes(player),
        baseline: OnceCell::new(),
        alternative: OnceCell::new(),
    };
    let targets = c
        .board
        .theirs()
        .iter()
        .filter(|target| target.has_tackle_zone());
    targets
        .flat_map(|target| {
            gazer
                .ways_to(c, target)
                .filter_map(|route| gazer.gaze(c, target, route))
        })
        .collect()
}
