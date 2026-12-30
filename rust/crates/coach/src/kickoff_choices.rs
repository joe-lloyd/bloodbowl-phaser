use alloc::{boxed::Box, format, rc::Rc, string::String, vec::Vec};
use core::cmp::Ordering;

use domain::{
    commands::Command,
    ids::PlayerId,
    kickoff::{kickoff_events::is_pickable_kickoff_player, kickoff_turn::kickoff_turn_play},
    square::Square,
    state::{
        kick::{KickoffPlay, KickoffTurn},
        player::Player,
        questions::KickoffEventPending,
        turn::Active,
        words::Action,
    },
};

use crate::{
    activations::{Activation, Intent, Role},
    available::ListedActions,
    board::{Board, FieldPlayer, distance, middle_row, to_goal},
    candidates::Candidate,
    coach_choice::CoachChoice,
    decision_picks::first,
    kickoff_ground::{
        KickoffGround, KickoffGroundArgs, catch_chance, kickoff_ground, team_squares,
    },
    kickoff_plans::{PlanArgs, alone_value, player_plans, team_plans},
    kickoff_steps::{KickoffStep, best_kickoff_step, kickoff_steps, step_index},
    weights::Weights,
};

const KICKOFF_ACTIONS: [Action; 2] = [Action::Move, Action::Blitz];
const UNDER_THE_BALL: &str = "waits under the ball";
const CROWD_REACH: i32 = 2;

struct Pick {
    player: PlayerId,
    what: &'static str,
}

#[derive(Clone, Copy)]
pub struct PickArgs<'b, 'a> {
    pub board: &'b Board<'a>,
    pub w: &'b Rc<Weights>,
    pub pending: &'b KickoffEventPending,
}

fn kickoff_note(ground: &KickoffGround, plan: &Activation) -> &'static str {
    if matches!(plan.intent, Intent::Blitz { .. }) {
        return "blitzes";
    }
    if matches!(plan.intent, Intent::Block { .. }) {
        return "blocks";
    }
    let Intent::Reposition { role, route, .. } = &plan.intent else {
        return "moves";
    };
    if *role == Role::Mark {
        return "marks a likely receiver";
    }
    if ground.landing == Some(route.to) {
        "gets under the ball"
    } else {
        "closes on the ball"
    }
}

fn high_kick_pick(ground: &KickoffGround, able: &[&FieldPlayer]) -> Option<Pick> {
    let landing = ground.landing?;
    let rated = able
        .iter()
        .map(|player| (*player, catch_chance(ground, player, landing)));
    let away = |player: &FieldPlayer| distance(player.at, landing);
    let (best, _) =
        rated
            .filter(|(_, chance)| *chance > 0.0)
            .min_by(|(a, a_chance), (b, b_chance)| {
                let by_chance = b_chance.partial_cmp(a_chance).unwrap_or(Ordering::Equal);
                by_chance.then_with(|| away(a).cmp(&away(b)))
            })?;
    Some(Pick {
        player: best.id,
        what: UNDER_THE_BALL,
    })
}

fn best_steps(ground: &KickoffGround, able: &[&FieldPlayer], limit: usize) -> Vec<KickoffStep> {
    let steps: Vec<Vec<KickoffStep>> = able
        .iter()
        .map(|player| kickoff_steps(ground, player))
        .collect();
    let mut chosen: Vec<KickoffStep> = Vec::new();
    while chosen.len() < limit {
        let is_open = |at: Square| chosen.iter().all(|taken| taken.at != at);
        let is_waiting = |steps: &&Vec<KickoffStep>| {
            steps
                .first()
                .is_some_and(|step| chosen.iter().all(|taken| taken.player.id != step.player.id))
        };
        let own = steps
            .iter()
            .filter(is_waiting)
            .filter_map(|steps| best_kickoff_step(steps, is_open));
        let Some(best) = own
            .reduce(|best, step| if step.value > best.value { step } else { best })
            .cloned()
        else {
            break;
        };
        chosen.push(best);
    }
    chosen
}

