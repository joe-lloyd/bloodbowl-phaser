use alloc::{boxed::Box, vec::Vec};

use domain::{
    operations::throw_in_template::{template_direction, to_cardinal_index},
    rules::{
        pitch_squares::is_on_pitch,
        roll_preview::{CatchTargetArgs, PickupTargetArgs, catch_target, pickup_target},
    },
    skills::{contexts::CatchOrigin, reroll_arbiter::skill_reroll_available},
    square::Square,
    state::words::{Action, Stat},
};

use crate::{
    activation::{Activation, Intent, Tier},
    activation_context::{Context, gamble},
    board::{FieldPlayer, can_carry, distance, standing, to_goal, to_goal_of},
    cells::{Cells, key},
    chance::{RollKind, RollTarget, Sequence, Stage, d6, sequence_outcome},
    exact::pow,
    late_plans::strip_chance,
    late_reach::next_turn_reach,
    route_rules::rush_target,
    routes::{Route, fall_risk},
};

pub(crate) const CARDINAL_DIRECTIONS: [Square; 4] = [
    Square::new(1, 0),
    Square::new(-1, 0),
    Square::new(0, 1),
    Square::new(0, -1),
];
const LANDINGS: f64 = 36.0;

type Worths = Box<Cells<Option<f64>>>;

struct Punt<'b, 'a> {
    c: &'b Context<'a>,
    carrier: &'b FieldPlayer,
    collectors: Vec<&'b FieldPlayer>,
    turnover: f64,
    landed: Worths,
    crowd: Worths,
}

struct Held<'h> {
    holder: &'h FieldPlayer,
    at: Square,
    used: Option<i32>,
}

fn reply_loss(c: &Context, at: Square) -> f64 {
    let Context { board, w, .. } = c;
    let turns = board.opponent_turns_left;
    if turns == 0 || (board.half2 && board.lead < 0.0) {
        return 0.0;
    }
    let does_score = board.theirs().iter().any(|rival| {
        distance(rival.at, at) + to_goal_of(board, at, rival.team) <= turns * next_turn_reach(rival)
            && rival.has_tackle_zone()
    });
    if does_score { w.ball_loss } else { 0.0 }
}

fn run_chance(c: &Context, held: &Held) -> f64 {
    let Held { holder, at, used } = *held;
    let goal = to_goal(&c.board, at);
    if goal == 0 {
        return 1.0;
    }
    let Some(used) = used.filter(|used| used + goal <= next_turn_reach(holder)) else {
        return 0.0;
    };
    let rushes = (used + goal - holder.stats.get(Stat::Ma).max(used)).max(0);
    pow(d6(rush_target(&c.board, holder)), rushes)
}

impl Punt<'_, '_> {
    fn progress(&self, at: Square) -> f64 {
        let Context {
            board, w, urgency, ..
        } = self.c;
        if board.turns_left == 0 {
            return 0.0;
        }
        f64::from(to_goal(board, self.carrier.at) - to_goal(board, at)) * w.advance * urgency
    }

    fn unclaimed(&self, at: Square) -> f64 {
        let Context { board, w, .. } = self.c;
        if board.turns_left == 0 {
            return -reply_loss(self.c, at);
        }
        let mut rivals = board.theirs().iter();
        let is_contested = rivals.any(|rival| {
            distance(rival.at, at) <= next_turn_reach(rival) && rival.has_tackle_zone()
        });
        if is_contested {
            -w.ball_loss
        } else {
            self.progress(at) - w.pickup
        }
    }

    fn kept(&self, holder: &FieldPlayer, at: Square) -> f64 {
        if self.c.board.turns_left > 0 {
            return self.progress(at);
        }
        let loss = reply_loss(self.c, at);
        if loss == 0.0 {
            0.0
        } else {
            -loss * strip_chance(self.c, holder, at)
        }
    }

    fn held(&self, held: &Held) -> f64 {
        let Held { holder, at, .. } = *held;
        let keep = self.kept(holder, at);
        let run = run_chance(self.c, held);
        if run == 0.0 {
            return keep;
        }
        keep.max(run * self.c.w.touchdown + (1.0 - run) * (self.unclaimed(at) - self.turnover))
    }

    fn collect(&self, collector: &FieldPlayer, at: Square) -> f64 {
        let c = self.c;
        let routes = c.routes(collector);
        let Some(route) = routes.get(at) else {
            return f64::NEG_INFINITY;
        };
        let args = PickupTargetArgs {
            player: collector,
            square: at,
            opponents: c.board.theirs(),
        };
        let mut rolls = route.rolls();
        rolls.push(RollTarget::of(
            RollKind::Pickup,
            pickup_target(c.board.game, &args),
        ));
        let stages = [Stage {
            player: collector,
            rolls: &rolls,
        }];
        let sequence = Sequence {
            stages: &stages,
            team_reroll: c.team_reroll,
        };
        let reached = sequence_outcome(sequence, |player, skill| {
            skill_reroll_available(c.board.game, player.id, skill)
        });
        let chance = reached.success;
        let used = i32::try_from(route.path().len()).ok();
        let worth = self.held(&Held {
            holder: collector,
            at,
            used,
        });
        chance * worth + (1.0 - chance) * (self.unclaimed(at) - self.turnover)
    }

