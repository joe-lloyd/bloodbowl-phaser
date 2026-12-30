use alloc::{boxed::Box, rc::Rc, vec::Vec};
use core::cell::RefCell;

use domain::{
    commands::SwoopFacing,
    rules::{
        pass_range::{PassType, range_value},
        pitch_squares::obstacle_kind_at,
        roll_targets::AccuracyRoll,
        throw_teammate::{
            fails_landing_outright, is_right_stuff_eligible, is_throwable_mate, short_throw_aims,
            team_mate_modes,
        },
        weather::weather_effects,
    },
    skill::Skill,
    square::Square,
    state::{
        player::Player,
        words::{Action, Stat, TeamMateMode},
    },
    variants::ObstacleKind,
};

use crate::{
    activation::{Activation, Intent, Throw, Tier},
    activation_context::{Context, gamble, tier_for},
    block_activations::struck_value,
    board::{
        Board, BoardMove, FieldPlayer, distance, loose_ball, neighbours, on_pitch, project_board,
        standing, to_goal,
    },
    cells::{Cells, key},
    chance::{RollKind, RollTarget, d6},
    injuries::{Blow, fall_casualty_chance, knockdown_casualty},
    landings::{carrier_landing, carrier_sketch, is_carrying, support_landing},
    late_plans::{final_ball_loss, injury_risk_value, player_worth},
    late_reach::next_turn_reach,
    routes::Route,
    scatter_odds::{
        AccuracyCounts, Fall, Place, STEPS, Scatter, accuracy_counts, scatter_from, swoop_from,
    },
    threat_targets::team_share,
};

const THROW_REACH: i32 = 6;
const SWOOP_REACH: i32 = 3;
const AIM_SHORTLIST: usize = 4;
const PUSHED_OFF_THE_WALL: f64 = 1.0 / 6.0;
const FARTHEST_BAND: i32 = 3;

#[must_use]
pub fn throw_reach(mate: &Player) -> i32 {
    THROW_REACH
        + if mate.has(Skill::Swoop) {
            SWOOP_REACH
        } else {
            0
        }
}

pub fn throwers_for<'b>(
    board: &'b Board,
    carrier: &FieldPlayer,
) -> impl Iterator<Item = &'b FieldPlayer> {
    let own = carrier.id;
    board.ours().iter().filter(move |mate| {
        mate.id != own && standing(mate) && team_mate_modes(mate).next().is_some()
    })
}

#[must_use]
pub fn launch_ready(c: &Context, carrier: &FieldPlayer, at: Square) -> f64 {
    let board = &c.board;
    if board.turns_left > 1 || !is_right_stuff_eligible(carrier) {
        return 0.0;
    }
    let goal = to_goal(board, at);
    let reach = throw_reach(carrier);
    let is_ready = throwers_for(board, carrier).any(|thrower| {
        thrower.at.is_beside(at)
            && if board.turns_left == 0 {
                goal <= reach && c.available.has(thrower.id)
            } else {
                goal <= reach + next_turn_reach(carrier)
            }
    });
    if is_ready { c.w.launch } else { 0.0 }
}

struct ThrowOdds {
    superb: f64,
    subpar: f64,
    fumble: f64,
    eaten: f64,
    needed: i32,
}

#[derive(Clone, Copy)]
struct Launch {
    aim: Square,
    mode: TeamMateMode,
    swoop: Option<SwoopFacing>,
}

const fn band(kind: PassType) -> i32 {
    match kind {
        PassType::QuickPass => 0,
        PassType::ShortPass => 1,
        PassType::LongPass => 2,
        PassType::LongBomb => FARTHEST_BAND,
    }
}

