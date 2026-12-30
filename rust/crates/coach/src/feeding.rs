use domain::{
    rules::bloodlust::is_thrall_lineman,
    skill::Skill,
    skills::rules::parameter::number_of,
    square::Square,
    state::{player::Player, words::Action},
};

use crate::{
    activation_context::Context,
    board::{Board, FieldPlayer, carrier_of},
    chance::d6,
};

const USUAL_THIRST: i32 = 3;

#[must_use]
pub fn has_bite_support(board: &Board, player: &Player, at: Square) -> bool {
    let carrier = carrier_of(board).map(|carrier| carrier.id);
    board.ours().iter().any(|mate| {
        mate.at.is_beside(at)
            && mate.id != player.id
            && Some(mate.id) != carrier
            && is_thrall_lineman(mate)
    })
}

fn bloodlust_roll(player: &Player, action: Action) -> f64 {
    let threshold = number_of(player, Skill::Bloodlust, USUAL_THIRST);
    let angry = i32::from(matches!(action, Action::Block | Action::Blitz));
    1.0 - d6(threshold - angry)
}

fn bloodlust_failure(c: &Context, player: &Player, action: Action) -> f64 {
    if !c.skill_plans || !player.has(Skill::Bloodlust) {
        return 0.0;
    }
    if let Some(active) = c
        .board
        .game
        .active
        .as_ref()
        .filter(|active| active.player == player.id)
    {
        if active.bloodlust_unsated == Some(true) {
            return 1.0;
        }
        if active.committed == Some(true) {
            return 0.0;
        }
    }
    bloodlust_roll(player, action)
}

#[derive(Clone, Copy)]
pub struct UnfedChanceArgs<'b> {
    pub player: &'b Player,
    pub action: Action,
    pub at: Square,
}

#[must_use]
pub fn unfed_chance(c: &Context, args: UnfedChanceArgs) -> f64 {
    let UnfedChanceArgs { player, action, at } = args;
    let failure = bloodlust_failure(c, player, action);
    if failure == 0.0 || has_bite_support(&c.board, player, at) {
        0.0
    } else {
        failure
    }
}

#[derive(Clone, Copy)]
pub struct FeedingCostArgs<'b> {
    pub player: &'b Player,
    pub action: Action,
    pub at: Square,
    pub carrying: Option<bool>,
}

#[must_use]
pub fn feeding_cost(c: &Context, args: FeedingCostArgs) -> f64 {
    let FeedingCostArgs {
        player,
        action,
        at,
        carrying,
    } = args;
    let failure = bloodlust_failure(c, player, action);
    if failure == 0.0 {
        return 0.0;
    }
    if has_bite_support(&c.board, player, at) {
        return failure * c.w.own_down;
    }
    let is_holding = || carrier_of(&c.board).is_some_and(|carrier| carrier.id == player.id);
    let ball = if carrying.unwrap_or_else(is_holding) {
        c.w.ball_loss
    } else {
        0.0
    };
    failure * (c.turnover + c.w.own_down + ball)
}

#[must_use]
pub fn move_feeding_cost(c: &Context, player: &FieldPlayer, at: Square) -> f64 {
    if !c.skill_plans || !player.has(Skill::Bloodlust) {
        return 0.0;
    }
    let cost = |at| {
        feeding_cost(
            c,
            FeedingCostArgs {
                player,
                action: Action::Move,
                at,
                carrying: None,
            },
        )
    };
    let active = c
        .board
        .game
        .active
        .as_ref()
        .filter(|active| active.player == player.id);
    let is_committed = active.is_some_and(|active| active.committed == Some(true));
    cost(at) - if is_committed { cost(player.at) } else { 0.0 }
}
