use alloc::{borrow::ToOwned as _, format, string::String, vec::Vec};

use domain::{
    commands::{Command, DeclareAction, MoveStep, Pass, SpecialAction, ThrowTeammate},
    ids::PlayerId,
    square::Square,
    state::words::{Status, TeamMateMode},
};

use crate::{
    activation::Throw,
    activations::{Activation, Intent, Role, aims_at},
    available::ListedActions,
    board::FieldPlayer,
    bomb_activations::bomb_step,
    candidates::{Candidate, CandidateKind},
    chance::{RollKind, RollTarget},
    replacement_activations::{declared_replacement, is_replacement_step, replacement_note},
    routes::Route,
};

const fn roll_name(kind: RollKind) -> &'static str {
    match kind {
        RollKind::Dodge => "Dodge",
        RollKind::Jump => "Jump",
        RollKind::Rush => "Rush",
        RollKind::Barricade => "Reckless crossing",
        RollKind::Pickup => "Pick up",
        RollKind::Secure => "Secure the Ball",
        RollKind::Catch => "Catch",
        RollKind::Pass => "Pass",
        RollKind::Throw => "Throw Team-mate",
        RollKind::Landing => "Landing",
    }
}

const fn role_name(role: Role) -> &'static str {
    match role {
        Role::Cage => "cage",
        Role::Receiver => "receiver",
        Role::Mark => "mark",
        Role::Screen => "screen",
        Role::Chase => "chase",
        Role::Stall => "stall",
        Role::Safety => "safety",
        Role::Feed => "feed",
        Role::Throw => "throw",
        Role::Park => "park",
        Role::Flank => "flank",
        Role::Deep => "deep",
        Role::Steady => "steady",
    }
}

fn launch_note(launch: &Throw) -> String {
    let verb = match launch.mode {
        TeamMateMode::Kick => "kicks",
        TeamMateMode::Throw => "throws",
    };
    format!(
        "{verb} {}",
        if launch.carrying {
            "the ball carrier"
        } else {
            "a team-mate"
        }
    )
}

fn deed_note(plan: &Activation) -> String {
    let fixed = match &plan.intent {
        Intent::Score { .. } => "runs in to score",
        Intent::Carrier { .. } => "moves the ball carrier",
        Intent::Pickup { .. } => "goes for the ball",
        Intent::SecureBall { .. } => "secures the ball",
        Intent::Gaze { .. } => "uses Hypnotic Gaze",
        Intent::MultipleBlock { .. } => "blocks two opponents",
        Intent::Handoff { .. } => "hands off",
        Intent::Pass {
            hail_mary: true, ..
        } => "throws a Hail Mary Pass",
        Intent::Pass { .. } => "throws a pass",
        Intent::ThrowTeammate(launch) => return launch_note(launch),
        Intent::Block { .. } => "blocks",
        Intent::Foul { .. } => "fouls",
        Intent::Blitz { .. } => "blitzes",
        Intent::Replacement { .. } => return replacement_note(plan),
        Intent::Reposition { role, .. } => return format!("moves to {}", role_name(*role)),
        Intent::Punt { .. } => "punts",
        Intent::BallAndChain { .. } => "swings the ball and chain",
        Intent::Fumblerooski { .. } => "leaves the ball for a team-mate",
        Intent::Bomb { .. } => "throws a bomb",
        Intent::StandUp => "stands up",
    };
    fixed.to_owned()
}

#[must_use]
pub fn note_for(plan: &Activation) -> String {
    let deed = deed_note(plan);
    if plan.rolls.is_empty() {
        return deed;
    }
    let label = |roll: &RollTarget| format!("{}: {}+", roll_name(roll.kind), roll.target);
    let rolls: Vec<String> = plan.rolls.iter().map(label).collect();
    format!("{deed} ({})", rolls.join(", "))
}

const fn declared(candidate: &Candidate) -> Option<&DeclareAction> {
    if let Command::DeclareAction(declared) = &candidate.command {
        Some(declared)
    } else {
        None
    }
}

#[must_use]
pub fn available_actions(candidates: &[Candidate]) -> ListedActions {
    let mut listed = ListedActions::default();
    for declared in candidates.iter().filter_map(declared) {
        listed.add(declared.player, declared.action);
    }
    listed
}

#[must_use]
pub fn declaration_index(candidates: &[Candidate], plan: &Activation) -> Option<usize> {
    let replacement = declared_replacement(plan);
    candidates.iter().position(|candidate| {
        declared(candidate).is_some_and(|declared| {
            declared.player == plan.player.id
                && declared.action == plan.action
                && declared.block_replacement == replacement
                && aims_at(declared.against, plan)
        })
    })
}

#[must_use]
pub fn place_of_kind(candidates: &[Candidate], kind: CandidateKind) -> Option<usize> {
    candidates
        .iter()
        .position(|candidate| candidate.kind == kind)
}

fn place_of(candidates: &[Candidate], test: impl Fn(&Command) -> bool) -> Option<usize> {
    candidates
        .iter()
        .position(|candidate| test(&candidate.command))
}

fn movement_step(candidates: &[Candidate], player: PlayerId, next: Square) -> Option<usize> {
    let is_next = |only: &[MoveStep]| matches!(only, [to] if Square::of(to.x, to.y) == next);
    place_of(candidates, |command| {
        if let Command::Move(step) = command {
            return step.player == player && is_next(&step.path);
        }
        matches!(command, Command::Jump(jump) if jump.player == player && Square::of(jump.x, jump.y) == next)
    })
}

