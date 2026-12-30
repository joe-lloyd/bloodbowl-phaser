use alloc::vec::Vec;

use domain::{
    controllers::pass_controller::{MeasureRangeArgs, measure_range},
    rules::{pass_range::PassType, weather::weather_effects},
    skill::Skill,
    skills::reroll_arbiter::skill_reroll_available,
    square::Square,
    state::{
        player::Player,
        words::{Action, Stat},
    },
};

use crate::{
    activation::{Activation, Intent, Role, Tier},
    activation_context::{Context, gamble, score_chance_of, tier_for},
    ball_activations::{Receiver, ball_mates, best_throw, pass_activations},
    board::{FieldPlayer, can_carry, carried_by, carrier_of, distance, sideline_gap, to_goal},
    board_memo::Family,
    chance::{Outcome, RollKind, RollTarget, Sequence, Stage, pass_roll, sequence_outcome},
    late_plans::{ScoringValueArgs, scoring_value},
    late_reach::next_turn_reach,
    moved_to::moved_to,
    routes::{Route, fall_risk},
    set_piece_rolls::{PassCard, catch_roll_for, set_piece_cards},
    throw_spots::{
        Aimed, SpotArgs, ThrowStand, lands_for_catch, pass_odds, throw_squares, throw_stands,
    },
};

struct Delivery {
    chance: f64,
    held: f64,
    cost: f64,
}

struct HailMary {
    chance: f64,
    held: f64,
    rolls: [RollTarget; 2],
}

fn can_throw(c: &Context, carrier: &FieldPlayer) -> bool {
    carrier.stats.pa > 0
        && if c.board.turns_left == 0 {
            c.available.allows(carrier.id, Action::Pass)
        } else {
            !carrier.has(Skill::MyBall)
        }
}

fn run_in_chance(c: &Context, carrier: &FieldPlayer) -> f64 {
    let reach = next_turn_reach(carrier);
    let is_in_range = |at| to_goal(&c.board, at) <= reach;
    if is_in_range(carrier.at) {
        return 1.0;
    }
    let routes = c.routes(carrier);
    routes
        .iter()
        .filter(|route| is_in_range(route.to))
        .map(Route::chance)
        .fold(0.0, f64::max)
}

fn last_turns_carrier<'b>(c: &'b Context) -> Option<&'b FieldPlayer> {
    let carrier = carrier_of(&c.board)
        .filter(|carrier| carrier.team == c.board.us && c.board.turns_left <= 1)?;
    let does_score_alone = c.board.turns_left == 0 && score_chance_of(c, carrier) > 0.0;
    (!does_score_alone && can_throw(c, carrier)).then_some(carrier)
}

fn own_run(c: &Context, carrier: &FieldPlayer) -> f64 {
    if c.board.turns_left == 0 {
        0.0
    } else {
        c.w.last_setup * c.w.touchdown * run_in_chance(c, carrier)
    }
}

fn receiver_depth(c: &Context) -> i32 {
    i32::from(c.board.turns_left != 0)
}

fn is_receiver_square(c: &Context, at: Square) -> bool {
    to_goal(&c.board, at) <= receiver_depth(c)
        && (c.board.turns_left == 0 || sideline_gap(&c.board, at) > 0)
}

fn may_hail_mary(c: &Context, carrier: &Player) -> bool {
    carrier.has(Skill::HailMaryPass)
        && weather_effects(c.board.game.weather)
            .pass_types
            .contains(&PassType::LongBomb)
}

