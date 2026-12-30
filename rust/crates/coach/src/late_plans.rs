use domain::{
    ids::PlayerId,
    rules::team_value::player_value,
    skill::Skill,
    skills::skill_in_effect::has_skill_in_effect,
    square::Square,
    state::{
        player::Player,
        words::{Stat, Status},
    },
};

use crate::{
    activation_context::{Context, Goal},
    block_assists::{Contact, Placed, Strength, block_strengths},
    block_dice::Chooser,
    block_strength::{BlockRoll, BlockStage, Pools, block_pools, expected_block},
    board::{Board, FieldPlayer, carrier_of, carries_for, distance, to_goal, to_goal_of},
    board_memo::Family,
    cells::{Key, key},
    chance::d6,
    exact::{pow, power},
    injuries::{casualty_chance, fall_casualty_chance},
    late_reach::next_turn_reach,
    player_worth::{lasting_worth, loss_scale, price_scale},
    route_rules::rush_target,
    routes::Route,
    wrestle::{Matchup, block_faces, hates, strips_on_push},
};

const LINEMAN_VALUE: f64 = 50_000.0;
const EVEN_CHANCE: f64 = 0.5;

#[must_use]
pub fn player_worth(c: &Context, player: &Player) -> f64 {
    let injury = if carries_for(&c.board, player.team) {
        c.w.season_injury
    } else {
        1.0
    };
    (f64::from(player_value(player)) / LINEMAN_VALUE).max(1.0) * injury
}

#[must_use]
pub fn injury_risk_value(c: &Context, player: &Player) -> f64 {
    price_scale(&c.w, player) * loss_scale(c.valuer(), player.team)
        + lasting_worth(c.valuer(), player)
}

fn rush_chance(board: &Board, player: &Player) -> f64 {
    d6(rush_target(board, player))
}

#[must_use]
pub fn late_move_value(
    c: &Context,
    carrier: &FieldPlayer,
    (route, ordinary): (&Route, f64),
) -> f64 {
    if c.goal == Goal::Protect || c.board.turns_left != 1 {
        return ordinary;
    }
    let reach = next_turn_reach(carrier);
    if to_goal(&c.board, carrier.at) <= reach {
        return ordinary;
    }
    let left = to_goal(&c.board, route.to);
    if left > reach {
        return ordinary * c.w.late_progress;
    }
    let rushes = (left - carrier.stats.get(Stat::Ma)).max(0);
    ordinary + route.chance() * pow(rush_chance(&c.board, carrier), rushes) * c.w.touchdown
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Journey {
    pub left: f64,
    pub turns: i32,
}

#[must_use]
pub fn reach_chance(board: &Board, player: &Player, journey: Journey) -> f64 {
    let Journey { left, turns } = journey;
    let walked = f64::from(turns * player.stats.get(Stat::Ma));
    if left <= walked {
        return 1.0;
    }
    if left > f64::from(turns * next_turn_reach(player)) {
        return 0.0;
    }
    power(rush_chance(board, player), left - walked)
}

#[must_use]
pub fn scores_next_turn(board: &Board, carrier: &FieldPlayer) -> f64 {
    if board.opponent_turns_left == 0 {
        0.0
    } else {
        reaches_goal(board, carrier)
    }
}

#[must_use]
pub fn reaches_goal(board: &Board, carrier: &FieldPlayer) -> f64 {
    let left = f64::from(to_goal_of(board, carrier.at, carrier.team));
    reach_chance(board, carrier, Journey { left, turns: 1 })
}

fn loose_per_die(matchup: &Matchup) -> f64 {
    let Matchup {
        attacker,
        defender,
        is_blitz,
        ..
    } = matchup;
    let strips = strips_on_push(matchup);
    let stumbles =
        strips || !has_skill_in_effect(defender, Skill::Dodge) || attacker.has(Skill::Tackle);
    let both = if *is_blitz && attacker.has(Skill::Juggernaut) {
        strips
    } else {
        !has_skill_in_effect(defender, Skill::Block) || attacker.has(Skill::Wrestle)
    };
    f64::from(1 + i32::from(stumbles) + i32::from(both) + 2 * i32::from(strips)) / 6.0
}

fn loss_risk(matchup: &Matchup, pools: &Pools) -> f64 {
    let per_die = loose_per_die(matchup);
    let miss = 1.0 - per_die;
    let has_hatred = hates(matchup);
    pools.iter().fold(0.0, |risk, pool| {
        let dice = i32::try_from(pool.dice).unwrap_or(0);
        let (loose, rescued) = match pool.chooser {
            Chooser::Attacker => {
                let missed = pow(miss, dice);
                let rescued = || (missed - pow(miss - 1.0 / 6.0, dice)) * per_die;
                (1.0 - missed, if has_hatred { rescued() } else { 0.0 })
            }
            Chooser::Defender => {
                let loose = pow(per_die, dice);
                (
                    loose,
                    if has_hatred {
                        (f64::from(dice) * loose) / 6.0
                    } else {
                        0.0
                    },
                )
            }
        };
        risk + pool.chance * (loose + rescued)
    })
}

#[derive(Clone, Copy)]
struct Standing<'b> {
    player: &'b FieldPlayer,
    at: Square,
}

