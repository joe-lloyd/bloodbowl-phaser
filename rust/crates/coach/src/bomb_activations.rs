use alloc::{boxed::Box, vec::Vec};

use domain::{
    commands::Command,
    controllers::pass_controller::{
        CheckInterceptionsArgs, MeasureRangeArgs, check_interceptions, measure_range,
    },
    ids::PlayerId,
    rules::{
        marking::count_marking,
        pitch_bounds::clamp_to_pitch,
        roll_preview::{CatchTargetArgs, bomb_intercept_preview_line, catch_target},
        roll_targets::AccuracyRoll,
        throw_teammate::short_throw_aims,
        weather::weather_effects,
    },
    skills::contexts::CatchOrigin,
    square::Square,
    state::{
        player::Player,
        words::{Action, Stat},
    },
    table::Table,
};

use crate::{
    activation::{Activation, Intent, Tier},
    activation_context::{Context, tier_for},
    block_activations::struck_value,
    board::{Board, FieldPlayer, distance, neighbours, standing},
    candidate::Candidate,
    cells::{Cells, key},
    chance::{RollKind, RollTarget, d6},
    injuries::casualty_chance,
    scatter_odds::{AccuracyCounts, Fall, Scatter, accuracy_counts, scatter_from},
};

const CAUGHT_IN_BLAST: f64 = d6(4);
const REACH: i32 = 4;
const SHORTLIST: usize = 3;
const MAX_RETHROWS: i32 = 5;

const fn trinomial(count: i32, place: i32) -> i32 {
    match (count, place.abs()) {
        (1, 0 | 1) | (2, 2) | (3, 3) | (4, 4) => 1,
        (2, 1) => 2,
        (2, 0) | (3, 2) => 3,
        (4, 3) => 4,
        (3, 1) => 6,
        (3, 0) => 7,
        (4, 2) => 10,
        (4, 1) => 16,
        (4, 0) => 19,
        _ => 0,
    }
}

const fn walks(count: i32, (x, y): (i32, i32)) -> i32 {
    trinomial(count, x).saturating_mul(trinomial(count, y))
}

fn accurate_hits(off: (i32, i32)) -> f64 {
    match off {
        (0, 0) => 1.0,
        (-1..=1, -1..=1) => CAUGHT_IN_BLAST,
        _ => 0.0,
    }
}

fn scattered_hits(off: (i32, i32)) -> f64 {
    let stays = i32::from(off == (0, 0));
    let three = walks(3, off) - 3 * walks(2, off) + 3 * walks(1, off) - stays;
    let four = walks(4, off) - 4 * walks(3, off) + 6 * walks(2, off) - 4 * walks(1, off) + stays;
    f64::from(2 * three + four) / 1024.0
}

fn sides<'b>(board: &'b Board, player: &Player) -> (&'b [FieldPlayer], &'b [FieldPlayer]) {
    if player.team == board.us {
        (board.ours(), board.theirs())
    } else {
        (board.theirs(), board.ours())
    }
}

fn rivals_of<'b>(board: &'b Board, player: &Player) -> &'b [FieldPlayer] {
    sides(board, player).1
}

fn team_of<'b>(board: &'b Board, player: &Player) -> &'b [FieldPlayer] {
    sides(board, player).0
}

struct ThrowOdds {
    accurate: f64,
    scatter: f64,
    fumble: f64,
    needed: i32,
}

fn throw_odds(board: &Board, thrower: &FieldPlayer, target: Square) -> ThrowOdds {
    let args = MeasureRangeArgs {
        from: thrower.at,
        to: target,
        hail_mary: false,
    };
    let modifier = measure_range(&board.game.format, args).modifier
        - count_marking(thrower.at, rivals_of(board, thrower))
        + weather_effects(board.weather).passing_ability;
    let pa = thrower.stats.get(Stat::Pa);
    let AccuracyCounts { accurate, fumble } = accuracy_counts(pa, modifier, AccuracyRoll::Pass);
    ThrowOdds {
        accurate: f64::from(accurate) / 6.0,
        scatter: f64::from(6 - accurate - fumble) / 6.0,
        fumble: f64::from(fumble) / 6.0,
        needed: (pa - modifier).clamp(2, 6),
    }
}