fn hail_mary(c: &Context, carrier: &FieldPlayer, mate: &FieldPlayer) -> HailMary {
    let board = &c.board;
    let aim = mate.at;
    let range = measure_range(
        &board.game.format,
        MeasureRangeArgs {
            from: carrier.at,
            to: aim,
            hail_mary: true,
        },
    );
    let odds = pass_odds(
        c,
        &Aimed {
            thrower: carrier,
            mate,
            aim,
            range,
            opponents: board.theirs(),
        },
    );
    let throw = pass_roll(carrier, odds.clear, 0.0);
    let catch = RollTarget::of(RollKind::Catch, catch_roll_for(board, mate, PassCard::None));
    let stages = [
        Stage {
            player: carrier,
            rolls: &[throw],
        },
        Stage {
            player: mate,
            rolls: &[catch],
        },
    ];
    let sequence = Sequence {
        stages: &stages,
        team_reroll: c.team_reroll,
    };
    let Outcome { success, held } = sequence_outcome(sequence, |player, skill| {
        skill_reroll_available(board.game, player.id, skill)
    });
    HailMary {
        chance: lands_for_catch(c, mate, aim) * success,
        held,
        rolls: [throw, catch],
    }
}

fn next_turn_throw(carrier: &FieldPlayer, at: Square) -> Route {
    let mut from = carrier.at;
    for _ in 0..carrier.stats.get(Stat::Ma) {
        if distance(from, at) <= 1 {
            break;
        }
        from = from.plus(at.minus(from).direction());
    }
    Route::standing(from, 1.0)
}

fn throws_to(
    c: &Context,
    (carrier, mate): (&FieldPlayer, &FieldPlayer),
    card: PassCard,
) -> Option<Delivery> {
    let args = SpotArgs {
        c,
        carrier,
        mate,
        card,
    };
    let receiver = if to_goal(&c.board, mate.at) == 0 {
        Receiver::Scoring
    } else {
        Receiver::Helping
    };
    let best = if c.board.turns_left == 0 {
        best_throw(args, &throw_squares(c, carrier), receiver)
    } else {
        let stands: Vec<ThrowStand> =
            throw_stands(c, carrier, [next_turn_throw(carrier, mate.at)].into_iter());
        best_throw(args, &stands, receiver)
    };
    let cost = match card {
        PassCard::SetPiece => c.w.set_piece,
        PassCard::None => 0.0,
    };
    best.map(|best| Delivery {
        chance: best.chance,
        held: best.held,
        cost,
    })
}

fn deliveries(c: &Context, carrier: &FieldPlayer, mate: &FieldPlayer) -> Vec<Delivery> {
    let cards = set_piece_cards(&c.board).iter();
    let mut thrown: Vec<Delivery> = cards
        .filter_map(|card| throws_to(c, (carrier, mate), *card))
        .collect();
    if thrown.is_empty() && may_hail_mary(c, carrier) {
        let HailMary { chance, held, .. } = hail_mary(c, carrier, mate);
        thrown.push(Delivery {
            chance,
            held,
            cost: 0.0,
        });
    }
    thrown
}

struct DeliveryGains;

impl Family for DeliveryGains {
    type Key = (u32, u32);
    type Value = f64;
}

fn delivery_gain(c: &Context, carrier: &FieldPlayer, mate: &FieldPlayer) -> f64 {
    let pair = (c.board.serial_of(carrier), c.board.serial_of(mate));
    c.shared_memo().get_or::<DeliveryGains>(pair, || {
        let gain = |delivery: Delivery| {
            let Delivery { chance, held, cost } = delivery;
            if c.board.turns_left > 0 {
                return c.w.last_setup * (chance * c.w.touchdown - cost);
            }
            let args = ScoringValueArgs {
                held,
                ..ScoringValueArgs::of(carrier, chance, c.w.ball_loss)
            };
            scoring_value(c, &args) - cost
        };
        deliveries(c, carrier, mate)
            .into_iter()
            .map(gain)
            .fold(0.0, f64::max)
    })
}

fn covered_gain(c: &Context, carrier: &FieldPlayer) -> f64 {
    let ready =
        ball_mates(c, carrier).filter(|mate| to_goal(&c.board, mate.at) <= receiver_depth(c));
    ready
        .map(|mate| delivery_gain(c, carrier, mate))
        .fold(0.0, f64::max)
}

#[derive(Clone, Copy)]
struct ReceiverArgs<'b> {
    carrier: &'b FieldPlayer,
    mate: &'b FieldPlayer,
    covered: f64,
}

