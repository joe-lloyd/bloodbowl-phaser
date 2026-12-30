use alloc::{format, sync::Arc, vec::Vec};

use crate::{
    controllers::catch_controller::count_marking_opponents,
    events::{BallPickup, Event, Rolled},
    game::{Flow, Match, fault},
    ids::PlayerId,
    inducements::souvenir_modifiers::{SouvenirRoll, souvenir_modifier},
    json::Json,
    kickoff::ball_conditions::pick_up_modifier,
    operations::{
        agility_test_operation::{AgilityTest, agility_test},
        bounce_operation::{Bounce, bounce},
    },
    rolls::{Check, Checked},
    rules::{balls::resting_ball, secure_ball::is_securing_ball},
    skills::{
        contexts::PickupContext,
        folds::{Involved, adjacent_standing_of, fold_pickup, gather_participants},
        rerolls::{WithRerollOfferArgs, with_reroll_offer},
    },
    square::Square,
    state::{player::Player, questions::RollKind, words::Stat},
};

const SECURE_TARGET: i32 = 2;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Pickup {
    pub player: PlayerId,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Way {
    PickUp,
    Secure,
}

impl Way {
    const fn target(self, agility: i32) -> i32 {
        match self {
            Self::PickUp => agility,
            Self::Secure => SECURE_TARGET,
        }
    }

    const fn notification(self, is_success: bool) -> &'static str {
        match (self, is_success) {
            (Self::PickUp, true) => "Pickup Successful!",
            (Self::PickUp, false) => "Pickup Failed!",
            (Self::Secure, true) => "Ball secured!",
            (Self::Secure, false) => "Failed to secure the ball!",
        }
    }

    const fn turnover(self) -> &'static str {
        match self {
            Self::PickUp => "Failed Pickup",
            Self::Secure => "Failed Secure the Ball",
        }
    }
}

fn pickup_context(m: &Match, player: &Player, way: Way) -> PickupContext {
    let opponents: Vec<&Player> = m.opponents_of(player.team).collect();
    let marking = count_marking_opponents(player.at, &opponents);
    let weather = pick_up_modifier(m);
    PickupContext {
        player: player.id,
        marking,
        weather,
        agility_test: way == Way::PickUp,
        modifiers: weather - marking + souvenir_modifier(m, player.id, SouvenirRoll::PickUp),
        auto_fail: false,
        triggers: Vec::new(),
    }
}

fn fail_outright(m: &mut Match, player: PlayerId) -> Flow<(bool, i32)> {
    let picker = m.player(player)?;
    let roll_type = format!("Pickup ({})", picker.name());
    let rolled = Rolled {
        description: format!("{roll_type}: auto-fail"),
        roll_type,
        dice_type: "1d6".into(),
        value: Json::Whole(1),
        total: 1,
        result_state: "failure".into(),
        team: Some(picker.team),
        context: Some(Json::Record(
            [("automatic".into(), Json::Flag(true))].into(),
        )),
        seed: None,
    };
    m.emit(Event::DiceRoll(rolled))?;
    Ok((false, 1))
}

fn secure(m: &mut Match, player: PlayerId, modifier: i32) -> Flow<Checked> {
    let card = Arc::clone(&m.player(player)?.card);
    let mut roll = |m: &mut Match| {
        m.roll_skill_check(Check {
            reason: "Secure the Ball",
            target: SECURE_TARGET,
            modifier,
            player: Some(&card.name),
            team: None,
        })
    };
    let offer = WithRerollOfferArgs::of(player, RollKind::Pickup, &mut roll);
    with_reroll_offer(
        m,
        WithRerollOfferArgs {
            is_skill_allowed: false,
            roll_name: Some("Secure the Ball"),
            ..offer
        },
    )
}

fn roll_for_ball(m: &mut Match, ctx: &PickupContext, way: Way) -> Flow<(bool, i32)> {
    let PickupContext {
        player,
        modifiers,
        auto_fail,
        ..
    } = *ctx;
    if auto_fail {
        return fail_outright(m, player);
    }
    let checked = match way {
        Way::Secure => secure(m, player, modifiers)?,
        Way::PickUp => {
            let target_number = m.player(player)?.stats.get(Stat::Ag);
            let reroll_kind = RollKind::Pickup;
            agility_test(
                m,
                AgilityTest {
                    player,
                    test_name: "Pickup",
                    target_number,
                    modifiers,
                    reroll_kind,
                },
            )?
        }
    };
    Ok((checked.success, checked.roll))
}

fn reach_for_ball(m: &mut Match, player: PlayerId, way: Way) -> Flow<(bool, i32)> {
    let picker = m.player(player)?;
    let mut ctx = pickup_context(m, picker, way);
    let opponents: Vec<PlayerId> = m.opponents_of(picker.team).map(|rival| rival.id).collect();
    let near = picker
        .at
        .map_or_default(|at| adjacent_standing_of(m, at, &opponents));
    let participants = gather_participants(
        m,
        Involved {
            actor: player,
            target: None,
            others: &near,
        },
    );
    fold_pickup(m, &participants, &mut ctx)?;
    m.announce(core::mem::take(&mut ctx.triggers))?;
    roll_for_ball(m, &ctx, way)
}

fn square_of(m: &Match, player: PlayerId) -> Flow<Square> {
    m.player(player)?.at.map_or_else(
        || fault("the player reaching for the ball left the pitch"),
        Ok,
    )
}

pub fn pickup(m: &mut Match, op: Pickup) -> Flow<bool> {
    let player = op.player;
    if m.player(player)?.at.is_none() {
        return Ok(false);
    }
    let way = if is_securing_ball(m, player) {
        Way::Secure
    } else {
        Way::PickUp
    };
    let (success, roll) = reach_for_ball(m, player, way)?;
    m.emit(Event::Notification(way.notification(success).into()))?;
    let at = square_of(m, player)?;
    if success {
        m.place_ball(resting_ball(m, at), at)?;
    }
    let target = way.target(m.player(player)?.stats.get(Stat::Ag));
    m.emit(Event::BallPickup(BallPickup {
        player,
        success,
        roll,
        target,
    }))?;
    if success {
        m.check_for_touchdown(player)?;
    } else {
        m.add_next(move |m| bounce(m, Bounce::at(at)))?;
        m.trigger_turnover(way.turnover())?;
    }
    Ok(success)
}