fn throw_odds(board: &Board, thrower: &FieldPlayer, aim: Square) -> ThrowOdds {
    let modifier = weather_effects(board.weather).passing_ability
        + i32::from(thrower.has(Skill::StrongArm))
        - range_value(thrower.at, aim).map_or(FARTHEST_BAND, band)
        - board.marks_at(thrower.at);
    let pa = thrower.stats.get(Stat::Pa);
    let AccuracyCounts { accurate, fumble } = accuracy_counts(pa, modifier, AccuracyRoll::Throw);
    let hungry = if thrower.has(Skill::AlwaysHungry) {
        1.0 / 6.0
    } else {
        0.0
    };
    let thrown = 1.0 - hungry;
    ThrowOdds {
        superb: (thrown * f64::from(accurate)) / 6.0,
        subpar: (thrown * f64::from(6 - accurate - fumble)) / 6.0,
        fumble: (thrown * f64::from(fumble)) / 6.0 + (hungry * 5.0) / 6.0,
        eaten: hungry / 6.0,
        needed: (pa - modifier).clamp(2, 6),
    }
}

fn lethal_flight(mate: &Player, victim: &Player) -> bool {
    mate.has(Skill::LethalFlight) && mate.has(Skill::RightStuff) && victim.team != mate.team
}

fn target_worth(c: &Context, victim: &FieldPlayer) -> f64 {
    let is_struck = victim.team != c.board.us && standing(victim) && !is_carrying(&c.board, victim);
    if is_struck {
        c.w.knockdown * (player_worth(c, victim) - 1.0)
    } else {
        0.0
    }
}

fn crash_worth(c: &Context, mate: &Player, victim: &FieldPlayer) -> f64 {
    let blow = Blow {
        claws: false,
        blow: i32::from(lethal_flight(mate, victim)),
    };
    struck_value(
        c,
        victim,
        knockdown_casualty(&c.board.game.format, victim, blow),
    ) + target_worth(c, victim)
}

