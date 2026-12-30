use alloc::rc::Rc;

use domain::{
    commands::Command,
    ids::PlayerId,
    skill::Skill,
    square::Square,
    state::{
        questions::{FollowUpPending, Pending, RerollQuestion, RerollSource, RollKind},
        words::Stat,
    },
};

use crate::{
    action_choices::{foul_assist_choice, interception_choice},
    activations::Activation,
    block_choices::{block_dice_choice, push_choice},
    board::{Board, FieldPlayer, carried_by, carrier_of, focus_ball, to_goal, to_goal_of},
    candidates::Candidate,
    deathbowl_choices::{cross_assist_choice, reserve_choice},
    decision_picks::{best, first},
    feeding::has_bite_support,
    healing_choices::apothecary_choice,
    inducement_choices::inducement_choice,
    player_worth::Valuer,
    pricing::{Asked, Pricing, turn_pricing},
    skill_reactions::skill_reaction_choice,
    weights::Weights,
};

const UNRELIABLE: [Skill; 6] = [
    Skill::AnimalSavagery,
    Skill::BoneHead,
    Skill::ReallyStupid,
    Skill::TakeRoot,
    Skill::UnchannelledFury,
    Skill::Loner,
];
const UNSURE: i32 = 30;

fn is_hungry(board: &Board) -> bool {
    board
        .game
        .active
        .as_ref()
        .is_some_and(|active| active.bloodlust_unsated == Some(true))
}

fn keeps_food(board: &Board, attacker: &FieldPlayer) -> bool {
    is_hungry(board) && has_bite_support(board, attacker, attacker.at)
}

fn carrier_follows(board: &Board, attacker: &FieldPlayer, to: Square) -> bool {
    if to_goal_of(board, to, attacker.team) != 0 {
        return false;
    }
    let is_active = board
        .game
        .active
        .as_ref()
        .is_some_and(|active| active.player == attacker.id);
    !is_active || !is_hungry(board) || has_bite_support(board, attacker, to)
}

fn is_corner(board: &Board, attacker: &FieldPlayer) -> bool {
    carrier_of(board).is_some_and(|carrier| {
        carrier.team == board.us && carrier.id != attacker.id && carrier.at.is_beside(attacker.at)
    })
}

fn does_follow(board: &Board, pending: &FollowUpPending) -> bool {
    let Some(attacker) = board.find(pending.attacker) else {
        return true;
    };
    if carried_by(board, attacker.id).is_some() {
        return carrier_follows(board, attacker, pending.target);
    }
    !is_corner(board, attacker) && !keeps_food(board, attacker)
}

fn follow_up_choice(asked: Asked, pending: &FollowUpPending) -> Option<usize> {
    let does_follow = does_follow(asked.board, pending);
    first(
        asked.candidates,
        |command| matches!(command, Command::ChooseFollowUp(answer) if answer.follow_up == does_follow),
    )
}

fn touchback_worth(board: &Board, player: PlayerId) -> Option<f64> {
    let player = board.game.find(player)?;
    let at = player.at?;
    let unsure = if UNRELIABLE.iter().any(|skill| player.has(*skill)) {
        UNSURE
    } else {
        0
    };
    let (pace, hands) = (player.stats.get(Stat::Ma), player.stats.get(Stat::Ag));
    let known = pace - hands * 2 - board.marks_at(at) * 10 - unsure;
    Some(f64::from(known) - f64::from(to_goal(board, at)) * 0.1)
}

fn touchback_choice(asked: Asked) -> Option<usize> {
    best(asked.candidates, |command| {
        let Command::Touchback(given) = command else {
            return None;
        };
        touchback_worth(asked.board, given.player)
    })
}

fn is_free(source: Option<RerollSource>) -> bool {
    source != Some(RerollSource::Team)
}

fn reroll_choice(asked: Asked, pending: &RerollQuestion) -> Option<usize> {
    let candidates = asked.candidates;
    if asked.price.is_some() && pending.roll_kind == RollKind::Gaze {
        return first(
            candidates,
            |command| matches!(command, Command::UseReroll(answer) if !answer.accept),
        );
    }
    first(
        candidates,
        |command| matches!(command, Command::UseReroll(answer) if answer.accept && is_free(answer.source)),
    )
    .or_else(|| first(candidates, |command| matches!(command, Command::UseReroll(answer) if answer.accept)))
}

fn bitten(command: &Command) -> Option<PlayerId> {
    if let Command::ChooseBiteTarget(bite) = command {
        bite.player
    } else {
        None
    }
}

fn bite_choice(asked: Asked) -> Option<usize> {
    let Asked {
        board, candidates, ..
    } = asked;
    let is_spare = |player| carried_by(board, player).is_none();
    first(candidates, |command| bitten(command).is_some_and(is_spare))
        .or_else(|| first(candidates, |command| bitten(command).is_some()))
}

