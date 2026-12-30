use alloc::{boxed::Box, format, vec::Vec};

use crate::{
    events::{
        BallPlaced, Event, FollowUpData, PlayerMoved, PlayerPushedIntoCrowd, PushedBy,
        SkillTriggered,
    },
    game::{Flow, Match, Task},
    ids::PlayerId,
    inducements::match_inducements::trapdoor_opens,
    managers::{
        block_activation::{Vacated, crowd_surf_step, end_pushed_block, follow_up_crowd_surf},
        block_manager_base::knock_down_target,
        block_operations::fall_into_pit,
        push_chain::{FollowUpStep, follow_up_step},
    },
    operations::{
        armour_operation::{Armour, armour},
        bounce_operation::{Bounce, bounce, drop_from},
        crowd_injury_operation::{CrowdFall, CrowdInjury, Trapdoor, add_crowd_injury},
        in_order_operation::{add_next_from_rest, from_rest, queue_in_order},
    },
    rules::{
        balls::{ball_at, mark_stray, place_ball},
        player_location::{SewerFall, drop_into_sewer_pit},
    },
    skill::Skill,
    square::Square,
    state::{
        blocks::{
            ChainLanding, CrowdExit, HeldPush, HeldStep, LandedPush, PushChain, PushLink,
            PushedTarget,
        },
        turn::BallId,
        words::ConditionKind,
    },
};

pub fn release_held_knock_down(
    m: &mut Match,
    attacker: PlayerId,
    finish: impl FnOnce(&mut Match) -> Flow + 'static,
) -> Flow<bool> {
    let held = m
        .blocks
        .held_knock_down
        .take_if(|held| held.landing.pushed_by == attacker);
    let Some(held) = held else {
        return Ok(false);
    };
    from_rest(m, |m| {
        settle(m, held)?;
        m.when_idle(finish);
        Ok(())
    })?;
    Ok(true)
}

pub(super) fn apply_chain(m: &mut Match, chain: &PushChain) -> Flow {
    m.blocks.chain = None;
    let Some(&first) = chain.links.first() else {
        return Ok(());
    };
    let knock_down = chain.knock_down_defender;
    if chain.eye_gouge {
        eye_gouge(m, chain.attacker, first.player)?;
    }
    if let Some(pit) = first.pit.filter(|_| knock_down) {
        return knock_into_pit(
            m,
            chain,
            (
                first.player,
                SewerFall {
                    from: first.from,
                    pit,
                },
            ),
        );
    }
    let Some(to) = first.to else {
        let settle = land_holding(m, chain, (crowd_surf_step(m, chain), None))?;
        return follow_up_crowd_surf(
            m,
            chain,
            Vacated {
                square: first.from,
                settle,
            },
        );
    };
    let target = PushedTarget {
        player: first.player,
        to,
        knock_down,
        strip_ball: chain.strip_ball,
    };
    let settle = land_holding(m, chain, (follow_up_step(chain), Some(target)))?;
    end_pushed_block(m, chain, (first, settle))
}

struct Landing {
    step: FollowUpStep,
    steps: Vec<HeldStep>,
    chain: ChainLanding,
}

impl Landing {
    fn awaits_follow_up(&self) -> Option<bool> {
        (self.step == FollowUpStep::Asked).then_some(true)
    }

    fn later(&mut self, m: &mut Match, step: HeldStep) -> Flow {
        if self.step == FollowUpStep::None {
            return take_step(m, &mut self.chain, step);
        }
        self.steps.push(step);
        Ok(())
    }
}

