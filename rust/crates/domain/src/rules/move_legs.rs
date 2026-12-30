use alloc::{vec, vec::Vec};

use crate::{
    events::RouteRollKind,
    rolls::required_roll,
    rules::{
        barricades::{
            Crossing, CrossingAtArgs, RECKLESS_CROSSING_TARGET, SAFE_CROSSING_EXTRA, crossing_at,
            step_cost,
        },
        jump::{RouteStep, jump_rushes, route_squares},
        marking::count_marking,
        pitch_squares::barricade_between,
        roll_preview::{StepBetween, dodge_target, jump_target},
    },
    square::Square,
    state::player::Player,
    variants::Format,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct StepRoll {
    pub kind: RouteRollKind,
    pub target: i32,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ClimbChoice {
    pub safe: Vec<StepRoll>,
    pub reckless: Vec<StepRoll>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Stride {
    Walk,
    Climb(ClimbChoice),
    Jump,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct MoveLeg {
    pub risk: Vec<StepRoll>,
    pub path: Vec<RouteStep>,
    pub stride: Stride,
}

#[derive(Clone, Copy, Debug)]
pub struct PlannedPickup {
    pub square: Square,
    pub roll: StepRoll,
}

#[derive(Clone, Copy)]
pub struct LegContext<'a> {
    pub format: &'a Format,
    pub player: &'a Player,
    pub opponents: &'a [&'a Player],
    pub ma: i32,
    pub allowance: i32,
    pub used: i32,
    pub rush_modifier: i32,
    pub dodge_modifier: i32,
    pub pickup: Option<PlannedPickup>,
}

#[derive(Clone, Copy)]
struct StepAt<'a> {
    ctx: &'a LegContext<'a>,
    from: Square,
    step: RouteStep,
    spent: i32,
    pickup: Option<PlannedPickup>,
}

impl StepAt<'_> {
    const fn between(&self) -> StepBetween<'_> {
        StepBetween {
            player: self.ctx.player,
            from: self.from,
            to: self.step.square,
            opponents: self.ctx.opponents,
        }
    }

    fn rush(&self) -> StepRoll {
        StepRoll {
            kind: RouteRollKind::Rush,
            target: required_roll(self.ctx.format.rules.rush_target, self.ctx.rush_modifier),
        }
    }

    fn pickup_here(&self) -> Option<StepRoll> {
        self.pickup
            .filter(|pickup| pickup.square == self.step.square)
            .map(|pickup| pickup.roll)
    }

    fn jump_risk(&self) -> Vec<StepRoll> {
        let rushes = jump_rushes(self.spent, self.ctx.ma);
        let jump = StepRoll {
            kind: RouteRollKind::Jump,
            target: jump_target(&self.between()),
        };
        (0..rushes)
            .map(|_| self.rush())
            .chain([jump])
            .chain(self.pickup_here())
            .collect()
    }

    fn crossing(&self) -> Option<Crossing> {
        let args = CrossingAtArgs {
            from: self.from,
            step: &self.step.walk(),
            used: self.spent,
            ma: self.ctx.ma,
        };
        crossing_at(self.ctx.format, args)
    }

    fn walk_risk(&self) -> Vec<StepRoll> {
        let is_marked = count_marking(self.from, self.ctx.opponents) > 0;
        let is_reckless = self.crossing() == Some(Crossing::Reckless);
        let rush = (self.spent + 1 > self.ctx.ma).then(|| self.rush());
        let dodge = is_marked.then(|| StepRoll {
            kind: RouteRollKind::Dodge,
            target: dodge_target(&self.between(), self.ctx.dodge_modifier),
        });
        let barricade = is_reckless.then_some(StepRoll {
            kind: RouteRollKind::Barricade,
            target: RECKLESS_CROSSING_TARGET,
        });
        [rush, dodge, barricade, self.pickup_here()]
            .into_iter()
            .flatten()
            .collect()
    }

    fn climb_choice(&self, after: i32) -> Option<ClimbChoice> {
        let climbed = self.spent + 1 + SAFE_CROSSING_EXTRA;
        let is_open = barricade_between(self.ctx.format, self.from, self.step.square)
            && climbed <= self.ctx.ma
            && climbed + after <= self.ctx.allowance;
        let risk = |reckless| {
            let step = RouteStep {
                reckless,
                ..RouteStep::to(self.step.square)
            };
            Self { step, ..*self }.walk_risk()
        };
        let reckless = risk(Some(true));
        (is_open && !reckless.is_empty()).then(|| ClimbChoice {
            safe: risk(None),
            reckless,
        })
    }

    fn leg(&self, after: i32) -> (MoveLeg, i32) {
        if self.step.over.is_some() {
            let leg = MoveLeg {
                risk: self.jump_risk(),
                path: vec![self.step],
                stride: Stride::Jump,
            };
            return (leg, self.step.cost());
        }
        let climb = self.climb_choice(after);
        let step = if climb.is_some() {
            RouteStep::to(self.step.square)
        } else {
            self.step
        };
        let leg = MoveLeg {
            risk: self.walk_risk(),
            path: vec![step],
            stride: climb.map_or(Stride::Walk, Stride::Climb),
        };
        (leg, step_cost(self.crossing()))
    }
}

struct Trail {
    from: Square,
    spent: i32,
}

fn with_crossings(start: Square, path: &[RouteStep], ctx: &LegContext) -> Vec<RouteStep> {
    let mut trail = Trail {
        from: start,
        spent: ctx.used,
    };
    let mut after = route_squares(path);
    let mut planned = Vec::new();
    for step in path {
        after -= step.cost();
        let is_barred = step.over.is_none()
            && barricade_between(ctx.format, trail.from, step.square);
        let is_safe = trail.spent + 1 + SAFE_CROSSING_EXTRA + after <= ctx.ma;
        trail.from = step.square;
        trail.spent += if is_barred && is_safe {
            1 + SAFE_CROSSING_EXTRA
        } else {
            step.cost()
        };
        planned.push(RouteStep {
            reckless: (is_barred && !is_safe).then_some(true),
            ..*step
        });
    }
    planned
}

fn join(legs: &mut Vec<MoveLeg>, leg: MoveLeg) {
    let is_free = |leg: &MoveLeg| leg.risk.is_empty() && leg.stride == Stride::Walk;
    match legs.last_mut() {
        Some(last) if is_free(last) && is_free(&leg) => last.path.extend(leg.path),
        Some(_) | None => legs.push(leg),
    }
}

#[must_use]
pub fn plan_move_legs(start: Square, path: &[RouteStep], ctx: &LegContext) -> Vec<MoveLeg> {
    let mut trail = Trail {
        from: start,
        spent: ctx.used,
    };
    let (mut pickup, mut after) = (ctx.pickup, route_squares(path));
    let mut legs = Vec::new();
    for step in with_crossings(start, path, ctx) {
        after -= step.cost();
        let at = StepAt {
            ctx,
            from: trail.from,
            step,
            spent: trail.spent,
            pickup,
        };
        let (leg, cost) = at.leg(after);
        join(&mut legs, leg);
        trail.from = step.square;
        trail.spent += cost;
        pickup = pickup.filter(|pickup| pickup.square != step.square);
    }
    legs
}