fn downed_cost(c: &Context, mate: &FieldPlayer) -> f64 {
    let scorer = team_share(c.board.ours().iter().map(|player| &**player), mate).scorer;
    let role = if is_carrying(&c.board, mate) {
        0.0
    } else {
        c.w.scorer_down * scorer
    };
    injury_risk_value(c, mate)
        + role
        + fall_casualty_chance(&c.board.game.format, mate) * (c.casualty + c.w.scorer_out * scorer)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Flight {
    Superb,
    Subpar,
}

#[derive(Clone, Copy)]
struct Worth {
    lands: f64,
    value: f64,
}

struct Coming<'b, 'a> {
    c: &'b Context<'a>,
    mate: &'b FieldPlayer,
    is_carrying: bool,
    is_last: bool,
    turnover: f64,
    hurt: f64,
}

impl<'b, 'a> Coming<'b, 'a> {
    fn of(c: &'b Context<'a>, mate: &'b FieldPlayer) -> Self {
        let is_last = c.board.turns_left == 0;
        Self {
            c,
            mate,
            is_carrying: is_carrying(&c.board, mate),
            is_last,
            turnover: if is_last { 0.0 } else { c.turnover },
            hurt: downed_cost(c, mate),
        }
    }

    fn dropped(&self, at: Square) -> f64 {
        if !self.is_carrying {
            return 0.0;
        }
        let loss = self.c.w.ball_loss;
        self.turnover
            + if self.is_last {
                final_ball_loss(&self.c.board, at, loss)
            } else {
                loss
            }
    }

    fn crash(&self, victim: &FieldPlayer, at: Square) -> Worth {
        let own = if victim.team == self.c.board.us && !self.is_carrying {
            self.turnover
        } else {
            0.0
        };
        Worth {
            lands: 0.0,
            value: crash_worth(self.c, self.mate, victim) - own - self.hurt - self.dropped(at),
        }
    }

    fn comes_down(
        &self,
        (at, flight): (Square, Flight),
        free: f64,
        landing: &dyn Fn(Square) -> f64,
    ) -> Worth {
        let Self { c, mate, .. } = self;
        if let Some(victim) = c
            .board
            .occupant(at)
            .filter(|occupant| occupant.id != mate.id)
        {
            return self.crash(victim, at);
        }
        let short = i32::from(flight == Flight::Subpar);
        let needed = mate.stats.get(Stat::Ag) + short + c.board.marks_at(at);
        let lands = if fails_landing_outright(mate) {
            0.0
        } else {
            free * d6(needed)
        };
        Worth {
            lands,
            value: lands * landing(at) - (1.0 - lands) * (self.hurt + self.dropped(at)),
        }
    }
}

type Worths = Box<Cells<Option<Worth>>>;

struct Pricing<'b, 'a> {
    coming: &'b Coming<'b, 'a>,
    thrower: &'b FieldPlayer,
    landing: &'b dyn Fn(Square) -> f64,
    superb: Worths,
    subpar: Worths,
}

struct Priced {
    value: f64,
    good: f64,
}

impl Priced {
    fn add(&mut self, chance: f64, worth: Worth) {
        self.value += chance * worth.value;
        if worth.value > 0.0 {
            self.good += chance * worth.lands;
        }
    }
}

impl<'b, 'a> Pricing<'b, 'a> {
    fn of(
        coming: &'b Coming<'b, 'a>,
        thrower: &'b FieldPlayer,
        landing: &'b dyn Fn(Square) -> f64,
    ) -> Self {
        Self {
            coming,
            thrower,
            landing,
            superb: Worths::default(),
            subpar: Worths::default(),
        }
    }

    fn on_pitch(&mut self, at: Square, flight: Flight) -> Worth {
        let known = match flight {
            Flight::Superb => &mut self.superb,
            Flight::Subpar => &mut self.subpar,
        };
        if let Some(worth) = known.at(key(at)) {
            return worth;
        }
        let worth = self.coming.comes_down((at, flight), 1.0, self.landing);
        known.put(key(at), Some(worth));
        worth
    }

    fn off_pitch(&self, turnover: f64) -> Worth {
        let Coming {
            hurt, is_carrying, ..
        } = *self.coming;
        let lost = if is_carrying {
            self.coming.dropped(self.thrower.at)
        } else {
            turnover
        };
        Worth {
            lands: 0.0,
            value: -(hurt * 2.0 + lost),
        }
    }

    fn fumbled(&mut self, chance: f64, priced: &mut Priced) {
        let format = self.coming.c.board.game.format;
        for at in STEPS.map(|step| self.thrower.at.plus(step)) {
            let worth = if on_pitch(&format, at) {
                self.on_pitch(at, Flight::Subpar)
            } else {
                self.off_pitch(self.coming.turnover)
            };
            priced.add(chance, worth);
        }
    }

    fn fly(&mut self, (places, flight): (&[Place], Flight), chance: f64, priced: &mut Priced) {
        let format = self.coming.c.board.game.format;
        for place in places {
            let worth = match place.fall {
                Fall::On(at) if obstacle_kind_at(&format, at) == Some(ObstacleKind::SewerPit) => {
                    self.off_pitch(0.0)
                }
                Fall::On(at) => self.on_pitch(at, flight),
                Fall::AgainstWall(at) => {
                    self.coming
                        .comes_down((at, flight), PUSHED_OFF_THE_WALL, self.landing)
                }
                Fall::Out => self.off_pitch(self.coming.turnover),
            };
            priced.add(chance * place.share, worth);
        }
    }

    fn price(&mut self, launch: Launch, odds: &ThrowOdds) -> Priced {
        let Coming { c, hurt, .. } = *self.coming;
        let eaten = -odds.eaten * (hurt * 5.0 + self.coming.dropped(self.thrower.at));
        let mut priced = Priced {
            value: eaten,
            good: 0.0,
        };
        if odds.fumble > 0.0 {
            match launch.mode {
                TeamMateMode::Kick => priced.add(odds.fumble, self.off_pitch(0.0)),
                TeamMateMode::Throw => self.fumbled(odds.fumble / 8.0, &mut priced),
            }
        }
        let scatter = if self.thrower.has(Skill::Bullseye) {
            Scatter::Bullseye
        } else {
            Scatter::TeamMate
        };
        for (flight, chance, scatter) in [
            (Flight::Superb, odds.superb, scatter),
            (Flight::Subpar, odds.subpar, Scatter::TeamMate),
        ] {
            if chance > 0.0 {
                let ground = &c.board.ground;
                let places = match launch.swoop {
                    Some(facing) => swoop_from(ground, launch.aim, facing),
                    None => scatter_from(ground, launch.aim, scatter),
                };
                self.fly((&places, flight), chance, &mut priced);
            }
        }
        priced
    }
}

#[must_use]
pub fn throwable(thrower: &Player, mate: &Player) -> bool {
    is_throwable_mate(thrower, mate) && (standing(mate) || mate.has(Skill::LethalFlight))
}

type Known = Box<RefCell<Cells<Option<f64>>>>;

fn per_cell(worth: impl Fn(Square) -> f64) -> impl Fn(Square) -> f64 {
    let known = Known::default();
    move |at| {
        let held = known.borrow().at(key(at));
        held.unwrap_or_else(|| {
            let value = worth(at);
            known.borrow_mut().put(key(at), Some(value));
            value
        })
    }
}

pub fn landing_for<'b>(c: &'b Context<'_>, mate: &'b FieldPlayer) -> impl Fn(Square) -> f64 + 'b {
    let has_ball = is_carrying(&c.board, mate);
    per_cell(move |at| {
        if has_ball {
            carrier_landing(c, mate, at)
        } else {
            support_landing(c, mate, at)
        }
    })
}