fn receiver_value(c: &Context, args: ReceiverArgs, route: &Route) -> f64 {
    let ReceiverArgs {
        carrier,
        mate,
        covered,
    } = args;
    let there = moved_to(&c.board, mate, route.to);
    let gain = (delivery_gain(c, carrier, &there) - covered).max(0.0);
    if c.board.turns_left > 0 {
        return gamble(c, route, gain);
    }
    let failed = c.turnover * c.w.last_turnover + c.w.own_down + covered;
    route.chance() * gain - fall_risk(route) * failed
}

fn receiver_plan(c: &Context, args: ReceiverArgs) -> Option<Activation> {
    let ReceiverArgs { carrier, mate, .. } = args;
    if to_goal(&c.board, mate.at) <= receiver_depth(c) {
        return None;
    }
    let routes = c.plain_routes(mate);
    let mut best: Option<(&Route, f64)> = None;
    for route in routes
        .iter()
        .filter(|route| is_receiver_square(c, route.to))
    {
        let value = receiver_value(c, args, route);
        if value > best.map_or(0.0, |(_, value)| value) {
            best = Some((route, value));
        }
    }
    let (route, value) = best?;
    Some(Activation {
        player: mate.clone(),
        action: Action::Move,
        intent: Intent::Reposition {
            role: Role::Deep,
            route: route.clone(),
            partner: Some(carrier.clone()),
        },
        tier: tier_for(route.chance(), c.w.safe_move, Tier::Handoff),
        value,
        own: None,
        rolls: route.rolls(),
    })
}

#[must_use]
pub fn last_turn_receivers(c: &Context) -> Vec<Activation> {
    let Some(carrier) = last_turns_carrier(c) else {
        return Vec::new();
    };
    let board = &c.board;
    let covered = covered_gain(c, carrier).max(own_run(c, carrier));
    let runners = board.ours().iter().filter(|mate| {
        mate.id != carrier.id
            && can_carry(mate)
            && carried_by(board, mate.id).is_none()
            && c.available.allows(mate.id, Action::Move)
    });
    runners
        .filter_map(|mate| {
            receiver_plan(
                c,
                ReceiverArgs {
                    carrier,
                    mate,
                    covered,
                },
            )
        })
        .collect()
}

fn hail_mary_pass(c: &Context, carrier: &FieldPlayer, mate: &FieldPlayer) -> Activation {
    let HailMary {
        chance,
        held,
        rolls,
    } = hail_mary(c, carrier, mate);
    let args = ScoringValueArgs {
        held,
        ..ScoringValueArgs::of(carrier, chance, c.w.ball_loss)
    };
    Activation {
        player: carrier.clone(),
        action: Action::Pass,
        intent: Intent::Pass {
            to: mate.clone(),
            route: None,
            set_piece: false,
            hail_mary: true,
        },
        tier: Tier::Handoff,
        value: scoring_value(c, &args),
        own: None,
        rolls: Vec::from(rolls),
    }
}

fn hail_mary_passes(c: &Context, carrier: &FieldPlayer) -> Vec<Activation> {
    let may_try = c.board.turns_left <= 0
        && may_hail_mary(c, carrier)
        && last_turns_carrier(c).is_some_and(|holder| holder.id == carrier.id);
    if !may_try {
        return Vec::new();
    }
    let throw_from = throw_squares(c, carrier);
    let is_far = |mate: &&FieldPlayer| {
        to_goal(&c.board, mate.at) <= 0
            && !throw_from
                .iter()
                .any(|stand| stand.is_in_ruler(&c.board.ground, mate.at))
    };
    ball_mates(c, carrier)
        .filter(is_far)
        .map(|mate| hail_mary_pass(c, carrier, mate))
        .collect()
}

#[must_use]
pub fn pass_plans(c: &Context, carrier: &FieldPlayer) -> Vec<Activation> {
    let mut plans = pass_activations(c, carrier);
    plans.extend(hail_mary_passes(c, carrier));
    plans
}
