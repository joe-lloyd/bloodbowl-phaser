use alloc::vec::Vec;

use domain::{
    ids::PlayerId,
    square::Square,
    state::words::{Action, Status},
};

pub use crate::role_squares::{RoleSquare, role_squares};
use crate::{
    activation::{Activation, Intent, Role, Tier},
    activation_context::{Context, Goal, tier_for},
    board::{BallView, FieldPlayer, can_carry, carrier_of, distance, first_ball, standing},
    cells::{Cells, Rows, key},
    feeding::move_feeding_cost,
    feeding_support::hungry,
    late_plans::{exposure_cost, injury_risk_value},
    routes::{Route, Routes, fall_risk},
};

const LEAST_GAIN: f64 = 0.5;
const FAR_FROM_BALL: i32 = 3;
const SAFE_MARGIN: f64 = 1.000_001;

pub struct RoleValues {
    top: Vec<RoleSquare>,
    places: Cells<u16>,
    marking: Rows,
}

impl RoleValues {
    fn of<'b>(player: PlayerId, squares: impl Iterator<Item = &'b RoleSquare>) -> Self {
        let mut priorities = Self {
            top: Vec::new(),
            places: Cells::default(),
            marking: Rows::default(),
        };
        for square in squares.filter(|square| square.only.is_none_or(|only| only == player)) {
            priorities.rank(square);
        }
        priorities
    }

    fn rank(&mut self, square: &RoleSquare) {
        let cell = key(square.at);
        match self
            .place_of(square.at)
            .and_then(|place| self.top.get_mut(place))
        {
            Some(best) if square.value > best.value => *best = *square,
            Some(_) => {}
            None => {
                self.top.push(*square);
                self.places
                    .put(cell, u16::try_from(self.top.len()).unwrap_or(0));
            }
        }
        if square.role == Role::Mark {
            self.marking.insert(cell);
        }
    }

    fn place_of(&self, at: Square) -> Option<usize> {
        usize::from(self.places.at(key(at))).checked_sub(1)
    }

    #[must_use]
    pub fn at(&self, at: Square) -> f64 {
        self.place_of(at)
            .and_then(|place| self.top.get(place))
            .map_or(0.0, |square| square.value.max(0.0))
    }

    fn worth_at(&self, c: &Context, player: &FieldPlayer, at: Square) -> f64 {
        let marked = if self.marking.has(key(at)) {
            0
        } else {
            c.board.marks_at(at)
        };
        self.at(at) - f64::from(marked) * c.w.end_in_contact - exposure_cost(c, player, at)
    }
}

#[must_use]
pub fn role_values(player: &FieldPlayer, squares: &[RoleSquare]) -> RoleValues {
    RoleValues::of(player.id, squares.iter())
}

pub struct SquareWorth<'b, 'a> {
    c: &'b Context<'a>,
    player: &'b FieldPlayer,
    roles: RoleValues,
}

impl SquareWorth<'_, '_> {
    #[must_use]
    pub fn at(&self, at: Square) -> f64 {
        self.roles.worth_at(self.c, self.player, at)
    }
}

#[must_use]
pub fn square_worth<'b, 'a>(
    c: &'b Context<'a>,
    player: &'b FieldPlayer,
    squares: &[RoleSquare],
) -> SquareWorth<'b, 'a> {
    SquareWorth {
        c,
        player,
        roles: role_values(player, squares),
    }
}

struct Reposition<'b> {
    route: &'b Route,
    gain: f64,
    role: Role,
}

struct Mover<'b, 'a> {
    c: &'b Context<'a>,
    player: &'b FieldPlayer,
    routes: &'b Routes,
}

#[derive(Clone, Copy)]
struct Stake {
    gain: f64,
    fall: f64,
    floor: f64,
}