#[derive(Clone, Copy)]
pub struct BestLaunchArgs<'b> {
    pub thrower: &'b FieldPlayer,
    pub mate: &'b FieldPlayer,
    pub landing: &'b dyn Fn(Square) -> f64,
    pub route: Option<&'b Route>,
}

fn rough_launches(c: &Context, args: BestLaunchArgs) -> Vec<Launch> {
    let BestLaunchArgs { thrower, mate, .. } = args;
    let board = &c.board;
    let must_gain = is_carrying(board, mate);
    let home = to_goal(board, mate.at);
    let aims: Vec<Square> = short_throw_aims(&board.game.format, thrower.at)
        .filter(|aim| !must_gain || to_goal(board, *aim) < home)
        .collect();
    let facings = if mate.has(Skill::Swoop) {
        SwoopFacing::ALL
    } else {
        &[]
    };
    let swoops = || [None].into_iter().chain(facings.iter().copied().map(Some));
    let of_mode = |mode| {
        aims.iter().flat_map(move |aim| {
            swoops().map(move |swoop| Launch {
                aim: *aim,
                mode,
                swoop,
            })
        })
    };
    team_mate_modes(thrower).flat_map(of_mode).collect()
}

struct Listed {
    launch: Launch,
    value: f64,
}

fn shortlist(pricing: &mut Pricing, launches: &[Launch], limit: usize) -> Vec<Listed> {
    let board = &*pricing.coming.c.board;
    let mut best: Vec<Listed> = Vec::with_capacity(limit + 1);
    for &launch in launches {
        let odds = throw_odds(board, pricing.thrower, launch.aim);
        let value = pricing.price(launch, &odds).value;
        let place = best
            .iter()
            .position(|held| value > held.value)
            .unwrap_or(best.len());
        if place < limit {
            best.insert(place, Listed { launch, value });
            best.truncate(limit);
        }
    }
    best
}

#[must_use]
pub fn best_launch(c: &Context, args: BestLaunchArgs) -> Option<Activation> {
    let BestLaunchArgs {
        thrower,
        mate,
        landing,
        ..
    } = args;
    let launches = rough_launches(c, args);
    if launches.is_empty() {
        return None;
    }
    let coming = Coming::of(c, mate);
    let mut pricing = Pricing::of(&coming, thrower, landing);
    if !coming.is_carrying {
        let best = shortlist(&mut pricing, &launches, 1);
        return best
            .first()
            .map(|listed| launch_plan(&mut pricing, listed.launch, args));
    }
    let sketch = |at| carrier_sketch(c, mate, at);
    let short = shortlist(
        &mut Pricing::of(&coming, thrower, &sketch),
        &launches,
        AIM_SHORTLIST,
    );
    let plans = short
        .iter()
        .map(|listed| launch_plan(&mut pricing, listed.launch, args));
    plans.reduce(|best, plan| if plan.value > best.value { plan } else { best })
}