fn catch_chance(board: &Board, sitter: &FieldPlayer) -> f64 {
    if !sitter.has_tackle_zone() {
        return 0.0;
    }
    let args = CatchTargetArgs {
        player: sitter,
        opponents: rivals_of(board, sitter),
        origin: CatchOrigin::Pass,
    };
    d6(catch_target(board.game, &args))
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Aim {
    Accurate,
    Scattered,
}

#[derive(Clone, Copy)]
struct Leg<'b> {
    thrower: &'b FieldPlayer,
    target: Square,
    depth: i32,
}

fn interception<'b>(board: &'b Board, leg: Leg, aim: Aim) -> Option<(f64, &'b FieldPlayer)> {
    let rivals = rivals_of(board, leg.thrower);
    let eligible = check_interceptions(&CheckInterceptionsArgs {
        from: leg.thrower.at,
        target: leg.target,
        opponents: rivals,
        is_accurate: aim == Aim::Accurate,
    });
    let mates = team_of(board, leg.thrower);
    let risk = |by: &FieldPlayer| {
        let line = bomb_intercept_preview_line(by, mates);
        d6(match aim {
            Aim::Accurate => line.accurate,
            Aim::Scattered => line.inaccurate,
        })
    };
    let found = eligible
        .iter()
        .filter_map(|attempt| rivals.iter().find(|rival| rival.id == attempt.player));
    found
        .map(|by| (risk(by), by))
        .reduce(|best, next| if next.0 > best.0 { next } else { best })
}

fn nearest_rival(board: &Board, holder: &FieldPlayer) -> Square {
    let nearest = rivals_of(board, holder)
        .iter()
        .min_by_key(|rival| distance(rival.at, holder.at));
    nearest.unwrap_or(holder).at
}

struct Bomb<'b, 'a> {
    c: &'b Context<'a>,
    bomber: &'b FieldPlayer,
    worths: Table<PlayerId, f64>,
    catches: Table<PlayerId, f64>,
    blasts: Box<Cells<Option<f64>>>,
    rethrows: Table<(PlayerId, i32), f64>,
}

impl<'b, 'a> Bomb<'b, 'a> {
    fn of(c: &'b Context<'a>, bomber: &'b FieldPlayer) -> Self {
        Self {
            c,
            bomber,
            worths: Table::default(),
            catches: Table::default(),
            blasts: Box::default(),
            rethrows: Table::default(),
        }
    }

    fn worth(&mut self, victim: &FieldPlayer) -> f64 {
        if let Some(worth) = self.worths.get(victim.id) {
            return *worth;
        }
        let hurt = casualty_chance(&self.c.board.game.format, self.bomber, victim);
        let worth = struck_value(self.c, victim, hurt);
        self.worths.set(victim.id, worth);
        worth
    }

    fn catch_chance(&mut self, sitter: &FieldPlayer) -> f64 {
        if let Some(chance) = self.catches.get(sitter.id) {
            return *chance;
        }
        let chance = catch_chance(&self.c.board, sitter);
        self.catches.set(sitter.id, chance);
        chance
    }

    fn blast_at(&mut self, at: Square) -> f64 {
        if let Some(blast) = self.blasts.at(key(at)) {
            return blast;
        }
        let board = &self.c.board;
        let mut blast = board.occupant(at).map_or(0.0, |direct| self.worth(direct));
        for near in neighbours(&board.game.format, at).filter_map(|at| board.occupant(at)) {
            blast += CAUGHT_IN_BLAST * self.worth(near);
        }
        self.blasts.put(key(at), Some(blast));
        blast
    }

    fn rethrow(&mut self, holder: &'b FieldPlayer, depth: i32) -> f64 {
        if let Some(value) = self.rethrows.get((holder.id, depth)) {
            return *value;
        }
        let next = depth + 1;
        let value = if next >= MAX_RETHROWS {
            self.blast_at(holder.at)
        } else {
            let target = nearest_rival(&self.c.board, holder);
            self.resolve(Leg {
                thrower: holder,
                target,
                depth: next,
            })
        };
        self.rethrows.set((holder.id, depth), value);
        value
    }

    fn land(&mut self, at: Square, depth: i32) -> f64 {
        let sitter = self.c.board.occupant(at);
        let caught = sitter.map_or(0.0, |sitter| self.catch_chance(sitter));
        let thrown_on = sitter
            .filter(|_| caught > 0.0)
            .map_or(0.0, |sitter| self.rethrow(sitter, depth));
        caught * thrown_on + (1.0 - caught) * self.blast_at(at)
    }