impl<'b> Mover<'b, '_> {
    fn gain_along(&self, route: &Route, stake: Stake) -> Option<f64> {
        let Stake { gain, fall, floor } = stake;
        let fed = move_feeding_cost(self.c, self.player, route.to);
        if fall >= 0.0 && gain.max(0.0) * SAFE_MARGIN - fed <= floor {
            return None;
        }
        let price = route.chance() * gain - fall_risk(route) * fall - fed;
        (price > floor).then_some(price)
    }

    fn fall(&self) -> f64 {
        self.c.turnover + self.c.w.own_down
    }

    fn role_route(&self, roles: &RoleValues) -> Option<Reposition<'b>> {
        let Self { c, player, routes } = self;
        let is_prone = player.is(Status::Prone);
        let here = if is_prone {
            -c.w.stand_up
        } else {
            roles.worth_at(c, player, player.at)
        };
        let mut best: Option<Reposition> = None;
        for square in &roles.top {
            let Some(route) = routes.get(square.at) else {
                continue;
            };
            let floor = best.as_ref().map_or(LEAST_GAIN, |best| best.gain);
            let stake = Stake {
                gain: roles.worth_at(c, player, square.at) - here,
                fall: self.fall(),
                floor,
            };
            if let Some(gain) = self.gain_along(route, stake) {
                best = Some(Reposition {
                    route,
                    gain,
                    role: square.role,
                });
            }
        }
        best
    }

    fn chase_route(&self, held: impl FnOnce() -> f64) -> Option<Reposition<'b>> {
        let Self { c, player, routes } = self;
        let target = chase_target(c, player)?;
        let now = distance(player.at, target);
        if now <= FAR_FROM_BALL {
            return None;
        }
        let least = LEAST_GAIN + held();
        let mut best: Option<Reposition> = None;
        for route in routes
            .iter()
            .filter(|route| c.board.marks_at(route.to) == 0)
        {
            let floor = best.as_ref().map_or(least, |best| best.gain);
            let gain = f64::from(now - distance(route.to, target)) * 0.5;
            if let Some(gain) = self.gain_along(
                route,
                Stake {
                    gain,
                    fall: self.fall(),
                    floor,
                },
            ) {
                best = Some(Reposition {
                    route,
                    gain,
                    role: Role::Chase,
                });
            }
        }
        best
    }

    fn withdrawal_route(&self) -> Option<Reposition<'b>> {
        let Self { c, player, routes } = self;
        if c.goal != Goal::Protect {
            return None;
        }
        let here = exposure_cost(c, player, player.at);
        if here == 0.0 {
            return None;
        }
        let fall = c.turnover + injury_risk_value(c, player);
        let mut best: Option<Reposition> = None;
        for route in routes.iter() {
            let floor = best.as_ref().map_or(0.0, |best| best.gain);
            let gain = here - exposure_cost(c, player, route.to);
            if let Some(gain) = self.gain_along(route, Stake { gain, fall, floor }) {
                best = Some(Reposition {
                    route,
                    gain,
                    role: Role::Safety,
                });
            }
        }
        best
    }
}

fn chase_target(c: &Context, player: &FieldPlayer) -> Option<Square> {
    let ball = first_ball(&c.board);
    let is_ours = matches!(ball, BallView::Carried { carrier, .. } if carrier.team == c.board.us);
    if !standing(player) || (c.board.turns_left == 0 && is_ours) {
        return None;
    }
    ball.at()
}

fn stand_up_activation(c: &Context, player: &FieldPlayer) -> Option<Activation> {
    let can_rise = player.is(Status::Prone) && c.available.allows(player.id, Action::Move);
    can_rise.then(|| Activation {
        player: player.clone(),
        action: Action::Move,
        intent: Intent::StandUp,
        tier: Tier::Support,
        value: c.w.stand_up,
        own: None,
        rolls: Vec::new(),
    })
}

fn does_reposition(c: &Context, player: &FieldPlayer) -> bool {
    carrier_of(&c.board).is_none_or(|carrier| carrier.id != player.id) && !hungry(c, player)
}

#[must_use]
pub fn reposition_activation(
    c: &Context,
    player: &FieldPlayer,
    squares: &[RoleSquare],
) -> Vec<Activation> {
    if !does_reposition(c, player) {
        return Vec::new();
    }
    let routes = c.move_routes(player);
    let mover = Mover {
        c,
        player,
        routes: &routes,
    };
    let does_catch = can_carry(player);
    let open = || {
        squares
            .iter()
            .filter(|square| does_catch || square.role != Role::Receiver)
    };
    let parked = || {
        RoleValues::of(player.id, open().filter(|square| square.role == Role::Park)).at(player.at)
    };
    let roles = RoleValues::of(player.id, open());
    let best = mover
        .role_route(&roles)
        .or_else(|| mover.chase_route(parked));
    let gain = best.as_ref().map_or(0.0, |best| best.gain);
    let selected = mover
        .withdrawal_route()
        .filter(|withdrawal| withdrawal.gain > gain)
        .or(best);
    let Some(Reposition { route, gain, role }) = selected else {
        return stand_up_activation(c, player).into_iter().collect();
    };
    Vec::from([Activation {
        player: player.clone(),
        action: Action::Move,
        intent: Intent::Reposition {
            role,
            route: route.clone(),
            partner: None,
        },
        tier: tier_for(route.chance(), c.w.safe_move, Tier::Support),
        value: gain,
        own: None,
        rolls: route.rolls(),
    }])
}
