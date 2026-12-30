use crate::{
    game::Match,
    ids::{PlayerId, TeamId},
    state::turn::{Active, BallId, Spend},
    variants::Format,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Targeted {
    Blitz,
    Foul,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Counted {
    Pass,
    Handoff,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Declaration {
    Blitz(TeamId),
    Foul(TeamId),
    Pass,
    Handoff,
}

#[derive(Clone, Copy, Debug)]
pub struct BallMovedArgs<'a> {
    pub ledger: &'a Spend,
    pub kind: Counted,
    pub ball: BallId,
}

#[must_use]
pub fn fresh_spend() -> Spend {
    Spend::default()
}

#[must_use]
pub fn may_spend(format: &Format, ledger: &Spend, declaration: Declaration) -> bool {
    match declaration {
        Declaration::Blitz(against) => !ledger.blitzed.contains(&against),
        Declaration::Foul(against) => !ledger.fouled.contains(&against),
        Declaration::Pass => ledger.passes < format.rules.format.ball_count,
        Declaration::Handoff => ledger.hand_offs < format.rules.format.ball_count,
    }
}

pub fn open_targets<'a>(
    ledger: &'a Spend,
    rivals: &'a [TeamId],
    kind: Targeted,
) -> impl Iterator<Item = TeamId> + 'a {
    let spent = match kind {
        Targeted::Blitz => &ledger.blitzed,
        Targeted::Foul => &ledger.fouled,
    };
    rivals
        .iter()
        .copied()
        .filter(|rival| !spent.contains(rival))
}

#[must_use]
pub fn spend(ledger: &Spend, declaration: Declaration) -> Spend {
    let mut spent = ledger.clone();
    match declaration {
        Declaration::Blitz(against) => spent.blitzed.push(against),
        Declaration::Foul(against) => spent.fouled.push(against),
        Declaration::Pass => spent.passes = spent.passes.saturating_add(1),
        Declaration::Handoff => spent.hand_offs = spent.hand_offs.saturating_add(1),
    }
    spent
}

#[must_use]
pub fn ball_moved(format: &Format, args: BallMovedArgs) -> bool {
    let BallMovedArgs { ledger, kind, ball } = args;
    let is_passed = ledger.passed_balls.contains(&ball);
    let is_handed_off = ledger.handed_off_balls.contains(&ball);
    if format.rules.format.ball_count > 1 {
        return is_passed || is_handed_off;
    }
    match kind {
        Counted::Pass => is_passed,
        Counted::Handoff => is_handed_off,
    }
}

#[must_use]
pub fn move_ball(ledger: &Spend, kind: Counted, ball: BallId) -> Spend {
    let mut moved = ledger.clone();
    match kind {
        Counted::Pass => moved.passed_balls.push(ball),
        Counted::Handoff => moved.handed_off_balls.push(ball),
    }
    moved
}

#[must_use]
pub fn throw_player(ledger: &Spend, player: PlayerId) -> Spend {
    let mut thrown = ledger.clone();
    thrown.thrown.push(player);
    thrown
}

#[must_use]
pub fn outside_target(active: Option<&Active>, team: TeamId) -> bool {
    active
        .and_then(|active| active.against)
        .is_some_and(|against| against != team)
}

#[must_use]
pub fn target_of(m: &Match, mover_team: TeamId, against: Option<TeamId>) -> Option<TeamId> {
    if against.is_some() {
        return against;
    }
    let mut rivals = m.team_ids().filter(|team| *team != mover_team);
    let only = rivals.next();
    if rivals.next().is_some() { None } else { only }
}
