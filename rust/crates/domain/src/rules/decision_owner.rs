use crate::{
    game::Match,
    ids::{PlayerId, TeamId},
    state::questions::{
        ApothecaryQuestion, BiteQuestion, ChoiceStage, CrossAssistQuestion, FoulAssistsQuestion,
        InducementQuestion, InterceptionQuestion, KickoffEventPending, Pending, ReactionQuestion,
        RerollQuestion, ReserveMoveQuestion,
    },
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
        Pending::Reroll(RerollQuestion { chooser, .. })
        | Pending::Reaction(ReactionQuestion { chooser, .. })
        | Pending::Bite(BiteQuestion { chooser, .. })
        | Pending::Interception(InterceptionQuestion { chooser, .. })
        | Pending::Apothecary(ApothecaryQuestion { chooser, .. })
        | Pending::Inducement(InducementQuestion { chooser, .. })
        | Pending::FoulAssists(FoulAssistsQuestion { chooser, .. })
        | Pending::ReserveMove(ReserveMoveQuestion { chooser, .. })
        | Pending::CrossAssist(CrossAssistQuestion { chooser, .. })
        | Pending::KickoffEvent(KickoffEventPending { chooser, .. }) => Some(*chooser),
    }
}