    fn landed(&mut self, leg: Leg, aim: Aim) -> f64 {
        let ground = &self.c.board.ground;
        if aim == Aim::Accurate {
            return self.land(clamp_to_pitch(&ground.format, leg.target), leg.depth);
        }
        let places = scatter_from(ground, leg.target, Scatter::Bomb);
        let mut value = 0.0;
        for place in places.iter() {
            if let Fall::On(at) = place.fall {
                value += place.share * self.land(at, leg.depth);
            }
        }
        value
    }

    fn flight(&mut self, leg: Leg, aim: Aim) -> f64 {
        let board = &self.c.board;
        let Some((chance, by)) = interception(board, leg, aim) else {
            return self.landed(leg, aim);
        };
        let thrown_on = self.rethrow(by, leg.depth);
        chance * thrown_on + (1.0 - chance) * self.landed(leg, aim)
    }

    fn resolve(&mut self, leg: Leg) -> f64 {
        let odds = throw_odds(&self.c.board, leg.thrower, leg.target);
        let turnover = if leg.thrower.team == self.c.board.us {
            self.c.turnover
        } else {
            0.0
        };
        odds.fumble * (self.blast_at(leg.thrower.at) - turnover)
            + odds.accurate * self.flight(leg, Aim::Accurate)
            + odds.scatter * self.flight(leg, Aim::Scattered)
    }

    fn quick_value(&mut self, aim: Square) -> Option<f64> {
        let board = &self.c.board;
        let odds = throw_odds(board, self.bomber, aim);
        let mut value = odds.fumble * (self.blast_at(self.bomber.at) - self.c.turnover);
        let mut is_reached = false;
        for victim in board
            .everyone()
            .iter()
            .filter(|victim| distance(victim.at, aim) <= REACH)
        {
            is_reached = true;
            let off = (
                victim.at.column() - aim.column(),
                victim.at.row() - aim.row(),
            );
            let hit = odds.accurate * accurate_hits(off) + odds.scatter * scattered_hits(off);
            value += hit * self.worth(victim);
        }
        if let Some(sitter) = board.occupant(aim) {
            value -= odds.accurate * self.catch_chance(sitter) * self.blast_at(aim);
        }
        is_reached.then_some(value)
    }

    fn shortlist(&mut self) -> Vec<Square> {
        let format = self.c.board.game.format;
        let mut best: Vec<(Square, f64)> = Vec::with_capacity(SHORTLIST + 1);
        for aim in short_throw_aims(&format, self.bomber.at) {
            let Some(value) = self.quick_value(aim) else {
                continue;
            };
            let place = best
                .iter()
                .position(|(_, held)| value > *held)
                .unwrap_or(best.len());
            best.insert(place, (aim, value));
            best.truncate(SHORTLIST);
        }
        best.into_iter().map(|(aim, _)| aim).collect()
    }

    fn throw_at(&mut self, aim: Square) -> Activation {
        let (c, bomber) = (self.c, self.bomber);
        let odds = throw_odds(&c.board, bomber, aim);
        Activation {
            player: bomber.clone(),
            action: Action::ThrowBomb,
            intent: Intent::Bomb { aim },
            tier: tier_for(1.0 - odds.fumble, c.w.sure_block, Tier::SureBlock),
            value: self.resolve(Leg {
                thrower: bomber,
                target: aim,
                depth: 0,
            }),
            own: None,
            rolls: Vec::from([RollTarget::of(RollKind::Pass, odds.needed)]),
        }
    }
}

#[must_use]
pub fn bomb_activations(c: &Context, bomber: &FieldPlayer) -> Vec<Activation> {
    if !standing(bomber) {
        return Vec::new();
    }
    let mut bomb = Bomb::of(c, bomber);
    let aims = bomb.shortlist();
    let plans = aims.into_iter().map(|aim| bomb.throw_at(aim));
    let best = plans.reduce(|best, plan| if plan.value > best.value { plan } else { best });
    best.into_iter().filter(|plan| plan.value > 0.0).collect()
}

#[must_use]
pub fn bomb_step(candidates: &[Candidate], bomber: PlayerId, aim: Square) -> Option<usize> {
    let is_throw = |command: &Command| matches!(command, Command::ThrowBomb(bomb) if bomb.thrower == bomber && Square::of(bomb.x, bomb.y) == aim);
    candidates
        .iter()
        .position(|candidate| is_throw(&candidate.command))
}