fn launch_plan(pricing: &mut Pricing, launch: Launch, args: BestLaunchArgs) -> Activation {
    let Coming { c, is_carrying, .. } = *pricing.coming;
    let BestLaunchArgs {
        thrower,
        mate,
        route,
        ..
    } = args;
    let Launch { aim, mode, swoop } = launch;
    let odds = throw_odds(&c.board, thrower, aim);
    let Priced { value, good } = pricing.price(launch, &odds);
    let landing = mate.stats.get(Stat::Ag) + c.board.marks_at(aim);
    let safe = if is_carrying {
        c.w.safe_score
    } else {
        c.w.safe_move
    };
    Activation {
        player: thrower.clone(),
        action: Action::ThrowTeamMate,
        intent: Intent::ThrowTeammate(Throw {
            mate: mate.clone(),
            aim,
            carrying: is_carrying,
            mode,
            swoop,
            route: route.cloned(),
        }),
        tier: tier_for(good, safe, Tier::Handoff),
        value,
        own: None,
        rolls: Vec::from([
            RollTarget::of(RollKind::Throw, odds.needed),
            RollTarget::of(RollKind::Landing, landing),
        ]),
    }
}

fn thrower_square(c: &Context, thrower: &FieldPlayer, mate: &FieldPlayer) -> Option<Route> {
    let board = &c.board;
    let routes = c.routes(thrower);
    let loose = loose_ball(board);
    let marked = |route: &Route| board.marks_at(route.to);
    let place = |route: &Route| (marked(route), to_goal(board, route.to));
    let is_better = |a: &Route, b: &Route| {
        b.chance()
            .total_cmp(&a.chance())
            .then_with(|| place(a).cmp(&place(b)))
            .is_lt()
    };
    let open = neighbours(&board.game.format, mate.at).filter(|at| Some(*at) != loose);
    let near = open.filter_map(|at| routes.get(at));
    near.reduce(|best, route| if is_better(route, best) { route } else { best })
        .cloned()
}

fn moved_throw(c: &Context, args: BestLaunchArgs) -> Option<Activation> {
    let BestLaunchArgs { thrower, route, .. } = args;
    let route = route?;
    let moved = thrower.moved(route.to);
    let board = project_board(
        &c.board,
        &[BoardMove {
            player: thrower,
            at: route.to,
        }],
    );
    let there = Context {
        board: Rc::new(board),
        ..c.clone()
    };
    let plan = best_launch(
        &there,
        BestLaunchArgs {
            thrower: &moved,
            ..args
        },
    )?;
    Some(Activation {
        player: thrower.clone(),
        tier: if route.chance() >= c.w.safe_move {
            plan.tier
        } else {
            Tier::Risky
        },
        value: gamble(c, route, plan.value),
        rolls: route.rolls().into_iter().chain(plan.rolls).collect(),
        ..plan
    })
}

#[must_use]
pub fn throw_teammate_activations(c: &Context, thrower: &FieldPlayer) -> Vec<Activation> {
    if !standing(thrower) {
        return Vec::new();
    }
    let mates = c
        .board
        .ours()
        .iter()
        .filter(|mate| throwable(thrower, mate));
    mates
        .flat_map(|mate| launches_of(c, thrower, mate))
        .collect()
}

fn launches_of(
    c: &Context,
    thrower: &FieldPlayer,
    mate: &FieldPlayer,
) -> impl Iterator<Item = Activation> + use<> {
    let landing = landing_for(c, mate);
    let args = BestLaunchArgs {
        thrower,
        mate,
        landing: &landing,
        route: None,
    };
    let here = (distance(mate.at, thrower.at) == 1)
        .then(|| best_launch(c, args))
        .flatten();
    let square = if is_carrying(&c.board, mate) {
        thrower_square(c, thrower, mate)
    } else {
        None
    };
    let moved = square.and_then(|route| {
        moved_throw(
            c,
            BestLaunchArgs {
                route: Some(&route),
                ..args
            },
        )
    });
    here.into_iter().chain(moved)
}
