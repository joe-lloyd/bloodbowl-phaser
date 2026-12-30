use crate::{
    game::Match,
    ids::{PlayerId, TeamId},
    state::questions::{ChoiceStage, Pending},
};

#[must_use]
pub fn decision_owner(m: &Match, pending: &Pending) -> Option<TeamId> {
    let team_of = |player: PlayerId| m.find(player).map(|player| player.team);
    match pending {
        Pending::BlockDice(asked) if asked.stage == Some(ChoiceStage::AttackerReroll) => {
            team_of(asked.attacker)
        }
        Pending::BlockDice(asked) => Some(asked.chooser),
        Pending::PushDirection(asked) => asked.chooser.or_else(|| team_of(asked.attacker)),
        Pending::FollowUp(asked) => team_of(asked.attacker),
        Pending::Touchback(asked) => Some(asked.team),
        Pending::Reroll(asked) => Some(asked.chooser),
        Pending::Reaction(asked) => Some(asked.chooser),
        Pending::Bite(asked) => Some(asked.chooser),
        Pending::Interception(asked) => Some(asked.chooser),
        Pending::Apothecary(asked) => Some(asked.chooser),
        Pending::Inducement(asked) => Some(asked.chooser),
        Pending::FoulAssists(asked) => Some(asked.chooser),
        Pending::ReserveMove(asked) => Some(asked.chooser),
        Pending::CrossAssist(asked) => Some(asked.chooser),
        Pending::KickoffEvent(asked) => Some(asked.chooser),
    }
}
