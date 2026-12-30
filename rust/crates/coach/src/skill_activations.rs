use alloc::vec::Vec;

use domain::{
    rules::secure_ball::can_secure_ball,
    skill::Skill,
    state::{player::Player, words::Action},
};

use crate::{
    activation::{Activation, Intent, Tier},
    activation_context::{Context, gamble, tier_for},
    ball_and_chain_activations::ball_and_chain_activations,
    block_activations::{BlockFromArgs, beside, block_from, hit_value, sure_tier, target_value},
    board::{FieldPlayer, can_carry, loose_ball, standing, to_goal},
    bomb_activations::bomb_activations,
    chance::BlockOdds,
    feeding::{FeedingCostArgs, UnfedChanceArgs, feeding_cost, unfed_chance},
    gaze_activations::gaze_activations,
    pickup_activations::{pickup_pace, pickup_score_value},
    replacement_activations::{direct_activations, direct_replacement},
    route_rules::Pickup,
    routes::{Routes, Terms, routes_for, with_team_reroll},
    teammate_activations::throw_teammate_activations,
};

#[must_use]
pub fn skill_plans(c: &Context, player: &FieldPlayer, action: Action) -> Option<Vec<Activation>> {
    if let Some(replacement) = direct_replacement(action) {
        return Some(direct_activations(c, player, replacement));
    }
    match action {
        Action::SecureBall => Some(secure_ball_activations(c, player)),
        Action::Gaze => Some(gaze_activations(c, player)),
        Action::MultipleBlock => Some(multiple_block_activations(c, player)),
        Action::ThrowTeamMate => Some(throw_teammate_activations(c, player)),
        Action::BallAndChain => Some(ball_and_chain_activations(c, player)),
        Action::ThrowBomb => Some(bomb_activations(c, player)),
        Action::Move
        | Action::Block
        | Action::Blitz
        | Action::Pass
        | Action::Punt
        | Action::Handoff
        | Action::Foul
        | Action::Special
        | Action::Stab
        | Action::Chainsaw
        | Action::BreatheFire
        | Action::Chomp
        | Action::Vomit
        | Action::Forgoe => None,
    }
}

fn securing_routes(c: &Context, player: &FieldPlayer) -> Routes {
    let routes = routes_for(
        &c.board,
        player,
        Terms {
            pickup: Pickup::Securing,
            extra_used: 0,
        },
    );
    if c.team_reroll {
        with_team_reroll(&c.board, &routes, player)
    } else {
        routes
    }
}

#[must_use]
pub fn secure_ball_activations(c: &Context, player: &FieldPlayer) -> Vec<Activation> {
    let Some(at) = loose_ball(&c.board).filter(|_| can_carry(player)) else {
        return Vec::new();
    };
    let others: Vec<&Player> = c
        .board
        .everyone()
        .iter()
        .filter(|other| other.id != player.id)
        .map(|other| &**other)
        .collect();
    if !can_secure_ball(player, Some(at), &others) {
        return Vec::new();
    }
    let routes = securing_routes(c, player);
    let Some(route) = routes.get(at) else {
        return Vec::new();
    };
    let action = Action::SecureBall;
    let gain = if to_goal(&c.board, at) == 0 {
        (1.0 - unfed_chance(c, UnfedChanceArgs { player, action, at })) * c.w.touchdown
    } else {
        c.w.pickup + pickup_pace(c, player)
    };
    let cost = feeding_cost(
        c,
        FeedingCostArgs {
            player,
            action,
            at,
            carrying: Some(true),
        },
    );
    let value = gamble(c, route, gain) - cost;
    if pickup_score_value(c, player) > value {
        return Vec::new();
    }
    Vec::from([Activation {
        player: player.clone(),
        action,
        intent: Intent::SecureBall {
            route: route.clone(),
        },
        tier: tier_for(route.chance(), c.w.pickup_min, Tier::Pickup),
        value,
        own: None,
        rolls: route.rolls(),
    }])
}

struct Struck<'b> {
    target: &'b FieldPlayer,
    odds: BlockOdds,
    worth: f64,
}

fn both_blocks(c: &Context, player: &FieldPlayer, [first, second]: [&Struck; 2]) -> Activation {
    let down = 1.0 - (1.0 - first.odds.attacker_down) * (1.0 - second.odds.attacker_down);
    let action = Action::MultipleBlock;
    let cost = feeding_cost(
        c,
        FeedingCostArgs {
            player,
            action,
            at: player.at,
            carrying: None,
        },
    );
    Activation {
        player: player.clone(),
        action,
        intent: Intent::MultipleBlock {
            targets: [first.target.clone(), second.target.clone()],
        },
        tier: sure_tier(c, 1.0 - down),
        value: first.worth + second.worth - down * (c.turnover + c.w.own_down) - cost,
        own: None,
        rolls: Vec::new(),
    }
}

fn multiple_block_activations(c: &Context, player: &FieldPlayer) -> Vec<Activation> {
    if !standing(player) || !player.has(Skill::MultipleBlock) {
        return Vec::new();
    }
    let reduced =
        player.changed(|player| player.now.stats.st = player.now.stats.st.saturating_sub(2).max(1));
    let no_reroll = Context {
        team_reroll: false,
        ..c.clone()
    };
    let struck = |target| {
        let args = BlockFromArgs {
            attacker: &reduced,
            target,
            from: player.at,
            helper: None,
            is_blitz: false,
        };
        let odds = block_from(&no_reroll, &args);
        Struck {
            target,
            odds,
            worth: hit_value(c, &odds, target_value(c, player, target)),
        }
    };
    let targets: Vec<Struck> = beside(c.board.theirs(), player).map(struck).collect();
    let pairs = targets.iter().enumerate().flat_map(|(place, first)| {
        targets
            .iter()
            .skip(place.saturating_add(1))
            .map(move |second| [first, second])
    });
    pairs.map(|pair| both_blocks(c, player, pair)).collect()
}