fn fighters(pending: &Pending) -> Option<[PlayerId; 2]> {
    if let Pending::BlockDice(asked) = pending {
        return Some([asked.attacker, asked.defender]);
    }
    if let Pending::PushDirection(asked) = pending {
        return Some([asked.attacker, asked.defender]);
    }
    if let Pending::CrossAssist(asked) = pending {
        Some([asked.attacker, asked.defender])
    } else {
        None
    }
}

const fn subject(pending: &Pending) -> Option<PlayerId> {
    match pending {
        Pending::FollowUp(asked) => Some(asked.attacker),
        Pending::Reroll(asked) => Some(asked.player),
        Pending::Reaction(asked) => Some(asked.player),
        Pending::Bite(asked) => Some(asked.player),
        Pending::Apothecary(asked) => Some(asked.player),
        Pending::FoulAssists(asked) => Some(asked.player),
        Pending::BlockDice(_)
        | Pending::PushDirection(_)
        | Pending::CrossAssist(_)
        | Pending::Interception(_)
        | Pending::Inducement(_)
        | Pending::ReserveMove(_)
        | Pending::KickoffEvent(_)
        | Pending::Touchback(_) => None,
    }
}

fn decision_board<'a>(board: &Rc<Board<'a>>, pending: &Pending) -> Rc<Board<'a>> {
    if board.balls.is_single() {
        return Rc::clone(board);
    }
    let active = board.game.active.as_ref().map(|active| active.player);
    let (fighters, subject) = (fighters(pending), subject(pending));
    let is_involved = |player: PlayerId| {
        [active, subject].contains(&Some(player))
            || fighters.is_some_and(|fighters| fighters.contains(&player))
    };
    let held = board.balls.iter().find(|ball| {
        ball.carrier()
            .is_some_and(|carrier| is_involved(carrier.id))
    });
    held.map_or_else(|| Rc::clone(board), |held| focus_ball(board, held.id()))
}

#[derive(Clone, Copy)]
pub struct DecideArgs<'b, 'a> {
    pub board: &'b Rc<Board<'a>>,
    pub w: &'b Rc<Weights>,
    pub pending: &'b Pending,
    pub candidates: &'b [Candidate],
    pub skill_plans: bool,
    pub planned: Option<&'b Activation>,
}

fn other_decision(args: DecideArgs) -> Option<usize> {
    let DecideArgs {
        board,
        w,
        pending,
        candidates,
        ..
    } = args;
    let valuer = Valuer { board, w };
    match pending {
        Pending::Interception(pending) => interception_choice(valuer, pending, candidates),
        Pending::FoulAssists(pending) => {
            foul_assist_choice(&turn_pricing(board, w), pending, candidates)
        }
        Pending::Apothecary(pending) => apothecary_choice(valuer, pending, candidates),
        Pending::Inducement(pending) => inducement_choice((board, w), pending, candidates),
        Pending::ReserveMove(pending) => reserve_choice(board, pending, candidates),
        Pending::CrossAssist(pending) => cross_assist_choice(board, pending, candidates),
        Pending::KickoffEvent(_)
        | Pending::BlockDice(_)
        | Pending::Reroll(_)
        | Pending::PushDirection(_)
        | Pending::FollowUp(_)
        | Pending::Touchback(_)
        | Pending::Bite(_)
        | Pending::Reaction(_) => None,
    }
}

#[must_use]
pub fn decide(args: DecideArgs) -> Option<usize> {
    let DecideArgs {
        w,
        pending,
        candidates,
        planned,
        ..
    } = args;
    let board = &decision_board(args.board, pending);
    let pricing = Pricing::of(board, w);
    let asked = Asked {
        board,
        candidates,
        price: args.skill_plans.then_some(&pricing),
    };
    match pending {
        Pending::BlockDice(pending) => block_dice_choice(asked, pending),
        Pending::Reroll(pending) => reroll_choice(asked, pending),
        Pending::PushDirection(pending) => push_choice(asked, pending),
        Pending::FollowUp(pending) => follow_up_choice(asked, pending),
        Pending::Touchback(_) => touchback_choice(asked),
        Pending::Bite(_) => bite_choice(asked),
        Pending::Reaction(pending) => skill_reaction_choice(asked, pending, planned),
        Pending::Interception(_)
        | Pending::FoulAssists(_)
        | Pending::Apothecary(_)
        | Pending::Inducement(_)
        | Pending::ReserveMove(_)
        | Pending::CrossAssist(_)
        | Pending::KickoffEvent(_) => other_decision(DecideArgs { board, ..args }),
    }
}