fn stand_up_step(candidates: &[Candidate], player: PlayerId) -> Option<usize> {
    place_of(
        candidates,
        |command| matches!(command, Command::StandUp(rising) if rising.player == player),
    )
}

fn targeted_step(
    candidates: &[Candidate],
    plan: &Activation,
    target: &FieldPlayer,
) -> Option<usize> {
    let player = plan.player.id;
    let rising = if plan.player.is(Status::Prone) {
        stand_up_step(candidates, player)
    } else {
        None
    };
    if rising.is_some() {
        return rising;
    }
    let pair = (player, target.id);
    place_of(candidates, |command| {
        if matches!(plan.intent, Intent::Block { .. } | Intent::Blitz { .. }) {
            return matches!(command, Command::Block(block) if (block.attacker, block.defender) == pair);
        }
        if matches!(plan.intent, Intent::Gaze { .. }) {
            let is_gaze = |action| action == SpecialAction::Gaze;
            return matches!(command, Command::SpecialAction(gaze) if is_gaze(gaze.action) && (gaze.attacker, gaze.defender) == pair);
        }
        if matches!(plan.intent, Intent::Replacement { .. }) {
            return is_replacement_step(command, player, &plan.intent);
        }
        matches!(command, Command::Foul(foul) if foul.player == player && Square::of(foul.x, foul.y) == target.at)
    })
}

fn handoff_step(candidates: &[Candidate], player: PlayerId, to: PlayerId) -> Option<usize> {
    place_of(
        candidates,
        |command| matches!(command, Command::Handoff(given) if given.player == player && given.target == to),
    )
}

fn pass_step(candidates: &[Candidate], wanted: &Pass) -> Option<usize> {
    let is_wanted = |pass: &Pass| {
        pass.player == wanted.player
            && (pass.x, pass.y) == (wanted.x, wanted.y)
            && pass.hail_mary.unwrap_or(false) == wanted.hail_mary.unwrap_or(false)
    };
    place_of(
        candidates,
        |command| matches!(command, Command::Pass(pass) if is_wanted(pass)),
    )
}

fn multiple_block_step(
    candidates: &[Candidate],
    player: PlayerId,
    targets: [PlayerId; 2],
) -> Option<usize> {
    let [first, second] = targets;
    place_of(candidates, |command| {
        let Command::MultipleBlock(block) = command else {
            return false;
        };
        let defenders = [block.defender1, block.defender2];
        block.attacker == player && (defenders == targets || defenders == [second, first])
    })
}

fn thrown_step(candidates: &[Candidate], thrower: PlayerId, launch: &Throw) -> Option<usize> {
    let wanted = ThrowTeammate {
        thrower,
        teammate: launch.mate.id,
        x: launch.aim.column(),
        y: launch.aim.row(),
        mode: Some(launch.mode),
        swoop_facing: launch.swoop,
    };
    place_of(
        candidates,
        |command| matches!(command, Command::ThrowTeammate(thrown) if *thrown == wanted),
    )
}

fn punt_step(candidates: &[Candidate], player: PlayerId, aim: Square) -> Option<usize> {
    place_of(
        candidates,
        |command| matches!(command, Command::Punt(punt) if punt.player == player && Square::of(punt.x, punt.y) == aim),
    )
}

fn swing_step(candidates: &[Candidate], player: PlayerId, aim: Square) -> Option<usize> {
    place_of(
        candidates,
        |command| matches!(command, Command::BallAndChain(swing) if swing.player == player && Square::of(swing.x, swing.y) == aim),
    )
}

fn drop_step(candidates: &[Candidate], player: PlayerId, aim: Square) -> Option<usize> {
    place_of(
        candidates,
        |command| matches!(command, Command::Fumblerooski(drop) if drop.player == player && Square::of(drop.x, drop.y) == aim),
    )
}

#[must_use]
pub fn next_step(candidates: &[Candidate], plan: &Activation) -> Option<usize> {
    let player = plan.player.id;
    if let Some(next) = plan.intent.route().and_then(Route::first_step) {
        return movement_step(candidates, player, next);
    }
    if let Some(target) = plan.intent.target() {
        return targeted_step(candidates, plan, target);
    }
    match &plan.intent {
        Intent::Handoff { to, .. } => handoff_step(candidates, player, to.id),
        Intent::Pass { to, hail_mary, .. } => {
            let wanted = Pass {
                player,
                x: to.at.column(),
                y: to.at.row(),
                hail_mary: Some(*hail_mary),
            };
            pass_step(candidates, &wanted)
        }
        Intent::MultipleBlock {
            targets: [one, other],
        } => multiple_block_step(candidates, player, [one.id, other.id]),
        Intent::ThrowTeammate(launch) => thrown_step(candidates, player, launch),
        Intent::Punt { aim, .. } => punt_step(candidates, player, *aim),
        Intent::BallAndChain { aim } => swing_step(candidates, player, *aim),
        Intent::Fumblerooski { aim, .. } => drop_step(candidates, player, *aim),
        Intent::Bomb { aim } => bomb_step(candidates, player, *aim),
        Intent::StandUp => stand_up_step(candidates, player),
        Intent::Score { .. }
        | Intent::Carrier { .. }
        | Intent::Pickup { .. }
        | Intent::SecureBall { .. }
        | Intent::Gaze { .. }
        | Intent::Block { .. }
        | Intent::Foul { .. }
        | Intent::Blitz { .. }
        | Intent::Replacement { .. }
        | Intent::Reposition { .. } => None,
    }
}