fn land_holding(
    m: &mut Match,
    chain: &PushChain,
    (step, target): (FollowUpStep, Option<PushedTarget>),
) -> Flow<Task> {
    let landing = ChainLanding {
        pushed_by: chain.attacker,
        fell_through: Vec::new(),
        landed_on_loose_ball: Vec::new(),
        stray_ball: None,
    };
    let mut landing = Landing {
        step,
        steps: Vec::new(),
        chain: landing,
    };
    for (place, link) in chain.links.iter().enumerate().rev() {
        land_link(
            m,
            &mut landing,
            (
                *link,
                if place == 0 {
                    target_of(chain)
                } else {
                    Pushed::Along
                },
            ),
        )?;
    }
    let held = HeldPush {
        steps: landing.steps,
        landing: landing.chain,
        target,
    };
    match step {
        FollowUpStep::Asked => m.blocks.held_knock_down = Some(held),
        FollowUpStep::Forced => return Ok(Box::new(move |m| settle(m, held))),
        FollowUpStep::None => settle(m, held)?,
    }
    Ok(Box::new(|_| Ok(())))
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Pushed {
    Down,
    Back,
    Along,
}

const fn target_of(chain: &PushChain) -> Pushed {
    if chain.knock_down_defender {
        Pushed::Down
    } else {
        Pushed::Back
    }
}

fn knock_into_pit(m: &mut Match, chain: &PushChain, (player, fall): (PlayerId, SewerFall)) -> Flow {
    let mut after = drop_on(m, Some(fall.from));
    after.push(Box::new(move |m| fall_into_pit(m, player, fall)));
    knock_down_on_square(
        m,
        (chain.attacker, player),
        Around {
            before: Vec::new(),
            after,
        },
    )?;
    follow_up_crowd_surf(
        m,
        chain,
        Vacated {
            square: fall.from,
            settle: Box::new(|_| Ok(())),
        },
    )
}

fn eye_gouge(m: &mut Match, attacker: PlayerId, target: PlayerId) -> Flow {
    let gouged = m.player_mut(target)?;
    gouged.add_condition(ConditionKind::EyeGouged, None);
    let effect = format!(
        "Eye Gouge: {} cannot assist until next activated",
        gouged.name()
    );
    m.emit(Event::SkillTriggered(SkillTriggered::of(
        attacker,
        Skill::EyeGouge,
        effect,
    )))
}

fn land_link(m: &mut Match, landing: &mut Landing, (link, pushed): (PushLink, Pushed)) -> Flow {
    let PushLink { player, from, .. } = link;
    let Some(to) = link.to else {
        return leave_the_pitch(m, landing, (link, pushed));
    };
    let falls = pushed == Pushed::Down;
    let by = landing.chain.pushed_by;
    m.player_mut(player)?.at = Some(to);
    let resting = ball_at(m, to);
    let carried_ball = carry_ball(m, landing, link)?;
    let on_loose_ball = !carried_ball && resting.is_some();
    if on_loose_ball {
        landing.chain.landed_on_loose_ball.push(player);
    }
    if on_loose_ball && !falls {
        landing.later(m, HeldStep::Bounce { at: to, ball: None })?;
    }
    let path = Vec::from([from, to]);
    let is_target = pushed != Pushed::Along;
    let awaits_follow_up = landing.awaits_follow_up();
    m.emit(Event::PlayerMoved(PlayerMoved {
        follow_up: awaits_follow_up
            .filter(|_| is_target)
            .map(|_| FollowUpData {
                attacker: by,
                target: from,
            }),
        awaits_follow_up,
        pushed: Some(PushedBy {
            by,
            blocked: is_target,
        }),
        ball_from: carried_ball.then_some(from),
        ball_path: carried_ball.then(|| path.clone()),
        ..PlayerMoved::along(player, (from, to), path)
    }))?;
    landing.later(
        m,
        HeldStep::Land(LandedPush {
            player,
            to,
            carried_ball,
            on_loose_ball,
            falls,
            resting,
        }),
    )
}

fn after_landing(m: &mut Match, landing: &mut ChainLanding, landed: LandedPush) -> Flow {
    let LandedPush {
        player,
        to,
        carried_ball,
        on_loose_ball,
        falls,
        resting,
    } = landed;
    if fall_through_trapdoor(m, landed)? {
        landing.fell_through.push(player);
        return Ok(());
    }
    if carried_ball && falls {
        landing.stray_ball = resting;
    } else if carried_ball && let Some(ball) = resting {
        add_bounce(
            m,
            Bounce {
                ball: Some(ball),
                ..Bounce::at(to)
            },
        )?;
    }
    if falls || on_loose_ball {
        return Ok(());
    }
    m.check_for_touchdown(player).map(|_| ())
}

fn add_bounce(m: &mut Match, op: Bounce) -> Flow {
    add_next_from_rest(m, Box::new(move |m| bounce(m, op)))
}

fn take_step(m: &mut Match, landing: &mut ChainLanding, step: HeldStep) -> Flow {
    match step {
        HeldStep::Bounce { at, ball } => add_bounce(
            m,
            Bounce {
                ball,
                ..Bounce::at(at)
            },
        ),
        HeldStep::Crowd(CrowdExit {
            player,
            exit_square,
            ball,
            is_turnover,
        }) => {
            let pushed_by = Some(landing.pushed_by);
            let fall = CrowdFall {
                is_turnover,
                trapdoor: None,
                carried_ball: Some(ball.is_some()),
                ball,
                pushed_by,
            };
            add_crowd_injury(
                m,
                CrowdInjury {
                    player,
                    exit_square,
                    fall,
                },
            )
        }
        HeldStep::Land(landed) => after_landing(m, landing, landed),
        HeldStep::PitTurnover => m.trigger_turnover("Fell into a Sewer Pit"),
    }
}

fn settle(m: &mut Match, held: HeldPush) -> Flow {
    let HeldPush {
        steps,
        mut landing,
        target,
    } = held;
    for step in steps {
        take_step(m, &mut landing, step)?;
    }
    target.map_or(Ok(()), |target| settle_pushed_target(m, &landing, target))
}

fn leave_the_pitch(
    m: &mut Match,
    landing: &mut Landing,
    (link, pushed): (PushLink, Pushed),
) -> Flow {
    let PushLink {
        player, from, pit, ..
    } = link;
    let ball = ball_at(m, from);
    let is_own = m.active_team == Some(m.player(player)?.team);
    if let Some(pit) = pit {
        drop_into_sewer_pit(m, player, SewerFall { from, pit })?;
        if let Some(ball) = ball {
            place_ball(m, ball, Some(pit))?;
            landing.later(
                m,
                HeldStep::Bounce {
                    at: pit,
                    ball: Some(ball),
                },
            )?;
        }
        return if is_own {
            landing.later(m, HeldStep::PitTurnover)
        } else {
            Ok(())
        };
    }
    m.player_mut(player)?.at = None;
    if let Some(ball) = ball {
        place_ball(m, ball, None)?;
    }
    let awaits_follow_up = landing.awaits_follow_up();
    m.emit(Event::PlayerPushedIntoCrowd(PlayerPushedIntoCrowd {
        player,
        exit_square: from,
        into: link.crowd.unwrap_or(from),
        pushed: Some(PushedBy {
            by: landing.chain.pushed_by,
            blocked: pushed != Pushed::Along,
        }),
        awaits_follow_up,
    }))?;
    landing.later(
        m,
        HeldStep::Crowd(CrowdExit {
            player,
            exit_square: from,
            ball,
            is_turnover: is_own,
        }),
    )
}

pub(super) fn armour_task(hit: Armour) -> Task {
    Box::new(move |m| armour(m, hit))
}

fn carry_ball(m: &mut Match, landing: &Landing, link: PushLink) -> Flow<bool> {
    let Some((ball, to)) = ball_at(m, link.from).zip(link.to) else {
        return Ok(false);
    };
    if let Some(resting) = ball_at(m, to) {
        mark_stray(m, resting)?;
    }
    place_ball(m, ball, Some(to))?;
    let awaits_follow_up = landing.awaits_follow_up();
    m.emit(Event::BallPlaced(BallPlaced {
        x: to.column(),
        y: to.row(),
        awaits_follow_up,
    }))?;
    Ok(true)
}

fn fall_through_trapdoor(m: &mut Match, landed: LandedPush) -> Flow<bool> {
    let LandedPush {
        player,
        to,
        carried_ball,
        on_loose_ball,
        falls,
        ..
    } = landed;
    if !trapdoor_opens(m, player, to)? {
        return Ok(false);
    }
    m.player_mut(player)?.at = None;
    if on_loose_ball && falls {
        add_bounce(m, Bounce::at(to))?;
    }
    let is_turnover = m.active_team == Some(m.player(player)?.team);
    let fall = CrowdFall {
        is_turnover,
        trapdoor: Some(Trapdoor { carried_ball }),
        ..CrowdFall::default()
    };
    add_crowd_injury(
        m,
        CrowdInjury {
            player,
            exit_square: to,
            fall,
        },
    )?;
    Ok(true)
}

fn settle_pushed_target(m: &mut Match, landing: &ChainLanding, target: PushedTarget) -> Flow {
    let PushedTarget {
        player,
        to,
        knock_down,
        strip_ball,
    } = target;
    if landing.fell_through.contains(&player) {
        return Ok(());
    }
    if !knock_down {
        let is_stripped = strip_ball && ball_at(m, to).is_some();
        return if is_stripped {
            add_bounce(m, Bounce::at(to))
        } else {
            Ok(())
        };
    }
    let is_on_loose_ball = landing.landed_on_loose_ball.contains(&player);
    let underfoot = if is_on_loose_ball {
        ball_at(m, to)
    } else {
        landing.stray_ball
    };
    let before = underfoot.map(|ball| {
        bounce_task(Bounce {
            ball: Some(ball),
            ..Bounce::at(to)
        })
    });
    let after = if is_on_loose_ball {
        Vec::new()
    } else {
        drop_on(m, Some(to))
    };
    knock_down_on_square(
        m,
        (landing.pushed_by, player),
        Around {
            before: before.into_iter().collect(),
            after,
        },
    )
}

fn bounce_task(op: Bounce) -> Task {
    Box::new(move |m| bounce(m, op))
}

pub(super) fn drop_on(m: &Match, square: Option<Square>) -> Vec<Task> {
    let ball: Option<BallId> = ball_at(m, square);
    square
        .zip(ball)
        .map(|(square, ball)| bounce_task(drop_from(&m.format, square, ball)))
        .into_iter()
        .collect()
}

pub(super) struct Around {
    pub(super) before: Vec<Task>,
    pub(super) after: Vec<Task>,
}

pub(super) fn knock_down_on_square(
    m: &mut Match,
    (attacker, defender): (PlayerId, PlayerId),
    around: Around,
) -> Flow {
    knock_down_target(m, defender)?;
    if m.player(attacker)?.has(Skill::PileDriver) {
        m.blocks.pile_driver_targets.set(attacker, defender);
    }
    let Around {
        before: mut operations,
        after,
    } = around;
    operations.push(armour_task(Armour::by(defender, attacker)));
    operations.extend(after);
    queue_in_order(m, operations)
}
