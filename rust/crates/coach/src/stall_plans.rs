use domain::{
    rules::stalling::{CanScoreWithoutDiceArgs, can_score_without_dice, stalling_hits_on},
    skill::Skill,
    square::Square,
    state::player::Player,
    variants::StallingPenalty,
};

use alloc::vec::Vec;

use crate::{
    activation_context::Context,
    board::{Board, FieldPlayer, can_carry, distance, sideline_gap, to_goal, to_goal_of},
    chance::d6,
    injuries::injury_casualty_chance,
    late_plans::{Journey, injury_risk_value, reach_chance, strip_chance},
    routes::{Route, fall_risk},
};

const STALL_TURNS: i32 = 2;
const STEADY_FOOTING_ROLL: i32 = 6;
const FAR: i32 = 99;
const NEAR_EDGE: i32 = 2;

pub struct Park {
    pub route: Route,
    pub value: f64,
}

pub struct Stall {
    pub reply: f64,
    pub hold: f64,
    pub park: Option<Park>,
}

fn at_least(target: i32) -> f64 {
    f64::from((7 - target).clamp(0, 6)) / 6.0
}

fn is_flagged(board: &Board, carrier: &FieldPlayer) -> bool {
    if let Some(active) = board
        .game
        .active
        .as_ref()
        .filter(|active| active.player == carrier.id)
    {
        return active.stalling == Some(true);
    }
    let players: Vec<&Player> = board.everyone().iter().map(|player| &**player).collect();
    let args = CanScoreWithoutDiceArgs {
        player: carrier,
        players: &players,
        frame: board.seat.frame,
    };
    can_score_without_dice(board.game, args)
}

fn crowd_hit(board: &Board, carrier: &FieldPlayer) -> f64 {
    if !is_flagged(board, carrier) {
        return 0.0;
    }
    let penalty = board.game.format.rules.stalling_penalty;
    let hit = at_least(stalling_hits_on(penalty, board.game.turn.number));
    let keeps_feet = penalty == StallingPenalty::Crowd && carrier.has(Skill::SteadyFooting);
    if keeps_feet {
        hit * (1.0 - d6(STEADY_FOOTING_ROLL))
    } else {
        hit
    }
}

fn hit_cost(c: &Context, carrier: &FieldPlayer) -> f64 {
    let lost = c.turnover + c.w.own_down + c.w.ball_loss;
    let format = &c.board.game.format;
    match format.rules.stalling_penalty {
        StallingPenalty::Crowd => lost,
        StallingPenalty::Bottle => {
            lost + injury_casualty_chance(format, carrier) * injury_risk_value(c, carrier)
        }
    }
}

fn reply_cost(c: &Context, carrier: &FieldPlayer, turns: i32) -> f64 {
    let Context { board, w, .. } = c;
    if turns <= 0 {
        return 0.0;
    }
    let best =
        board
            .theirs()
            .iter()
            .filter(|rival| can_carry(rival))
            .fold(0.0, |best: f64, scorer| {
                let length =
                    to_goal(board, carrier.at) + to_goal_of(board, carrier.at, scorer.team);
                let left = (f64::from(length) - w.kick_depth).max(0.0);
                best.max(reach_chance(board, scorer, Journey { left, turns }))
            });
    w.stop_score * w.touchdown * best
}

struct Keeper<'b, 'a> {
    c: &'b Context<'a>,
    carrier: &'b FieldPlayer,
    scored: f64,
}

impl<'b, 'a> Keeper<'b, 'a> {
    fn of(c: &'b Context<'a>, carrier: &'b FieldPlayer) -> Self {
        let reply = reply_cost(c, carrier, c.board.opponent_turns_left - 1);
        Self {
            c,
            carrier,
            scored: c.w.touchdown - reply,
        }
    }

    fn keep(&self, at: Square) -> f64 {
        let Self { c, carrier, scored } = *self;
        let left = f64::from(to_goal(&c.board, at));
        let run = reach_chance(
            &c.board,
            carrier,
            Journey {
                left,
                turns: c.board.turns_left,
            },
        );
        if c.board.opponent_turns_left == 0 {
            return run * scored;
        }
        let strip = strip_chance(c, carrier, at);
        (1.0 - strip) * run * scored - strip * c.w.ball_loss
    }
}

fn safety(board: &Board, at: Square) -> i32 {
    let nearest = board
        .theirs()
        .iter()
        .map(|rival| distance(rival.at, at))
        .fold(FAR, i32::min);
    nearest + sideline_gap(board, at).min(NEAR_EDGE)
}

fn is_better(board: &Board, park: &Park, best: &Park) -> bool {
    let is_safer = || safety(board, park.route.to).cmp(&safety(board, best.route.to));
    park.value
        .partial_cmp(&best.value)
        .is_some_and(|order| order.then_with(is_safer).is_gt())
}

#[must_use]
pub fn stall_of(c: &Context, carrier: &FieldPlayer) -> Option<Stall> {
    let Context { board, w, .. } = c;
    if board.lead <= 0.0 || !(1..=STALL_TURNS).contains(&board.turns_left) {
        return None;
    }
    let hit = crowd_hit(board, carrier);
    let crowd = hit * hit_cost(c, carrier);
    let keeper = Keeper::of(c, carrier);
    let ended = |at| (1.0 - hit) * keeper.keep(at) - crowd;
    let is_acting = board
        .game
        .active
        .as_ref()
        .is_some_and(|active| active.player == carrier.id);
    let fail = c.turnover + w.own_down + w.ball_loss;
    let price = |route: &Route| route.chance() * ended(route.to) - fall_risk(route) * fail;
    let routes = c.routes(carrier);
    let short = routes.iter().filter(|route| to_goal(board, route.to) != 0);
    let parks = short.map(|route| Park {
        route: route.clone(),
        value: price(route),
    });
    Some(Stall {
        reply: reply_cost(c, carrier, board.opponent_turns_left),
        hold: if is_acting {
            ended(carrier.at)
        } else {
            keeper.keep(carrier.at)
        },
        park: parks.reduce(|best, park| {
            if is_better(board, &park, &best) {
                park
            } else {
                best
            }
        }),
    })
}
