use alloc::{string::String, sync::Arc, vec::Vec};

use super::{Acting, first_of_two_actions, turn_allows};
use crate::{
    game::Match,
    ids::TeamId,
    inducements::match_inducements::spend_for,
    managers::{
        movement_manager::get_available_movements, player_action_manager::is_action_committed,
    },
    rules::{
        action_availability::{ActionAvailability, razzle_dazzle_allows},
        balls::ground_ball,
        block_replacements::direct_action,
    },
    state::{
        player::Player,
        words::{Action, BlockReplacement},
    },
    validators::jump_reach::MoveReach,
    wire::record,
};

record!(Rival {
    team: TeamId = "teamId", name: Arc<str> = "name", blitz: String = "blitz", foul: String = "foul",
});

record!(Menu {
    enabled: Vec<String> = "enabled", direct: Vec<BlockReplacement> = "direct",
    blitz: Vec<BlockReplacement> = "blitz", rivals: Vec<Rival> = "rivals",
});

fn status(team: TeamId, spent: &[TeamId], reachable: &[TeamId]) -> String {
    if spent.contains(&team) {
        "spent"
    } else if reachable.contains(&team) {
        "open"
    } else {
        "out-of-reach"
    }
    .into()
}

fn rivals(actor: &Acting<'_, '_>) -> Vec<Rival> {
    let m = actor.m;
    if m.teams.len() < 3 {
        return Vec::new();
    }
    let ids = m
        .team_ids()
        .filter(|team| *team != actor.player.team)
        .collect::<Vec<_>>();
    let against = actor.against(&ids);
    let ledger = spend_for(m, actor.player.team);
    m.teams
        .iter()
        .filter(|other| other.id != actor.player.team)
        .map(|other| {
            let team = other.id;
            Rival {
                team,
                name: Arc::clone(&other.card.name),
                blitz: status(team, &ledger.blitzed, &against.blitz),
                foul: status(team, &ledger.fouled, &against.foul),
            }
        })
        .collect()
}

fn buttons(a: &ActionAvailability, first: Option<Action>) -> [(&'static str, Action, bool); 16] {
    [
        ("move", Action::Move, a.can_move),
        ("block", Action::Block, a.block),
        ("multipleBlock", Action::MultipleBlock, a.multiple_block),
        ("jump", Action::Move, a.jump),
        ("blitz", Action::Blitz, a.blitz),
        ("pass", Action::Pass, a.pass),
        ("punt", Action::Punt, a.punt),
        ("handoff", Action::Handoff, a.handoff),
        ("foul", Action::Foul, a.foul),
        ("standUp", Action::Move, a.stand_up && first.is_none()),
        ("secureBall", Action::SecureBall, a.secure_ball),
        ("gaze", Action::Gaze, a.gaze),
        ("throwTeammate", Action::ThrowTeamMate, a.throw_teammate),
        ("kickTeammate", Action::ThrowTeamMate, a.kick_teammate),
        ("throwBomb", Action::ThrowBomb, a.throw_bomb),
        ("ballAndChain", Action::BallAndChain, a.ball_and_chain),
    ]
}

fn options(m: &Match, mut a: ActionAvailability, first: Option<Action>) -> Menu {
    let allows = |action| {
        turn_allows(m, action) && first.is_none_or(|prior| razzle_dazzle_allows(prior, action))
    };
    let enabled = buttons(&a, first)
        .into_iter()
        .filter(|&(_, action, offered)| offered && allows(action))
        .map(|(key, _, _)| key.into())
        .collect();
    a.direct_block_replacements
        .retain(|&skill| allows(direct_action(skill)));
    if !allows(Action::Blitz) {
        a.blitz_block_replacements.clear();
    }
    Menu {
        enabled,
        direct: a.direct_block_replacements,
        blitz: a.blitz_block_replacements,
        rivals: Vec::new(),
    }
}

#[must_use]
pub fn action_menu(m: &Match, player: &Player) -> Option<Menu> {
    let here = player.at?;
    let first = first_of_two_actions(m, player.id);
    let actor = Acting {
        m,
        player,
        here,
        opponents: &m.opponents_of(player.team).collect::<Vec<_>>(),
        teammates: m.teammates_of(player.id).collect(),
        reachable: get_available_movements(m, player, MoveReach::Jump)
            .into_iter()
            .map(|at| at.square)
            .collect(),
    };
    let committed = is_action_committed(m, player.id).filter(|_| first.is_none());
    let actions = actor.availability(committed, ground_ball(m));
    let mut menu = options(m, actions, first);
    menu.rivals = rivals(&actor);
    Some(menu)
}