fn count_of(limit: i32) -> usize {
    usize::try_from(limit).unwrap_or(0)
}

fn listed(able: &[&FieldPlayer], actions: &[Action]) -> ListedActions {
    able.iter()
        .map(|player| (player.id, actions.to_vec()))
        .collect()
}

fn wanted_picks(args: PickArgs) -> Vec<Pick> {
    let PickArgs { board, w, pending } = args;
    let theirs: Vec<&Player> = board.theirs().iter().map(|rival| &**rival).collect();
    let is_able =
        |player: &&FieldPlayer| is_pickable_kickoff_player(pending.event, player, &theirs);
    let able: Vec<&FieldPlayer> = board.ours().iter().filter(is_able).collect();
    let limit = pending.selection_limit;
    let play = kickoff_turn_play(pending.event);
    let actions: &[Action] = match &play {
        Some(KickoffPlay::Actions(play)) => &play.actions,
        Some(KickoffPlay::OneSquare(_)) | None => &[],
    };
    let ground = kickoff_ground(KickoffGroundArgs {
        board,
        w,
        available: listed(&able, actions),
        limit: Some(limit),
    });
    match play {
        None => high_kick_pick(&ground, &able).into_iter().collect(),
        Some(KickoffPlay::OneSquare(_)) => {
            let steps = best_steps(&ground, &able, count_of(limit)).into_iter();
            steps
                .map(|step| Pick {
                    player: step.player.id,
                    what: step.what,
                })
                .collect()
        }
        Some(KickoffPlay::Actions(_)) => {
            let plans = team_plans(&ground, limit).into_iter();
            plans
                .map(|plan| Pick {
                    player: plan.player.id,
                    what: kickoff_note(&ground, &plan),
                })
                .collect()
        }
    }
}

fn noted(index: usize, note: String) -> CoachChoice {
    CoachChoice {
        index,
        note: Some(note),
        ..CoachChoice::default()
    }
}

#[must_use]
pub fn kickoff_pick(args: PickArgs, candidates: &[Candidate]) -> CoachChoice {
    let KickoffEventPending {
        event, selected, ..
    } = args.pending;
    if let Some(placing) = first(candidates, |command| {
        matches!(command, Command::KickoffPlacePlayer(_))
    }) {
        return noted(placing, format!("{event}: {UNDER_THE_BALL}"));
    }
    let wanted = wanted_picks(args);
    let selecting = wanted.iter().find(|pick| !selected.contains(&pick.player)).and_then(|next| {
        let is_next = |command: &Command| {
            matches!(command, Command::KickoffSelectPlayer(chosen) if chosen.player == next.player)
        };
        Some(noted(first(candidates, is_next)?, format!("{event}: {}", next.what)))
    });
    let done = || {
        let place = if wanted.is_empty() {
            first(candidates, |command| {
                matches!(command, Command::KickoffSkip(_))
            })
        } else {
            first(candidates, |command| {
                matches!(command, Command::KickoffConfirm(_))
            })
        };
        CoachChoice {
            index: place.unwrap_or(0),
            ..CoachChoice::default()
        }
    };
    selecting.unwrap_or_else(done)
}

pub enum KickoffMove {
    Plan { plan: Box<Activation>, note: String },
    Choice(CoachChoice),
    Done,
}

#[derive(Clone, Copy)]
pub struct TurnArgs<'b, 'a> {
    pub board: &'b Board<'a>,
    pub w: &'b Rc<Weights>,
    pub turn: &'b KickoffTurn,
    pub candidates: &'b [Candidate],
    pub available: &'b ListedActions,
}

impl<'a> TurnArgs<'_, 'a> {
    fn ground(&self, limit: Option<i32>) -> KickoffGround<'a> {
        let Self {
            board,
            w,
            available,
            ..
        } = *self;
        kickoff_ground(KickoffGroundArgs {
            board,
            w,
            available: available.clone(),
            limit,
        })
    }

    fn is_waiting(&self, player: &FieldPlayer) -> bool {
        self.turn.players.contains(&player.id)
            && !self.board.game.turn.activated.contains(&player.id)
    }
}