fn adjacent_blocks<'b>(
    board: &'b Board,
    Standing { player, at }: Standing<'b>,
) -> impl Iterator<Item = (&'b FieldPlayer, Strength)> {
    let markers = board
        .theirs()
        .iter()
        .filter(move |rival| rival.at.is_beside(at) && rival.has_tackle_zone());
    markers.map(move |opponent| {
        let attacker = Placed {
            player: opponent,
            at: opponent.at,
        };
        let contact = Contact {
            attacker,
            defender: Placed { player, at },
            active_team: opponent.team,
        };
        (opponent, block_strengths(board, contact))
    })
}

struct MarkRisks;

impl Family for MarkRisks {
    type Key = (u32, Key);
    type Value = f64;
}

#[must_use]
pub fn mark_risk(c: &Context, carrier: &FieldPlayer, at: Square) -> f64 {
    let board = &c.board;
    if board.marks_at(at) == 0 {
        return 0.0;
    }
    board
        .memo
        .get_or::<MarkRisks>((board.serial_of(carrier), key(at)), || {
            adjacent_blocks(
                board,
                Standing {
                    player: carrier,
                    at,
                },
            )
            .fold(0.0, |marks, (opponent, hit)| {
                let matchup = Matchup::of(opponent, carrier);
                marks
                    + loss_risk(&matchup, &block_pools(&matchup, hit, BlockStage::Declared))
                        / EVEN_CHANCE
            })
        })
}

fn blitzers_on<'b>(board: &'b Board, at: Square) -> impl Iterator<Item = &'b FieldPlayer> {
    board.theirs().iter().filter(move |rival| {
        let gap = distance(rival.at, at);
        gap > 1 && gap <= next_turn_reach(rival) + 1 && rival.has_tackle_zone()
    })
}

struct BlitzLosses;

impl Family for BlitzLosses {
    type Key = (PlayerId, Status, PlayerId);
    type Value = f64;
}

fn blitz_loss(board: &Board, holder: &Player, blitzer: &Player) -> f64 {
    board
        .memo
        .get_or::<BlitzLosses>((holder.id, holder.status, blitzer.id), || {
            let matchup = Matchup {
                is_blitz: true,
                ..Matchup::of(blitzer, holder)
            };
            let strength = Strength {
                attacker_st: blitzer.stats.get(Stat::St),
                defender_st: holder.stats.get(Stat::St),
            };
            loss_risk(
                &matchup,
                &block_pools(&matchup, strength, BlockStage::Declared),
            )
        })
}

fn mark_loss(c: &Context, holder: &FieldPlayer, at: Square) -> f64 {
    (mark_risk(c, holder, at) / 2.0).min(1.0)
}

#[must_use]
pub fn strip_chance(c: &Context, holder: &FieldPlayer, at: Square) -> f64 {
    let marked = mark_loss(c, holder, at);
    let losses = blitzers_on(&c.board, at).map(|blitzer| blitz_loss(&c.board, holder, blitzer));
    let blitz = losses.fold(0.0, f64::max);
    1.0 - (1.0 - marked) * (1.0 - blitz)
}

