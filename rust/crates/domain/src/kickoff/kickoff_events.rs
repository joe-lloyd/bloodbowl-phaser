use alloc::{format, string::String};

use crate::{
    game::{Flow, fault},
    ids::TeamId,
    skill::Skill,
    square::Square,
    state::{
        kick::{KickoffEvent, KickoffOutcome},
        player::Player,
        words::Status,
    },
};

pub(crate) const KICKOFF_TABLE_ROLL: &str = "Kickoff Event";

pub(crate) static KICKOFF_EVENT_MEANING: [(KickoffEvent, &str); 11] = [
    (
        KickoffEvent::GetTheRef,
        "Each team gains one Bribe, usable until the end of the match.",
    ),
    (
        KickoffEvent::TimeOut,
        "If the kicking team's marker is on turn 5 or 6, both markers move back one space; otherwise both move forward one.",
    ),
    (
        KickoffEvent::AlertDefence,
        "The kicking coach may move up to D3+1 of their Open players one square each in any direction, even into No Man's Land.",
    ),
    (
        KickoffEvent::HighKick,
        "If the ball will land between the receiving End Zone and Line of Scrimmage, one Open receiving player may be placed in that square. Not in No Man's Land.",
    ),
    (
        KickoffEvent::CheeringFans,
        "D6 + Cheerleaders per coach; the winner (or both on a tie) gets an extra Offensive Assist on the first Block of their next turn.",
    ),
    (
        KickoffEvent::BrilliantCoaching,
        "D6 + Assistant Coaches per coach; the winner (or both on a tie) gains one free team re-roll for this drive.",
    ),
    (
        KickoffEvent::ChangingWeather,
        "Re-roll the weather; on Perfect Conditions the ball Scatters (3) in the air before landing.",
    ),
    (
        KickoffEvent::QuickSnap,
        "The receiving coach may move up to D3+1 of their Open players one square each, with no dodge and no activation used.",
    ),
    (
        KickoffEvent::Charge,
        "The kicking coach may give up to D3+1 Open players a free activation (Move; one Blitz, one Throw Team-mate and one Kick Team-mate across the sequence). Ends if anyone goes down.",
    ),
    (
        KickoffEvent::DodgySnack,
        "D6 per coach; the lowest (or both on a tie) has a random player on the pitch suffer -1 MA/-1 AV for the drive — or lose them to the Reserves on a 1.",
    ),
    (
        KickoffEvent::PitchInvasion,
        "D6 + Fan Factor per coach; the lowest (or both on a tie) has a random player on the pitch Placed Prone and Stunned.",
    ),
];

const KICKING_TEAM_STEPS: [KickoffEvent; 4] = [
    KickoffEvent::AlertDefence,
    KickoffEvent::Charge,
    KickoffEvent::Blitz,
    KickoffEvent::QuickAttack,
];

fn is_kicking_team_step(event: KickoffEvent) -> bool {
    KICKING_TEAM_STEPS.contains(&event)
}

const RECEIVING_TEAM_STEPS: [KickoffEvent; 3] = [
    KickoffEvent::HighKick,
    KickoffEvent::QuickSnap,
    KickoffEvent::GetReadyLads,
];

fn is_receiving_team_step(event: KickoffEvent) -> bool {
    RECEIVING_TEAM_STEPS.contains(&event)
}

#[must_use]
pub fn is_interactive_kickoff_event(event: KickoffEvent) -> bool {
    is_kicking_team_step(event) || is_receiving_team_step(event)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Sides {
    pub kicking: TeamId,
    pub receiving: TeamId,
}

impl Sides {
    #[must_use]
    pub const fn both(self) -> [TeamId; 2] {
        [self.kicking, self.receiving]
    }
}

pub fn kickoff_event_owner(event: KickoffEvent, sides: Sides) -> Flow<TeamId> {
    if is_kicking_team_step(event) {
        return Ok(sides.kicking);
    }
    if is_receiving_team_step(event) {
        return Ok(sides.receiving);
    }
    fault(format!("{event} is not an interactive kickoff event"))
}

pub(crate) fn grant_effect(outcome: &mut KickoffOutcome, team: TeamId, effect: impl Into<String>) {
    if let Some(effects) = outcome.per_team.or_default(team) {
        effects.push(effect.into());
    }
}

fn is_beside(opponent: &Player, square: Square) -> bool {
    opponent.is(Status::Active) && opponent.at.is_some_and(|at| at.is_beside(square))
}

fn is_open_kickoff_player(player: &Player, opponents: &[&Player]) -> bool {
    player.at.is_some_and(|square| {
        player.is(Status::Active) && !opponents.iter().any(|opponent| is_beside(opponent, square))
    })
}

const ACTION_PICKS: [KickoffEvent; 3] = [
    KickoffEvent::Charge,
    KickoffEvent::Blitz,
    KickoffEvent::QuickAttack,
];

fn is_action_pick(event: KickoffEvent) -> bool {
    ACTION_PICKS.contains(&event)
}

#[must_use]
pub fn is_pickable_kickoff_player(
    event: KickoffEvent,
    player: &Player,
    opponents: &[&Player],
) -> bool {
    if is_action_pick(event) && player.has(Skill::BallAndChain) {
        return false;
    }
    if event == KickoffEvent::QuickAttack {
        return player.is(Status::Active) && player.at.is_some();
    }
    is_open_kickoff_player(player, opponents)
}