fn next_step(args: TurnArgs) -> KickoffMove {
    let ground = args.ground(None);
    let waiting: Vec<&FieldPlayer> = ground
        .c
        .board
        .ours()
        .iter()
        .filter(|player| args.is_waiting(player))
        .collect();
    let steps = best_steps(&ground, &waiting, 1);
    let found = steps
        .first()
        .and_then(|step| Some((step, step_index(args.candidates, step)?)));
    found.map_or(KickoffMove::Done, |(step, index)| {
        KickoffMove::Choice(noted(index, format!("{}: {}", args.turn.event, step.what)))
    })
}

fn has_struck(active: &Active) -> bool {
    active.action == Some(Action::Blitz) && active.blitz_block_used == Some(true)
}

fn actor_plan(ground: &KickoffGround, args: TurnArgs, active: &Active) -> Option<Activation> {
    let ours = ground.c.board.ours();
    let actor = ours.iter().find(|player| player.id == active.player)?;
    let action = if has_struck(active) {
        Action::Move
    } else {
        active.action?
    };
    let squares = team_squares(ground);
    let waiting = ours
        .iter()
        .filter(|player| player.id != actor.id && args.is_waiting(player));
    let lost = waiting.fold(0.0, |sum, player| {
        sum + alone_value(
            ground,
            PlanArgs {
                player,
                actions: &KICKOFF_ACTIONS,
                squares: &squares,
            },
        )
    });
    let own = PlanArgs {
        player: actor,
        actions: &[action],
        squares: &squares,
    };
    player_plans(&ground.with_turn_left(actor, lost), own)
        .into_iter()
        .next()
}

#[must_use]
pub fn kickoff_move(args: TurnArgs) -> KickoffMove {
    let turn = args.turn;
    if matches!(turn.play, KickoffPlay::OneSquare(_)) {
        return next_step(args);
    }
    let ground = args.ground(Some(turn.selection_limit));
    let active = args
        .board
        .game
        .active
        .as_ref()
        .filter(|active| active.action.is_some());
    let plan = match active {
        Some(active) => actor_plan(&ground, args, active),
        None => team_plans(&ground, turn.selection_limit).into_iter().next(),
    };
    plan.map_or(KickoffMove::Done, |plan| {
        let note = format!("{}: {}", turn.event, kickoff_note(&ground, &plan));
        KickoffMove::Plan {
            plan: Box::new(plan),
            note,
        }
    })
}

fn crowd_near(board: &Board, row: i32) -> f64 {
    let near = board
        .theirs()
        .iter()
        .filter(|rival| (rival.at.row() - row).abs() <= CROWD_REACH);
    f64::from(near.map(|_| 1).sum::<i32>())
}

fn kick_width(board: &Board, w: &Weights, row: i32) -> f64 {
    let is_middle = row == middle_row(&board.game.format);
    if w.kick_wide > 0.5 {
        return if is_middle {
            -5.0
        } else {
            -crowd_near(board, row)
        };
    }
    if is_middle { 5.0 } else { 0.0 }
}

#[must_use]
pub fn kick_choice(board: &Board, candidates: &[Candidate], w: &Weights) -> Option<CoachChoice> {
    let worth = |(index, candidate): (usize, &Candidate)| {
        let Command::KickBall(kick) = &candidate.command else {
            return None;
        };
        let depth = f64::from(to_goal(board, Square::of(kick.x, kick.y)));
        Some((
            index,
            -(depth - w.kick_depth).abs() * 10.0 + kick_width(board, w, kick.y),
        ))
    };
    let kicks = candidates.iter().enumerate().filter_map(worth);
    let (index, _) = kicks.reduce(|best, kick| if kick.1 > best.1 { kick } else { best })?;
    Some(CoachChoice {
        index,
        ..CoachChoice::default()
    })
}