#[must_use]
pub fn lone_blitzer_strip(c: &Context, holder: &FieldPlayer, blitzer: &FieldPlayer) -> f64 {
    let mut blitzers = blitzers_on(&c.board, holder.at).map(|rival| rival.id);
    if blitzers.next() != Some(blitzer.id) || blitzers.next().is_some() {
        return 0.0;
    }
    (1.0 - mark_loss(c, holder, holder.at)) * blitz_loss(&c.board, holder, blitzer)
}

struct WorstHits;

impl Family for WorstHits {
    type Key = (u32, Key);
    type Value = f64;
}

#[must_use]
pub fn exposure_cost(c: &Context, player: &FieldPlayer, at: Square) -> f64 {
    let board = &c.board;
    if board.opponent_turns_left == 0 || board.marks_at(at) == 0 {
        return 0.0;
    }
    let place = (board.serial_of(player), key(at));
    let worst = board
        .memo
        .get_or::<WorstHits>(place, || worst_hit(board, Standing { player, at }));
    worst * injury_risk_value(c, player)
}

fn worst_hit(board: &Board, standing: Standing) -> f64 {
    let player = standing.player;
    adjacent_blocks(board, standing).fold(0.0, |worst: f64, (opponent, hit)| {
        let matchup = Matchup {
            defender_at: Some(standing.at),
            is_blitz: true,
            ..Matchup::of(opponent, player)
        };
        let odds = expected_block(&BlockRoll {
            pools: block_pools(&matchup, hit, BlockStage::Declared),
            reroll: 0.0,
            faces: block_faces(board, &matchup),
        });
        worst.max(odds.knockdown * casualty_chance(&board.game.format, opponent, player))
    })
}

#[must_use]
pub fn final_ball_loss(board: &Board, at: Square, ball_loss: f64) -> f64 {
    if board.opponent_turns_left <= 0 || (board.half2 && board.lead < 0.0) {
        return 0.0;
    }
    let rivals = || {
        board
            .theirs()
            .iter()
            .filter(|rival| rival.has_tackle_zone())
    };
    let can_collect = rivals().any(|rival| distance(rival.at, at) <= next_turn_reach(rival));
    let can_reply =
        || rivals().any(|rival| to_goal_of(board, rival.at, rival.team) <= next_turn_reach(rival));
    if can_collect && can_reply() {
        ball_loss
    } else {
        0.0
    }
}

#[derive(Clone, Copy)]
pub struct ScoringValueArgs<'b> {
    pub chance: f64,
    pub player: &'b FieldPlayer,
    pub ball_loss: f64,
    pub fall_chance: f64,
    pub held: f64,
}

impl<'b> ScoringValueArgs<'b> {
    #[must_use]
    pub const fn of(player: &'b FieldPlayer, chance: f64, ball_loss: f64) -> Self {
        Self {
            chance,
            player,
            ball_loss,
            fall_chance: 0.0,
            held: 0.0,
        }
    }
}

#[must_use]
pub fn scoring_value(c: &Context, args: &ScoringValueArgs) -> f64 {
    let at = carrier_of(&c.board).map_or(args.player.at, |carrier| carrier.at);
    scoring_value_at(c, at, args)
}

#[must_use]
pub fn scoring_value_at(c: &Context, at: Square, args: &ScoringValueArgs) -> f64 {
    let ScoringValueArgs {
        chance,
        player,
        ball_loss,
        fall_chance,
        held,
    } = *args;
    let Context { board, w, .. } = c;
    let lost = 1.0 - chance - held;
    if board.turns_left > 0 {
        return chance * w.touchdown - lost * (c.turnover + w.own_down + ball_loss);
    }
    let reply = final_ball_loss(board, at, ball_loss);
    let personal = if carries_for(board, player.team) {
        fall_chance
            * injury_risk_value(c, player)
            * fall_casualty_chance(&board.game.format, player)
    } else {
        0.0
    };
    chance * w.touchdown - lost * reply - personal
}
