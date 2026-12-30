use crate::{
    events::{Event, InjuryResult, InjuryRolled, PassAction, PointsAwarded, PointsReason},
    game::{Flow, Match},
    ids::PlayerId,
};

#[must_use]
pub const fn points_for(reason: PointsReason) -> i32 {
    match reason {
        PointsReason::Touchdown => 10,
        PointsReason::Interception | PointsReason::Casualty => 5,
        PointsReason::Completion | PointsReason::Ko | PointsReason::CrowdSurf => 2,
        PointsReason::PickUp | PointsReason::HandOff | PointsReason::Stun => 1,
    }
}

pub fn award_points(m: &mut Match, player: PlayerId, reason: PointsReason) -> Flow {
    let team = m.player(player)?.team;
    let points = points_for(reason);
    let ledger = m.points.get_or_insert_default();
    ledger.add(team, points);
    let total = ledger.count(team);
    m.emit(Event::PointsAwarded(PointsAwarded {
        team,
        player,
        reason,
        points,
        total,
    }))
}

fn contact_reason(injury: &InjuryRolled) -> PointsReason {
    match injury.result {
        InjuryResult::Stunned if injury.stunned_to_reserves == Some(true) => {
            PointsReason::CrowdSurf
        }
        InjuryResult::Stunned => PointsReason::Stun,
        InjuryResult::Ko => PointsReason::Ko,
        InjuryResult::BadlyHurt | InjuryResult::SeriouslyHurt | InjuryResult::Dead => {
            PointsReason::Casualty
        }
    }
}

fn rival_causer(m: &Match, injury: &InjuryRolled) -> Option<PlayerId> {
    let causer = m.find(injury.causer?)?;
    let victim = m.find(injury.player)?;
    (causer.team != victim.team).then_some(causer.id)
}

fn earned_by(m: &Match, event: &Event) -> Option<(PlayerId, PointsReason)> {
    if let Event::BallPickup(pickup) = event {
        return pickup
            .success
            .then_some((pickup.player, PointsReason::PickUp));
    }
    if let Event::PassCompleted(pass) = event {
        let is_handoff = pass.action == PassAction::Handoff;
        return Some((
            pass.player,
            if is_handoff {
                PointsReason::HandOff
            } else {
                PointsReason::Completion
            },
        ));
    }
    if let Event::PassIntercepted(pass) = event {
        return Some((pass.interceptor, PointsReason::Interception));
    }
    if let Event::InjuryRolled(injury) = event {
        return rival_causer(m, injury).map(|causer| (causer, contact_reason(injury)));
    }
    None
}

pub fn bind_points(m: &mut Match, event: &Event) -> Flow {
    match earned_by(m, event) {
        Some((player, reason)) => award_points(m, player, reason),
        None => Ok(()),
    }
}