    fn rest(&self, at: Square) -> f64 {
        let collected = self
            .collectors
            .iter()
            .map(|collector| self.collect(collector, at));
        collected.fold(self.unclaimed(at), f64::max)
    }

    fn caught(&self, catcher: &FieldPlayer, at: Square) -> (f64, f64) {
        let c = self.c;
        let is_ours = catcher.team == c.board.us;
        let opponents = if is_ours {
            c.board.theirs()
        } else {
            c.board.ours()
        };
        let args = CatchTargetArgs {
            player: catcher,
            opponents,
            origin: CatchOrigin::Handoff,
        };
        let chance = d6(catch_target(c.board.game, &args) + 1);
        if is_ours {
            let used = c.available.has(catcher.id).then_some(0);
            return (
                chance,
                self.held(&Held {
                    holder: catcher,
                    at,
                    used,
                }),
            );
        }
        let loss = if c.board.turns_left == 0 {
            reply_loss(c, at)
        } else {
            c.w.ball_loss
        };
        (chance, -self.turnover - loss)
    }

    fn on_pitch(&mut self, at: Square) -> f64 {
        if let Some(worth) = self.landed.at(key(at)) {
            return worth;
        }
        let rest = self.rest(at);
        let own = self.carrier.id;
        let under = self
            .c
            .board
            .occupant(at)
            .filter(|under| under.id != own && standing(under));
        let worth = under.map_or(rest, |catcher| {
            let (chance, worth) = self.caught(catcher, at);
            chance * worth + (1.0 - chance) * rest
        });
        self.landed.put(key(at), Some(worth));
        worth
    }

    fn out(&mut self, exit: Square) -> f64 {
        let worth = self
            .crowd
            .at(key(exit))
            .unwrap_or_else(|| self.unclaimed(exit) - self.turnover);
        self.crowd.put(key(exit), Some(worth));
        worth
    }

    fn ray(&mut self, from: Square, way: Square) -> [f64; 6] {
        let format = self.c.board.game.format;
        let mut at = from;
        let mut is_out = false;
        [(); 6].map(|()| {
            let next = at.plus(way);
            is_out = is_out || !is_on_pitch(&format, next);
            if is_out {
                return self.out(at);
            }
            at = next;
            self.on_pitch(at)
        })
    }

    fn punt_from(&mut self, from: Square, aim: Square) -> f64 {
        let facing = to_cardinal_index(aim.column(), aim.row());
        let ways = [1, 3, 5].map(|roll| template_direction(facing, roll).unwrap_or(aim));
        let rays = ways.map(|way| self.ray(from, way));
        let twice = rays.iter().flat_map(|ray| ray.iter().chain(ray));
        twice.fold(0.0, |total, worth| total + worth) / LANDINGS
    }

    fn best_kick(&mut self, starts: &[Option<Route>], aim: Square) -> Kick {
        let (c, carrier) = (self.c, self.carrier);
        let kept = self.kept(carrier, carrier.at);
        let mut best = Kick {
            route: None,
            value: f64::NEG_INFINITY,
        };
        for start in starts {
            let from = start.as_ref().map_or(carrier.at, |route| route.to);
            let worth = self.punt_from(from, aim);
            if worth <= self.kept(carrier, from) {
                continue;
            }
            let value = start.as_ref().map_or(worth - kept, |route| {
                gamble(c, route, worth - kept) - fall_risk(route) * c.w.ball_loss
            });
            if value > best.value {
                best = Kick {
                    route: start.clone(),
                    value,
                };
            }
        }
        best
    }
}

struct Kick {
    route: Option<Route>,
    value: f64,
}

fn collectors_for<'b>(c: &'b Context, carrier: &FieldPlayer) -> Vec<&'b FieldPlayer> {
    let mates = c
        .board
        .ours()
        .iter()
        .filter(|mate| mate.id != carrier.id && standing(mate) && can_carry(mate));
    mates
        .filter(|mate| c.available.allows(mate.id, Action::Move))
        .collect()
}

#[must_use]
pub fn punt_activations(c: &Context, carrier: &FieldPlayer) -> Vec<Activation> {
    let mut punt = Punt {
        c,
        carrier,
        collectors: collectors_for(c, carrier),
        turnover: if c.board.turns_left == 0 {
            0.0
        } else {
            c.turnover
        },
        landed: Worths::default(),
        crowd: Worths::default(),
    };
    let routes = c.plain_routes(carrier);
    let walks = routes
        .iter()
        .filter(|route| to_goal(&c.board, route.to) > 0)
        .cloned()
        .map(Some);
    let starts: Vec<Option<Route>> = [None].into_iter().chain(walks).collect();
    let plan = |aim: &Square| {
        let Kick { route, value } = punt.best_kick(&starts, *aim);
        Activation {
            player: carrier.clone(),
            action: Action::Punt,
            tier: Tier::Risky,
            value,
            own: None,
            rolls: route.as_ref().map_or_default(Route::rolls),
            intent: Intent::Punt { aim: *aim, route },
        }
    };
    CARDINAL_DIRECTIONS.iter().map(plan).collect()
}
