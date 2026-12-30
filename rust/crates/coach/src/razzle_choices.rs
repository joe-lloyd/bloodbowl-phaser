use alloc::rc::Rc;

use domain::{
    commands::{Command, DeclareAction},
    rules::action_availability::razzle_dazzle_allows,
    state::words::Status,
};

use crate::{
    activations::{Activation, ActivationsArgs, activations},
    available::ListedActions,
    board::{Board, BoardMove, project_board},
    candidates::Candidate,
    player_worth::{Hold, Use, hold_worth, match_turns_left},
    weights::Weights,
};

#[derive(Clone, Copy)]
pub struct RazzlePick<'b> {
    pub activation: &'b Activation,
    pub index: usize,
}

#[derive(Clone, Copy)]
pub struct RazzleArgs<'b, 'a> {
    pub board: &'b Rc<Board<'a>>,
    pub w: &'b Rc<Weights>,
    pub candidates: &'b [Candidate],
}

fn after_first<'a>(board: &Board<'a>, first: &Activation) -> Board<'a> {
    let Activation { player, intent, .. } = first;
    if let Some(route) = intent.route() {
        return project_board(
            board,
            &[BoardMove {
                player,
                at: route.to,
            }],
        );
    }
    let Some(target) = intent.target() else {
        return project_board(board, &[]);
    };
    let floored = target.changed(|target| target.status = Status::Prone);
    project_board(
        board,
        &[BoardMove {
            player: &floored,
            at: target.at,
        }],
    )
}

const fn declared(command: &Command) -> Option<&DeclareAction> {
    if let Command::DeclareAction(declared) = command {
        Some(declared)
    } else {
        None
    }
}

fn second_actions(candidates: &[Candidate], first: &Activation) -> ListedActions {
    let mut listed = ListedActions::default();
    let own = candidates
        .iter()
        .filter_map(|candidate| declared(&candidate.command));
    for second in own.filter(|second| second.player == first.player.id) {
        if razzle_dazzle_allows(first.action, second.action) {
            listed.add(second.player, second.action);
        }
    }
    listed
}

fn second_worth(args: RazzleArgs, first: &Activation) -> f64 {
    let allowed = second_actions(args.candidates, first);
    if allowed.is_empty() {
        return 0.0;
    }
    let plans = activations(&ActivationsArgs {
        board: Rc::new(after_first(args.board, first)),
        w: Rc::clone(args.w),
        available: allowed.into(),
        skill_plans: true,
    });
    let own = plans
        .iter()
        .filter(|plan| plan.player.id == first.player.id);
    own.fold(0.0, |best, plan| plan.value.max(best))
}

fn razzle_variant(candidates: &[Candidate], index: usize) -> Option<usize> {
    let plain = candidates
        .get(index)
        .and_then(|candidate| declared(&candidate.command))?;
    if plain.razzle_dazzle == Some(true) {
        return None;
    }
    let is_variant = |second: &DeclareAction| {
        second.razzle_dazzle == Some(true)
            && second.player == plain.player
            && second.action == plain.action
            && second.against == plain.against
            && second.block_replacement == plain.block_replacement
    };
    candidates
        .iter()
        .position(|candidate| declared(&candidate.command).is_some_and(is_variant))
}

struct Priced {
    razzle: usize,
    now: f64,
    hold: f64,
}

fn priced(args: RazzleArgs, pick: RazzlePick) -> Option<Priced> {
    let razzle = razzle_variant(args.candidates, pick.index)?;
    let now = second_worth(args, pick.activation);
    let w = args.w;
    let later = [Use {
        worth: w.carrier_knockdown + w.stop_score * w.touchdown,
        rate: w.carrier_threat_rate,
    }];
    let turns = f64::from(match_turns_left(args.board));
    Some(Priced {
        razzle,
        now,
        hold: hold_worth(Hold {
            now,
            later: &later,
            turns,
            held: 1,
        }),
    })
}

#[must_use]
pub fn razzle_index(args: RazzleArgs, pick: RazzlePick) -> usize {
    let price = priced(args, pick).filter(|price| price.now > 0.0 && price.now >= price.hold);
    price.map_or(pick.index, |price| price.razzle)
}

#[derive(Clone, Copy)]
pub struct RazzleOption<'b> {
    pub index: usize,
    pub activation: &'b Activation,
    pub cost: f64,
}

#[must_use]
pub fn best_razzle<'b>(args: RazzleArgs, picks: &[RazzlePick<'b>]) -> Option<RazzleOption<'b>> {
    let mut best = None;
    let mut top = f64::NEG_INFINITY;
    for pick in picks {
        let Some(price) = priced(args, *pick).filter(|price| price.now > 0.0) else {
            continue;
        };
        let worth = pick.activation.value + price.now;
        if worth > top {
            top = worth;
            let cost = price.hold / args.w.touchdown;
            best = Some(RazzleOption {
                index: price.razzle,
                activation: pick.activation,
                cost,
            });
        }
    }
    best
}
