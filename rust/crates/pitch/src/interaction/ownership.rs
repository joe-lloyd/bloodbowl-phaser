use domain::{
    game::Match,
    ids::TeamId,
    kickoff::kick_record::kickoff_turn_of,
    rules::decision_owner::decision_owner,
    service::activation::can_activate,
    state::{
        player::Player,
        words::{Action, Phase, Status},
    },
};

use super::controller::Interaction;

pub(super) fn is_own_actor(game: &Match, player: &Player) -> bool {
    game.active_team == Some(player.team) && can_activate(game, player.id)
}

pub(super) fn is_same_turn(before: &Match, now: &Match) -> bool {
    now.active_team == before.active_team
        && now.turn.number == before.turn.number
        && now.turn.is_half2 == before.turn.is_half2
}

pub(super) fn is_standing_opponent(attacker: &Player, target: &Player) -> bool {
    target.team != attacker.team && target.is(Status::Active)
}

pub(super) fn is_downed(player: &Player) -> bool {
    player.is(Status::Prone) || player.is(Status::Stunned)
}

pub(crate) fn kicking_team(game: &Match) -> Option<TeamId> {
    game.setup
        .as_ref()
        .and_then(|setup| setup.kicking_team)
        .or(game.active_team)
}

fn may_act_in(game: &Match, team: TeamId) -> bool {
    if let Some(pending) = &game.pending {
        return decision_owner(game, pending) == Some(team);
    }
    if game.phase == Phase::Kickoff && kickoff_turn_of(game).is_none() {
        return game.kick.is_none() && kicking_team(game) == Some(team);
    }
    game.active_team == Some(team)
}

impl Interaction {
    pub(super) fn may_act(&self) -> bool {
        let team = self.show.viewer().team;
        team.is_none_or(|team| may_act_in(&self.show.live(), team))
    }

    pub(super) fn action_of(&self, player: domain::ids::PlayerId) -> Option<Action> {
        let game = self.show.live();
        game.active_as(player).and_then(|active| active.action)
    }
}
