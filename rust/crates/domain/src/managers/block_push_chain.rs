use alloc::{format, vec::Vec};

use super::push_landing::{Around, apply_chain, armour_task, drop_on, knock_down_on_square};
use crate::{
    events::{Event, PlayerPushedIntoWall, PushTier, SelectPushDirection, SkillTriggered},
    game::{Flow, Match, Task},
    ids::PlayerId,
    managers::{
        block_activation::{Frenzy, FrenzyTarget, frenzy},
        block_manager_base::{
            is_ball_and_chain, is_blitz_block, is_multiple_blocker, is_on_ball, knock_down_target,
        },
        block_operations::finish_block,
        push_chain::{
            PushOptions, PushSquares, after_push, allows_follow_up, get_grab_push_options,
            get_push_options, is_pow, side_step_changes_push,
        },
    },
    operations::{
        armour_operation::Armour,
        in_order_operation::{from_rest, queue_in_order},
    },
    rules::pitch_squares::{PushLanding, barricade_between, push_landing_at},
    skill::Skill,
    skills::{
        contexts::PushContext,
        folds::{block_participants, fold_push},
    },
    square::Square,
    state::{
        blocks::{PushChain, PushLink},
        words::{BlockFace, ConditionKind},
    },
};

const FALLS_AT_THE_WALL_ON: i32 = 4;

#[derive(Clone, Copy)]
pub(crate) struct Push {
    pub(crate) attacker: PlayerId,
    pub(crate) defender: PlayerId,
    pub(crate) result: BlockFace,
    pub(crate) knock_down: bool,
}

#[derive(Clone, Copy)]
struct Refused {
    push: Push,
    has_second_block: bool,
}

fn push_context(m: &Match, push: Push) -> PushContext {
    let Push {
        attacker,
        defender,
        result,
        knock_down,
    } = push;
    PushContext {
        attacker,
        pushed: defender,
        result,
        is_blitz: is_blitz_block(m, attacker),
        pushed_has_ball: is_on_ball(m, defender),
        knock_down_defender: knock_down,
        blocker_ignores_reactions: false,
        chain_push: false,
        refused: false,
        prevent_follow_up: false,
        strip_ball: false,
        eye_gouge: false,
        grab_push: false,
        side_step_push: false,
        side_step_choice: side_step_choice(
            m,
            m.find(attacker).and_then(|attacker| attacker.at),
            defender,
        ),
        force_follow_up: false,
        triggers: Vec::new(),
    }
}

pub(crate) fn begin_push(m: &mut Match, push: Push) -> Flow {
    let Push {
        attacker,
        defender,
        result,
        knock_down,
    } = push;
    let mut ctx = push_context(m, push);
    constrain_push(m, &mut ctx)?;
    fold_push(m, &block_participants(m, attacker, defender), &mut ctx)?;
    m.announce(core::mem::take(&mut ctx.triggers))?;
    let is_frenzied = m.player(attacker)?.has(Skill::Frenzy)
        && !is_multiple_blocker(m, attacker)
        && !ctx.prevent_follow_up;
    let has_second_block = is_frenzied && m.blocks.frenzy_extra_for != Some(attacker);
    if ctx.refused {
        return resolve_refused_push(
            m,
            Refused {
                push,
                has_second_block,
            },
        );
    }
    let chain = PushChain {
        attacker,
        result,
        knock_down_defender: knock_down,
        prevent_follow_up: ctx.prevent_follow_up,
        strip_ball: ctx.strip_ball,
        eye_gouge: ctx.eye_gouge,
        grab_push: ctx.grab_push,
        side_step_push: ctx.side_step_push,
        blocker_ignores_reactions: ctx.blocker_ignores_reactions,
        force_follow_up: ctx.force_follow_up || is_frenzied,
        frenzy: has_second_block,
        links: Vec::new(),
    };
    let pusher = m.player(attacker)?.at;
    request_push_decision(m, chain, (pusher, defender))
}

fn constrain_push(m: &mut Match, ctx: &mut PushContext) -> Flow {
    let PushContext {
        attacker,
        pushed: defender,
        ..
    } = *ctx;
    if m.player(defender)?.has_condition(ConditionKind::Rooted) {
        ctx.refused = true;
        let effect = "Rooted: cannot be pushed back";
        m.emit(Event::SkillTriggered(SkillTriggered::of(
            defender,
            Skill::TakeRoot,
            effect,
        )))?;
    }
    if m.player(attacker)?.has_condition(ConditionKind::Rooted) || is_multiple_blocker(m, attacker)
    {
        ctx.prevent_follow_up = true;
    }
    if is_ball_and_chain(m, attacker) {
        ctx.prevent_follow_up = false;
        ctx.force_follow_up = true;
    }
    Ok(())
}

fn resolve_refused_push(m: &mut Match, refused: Refused) -> Flow {
    let Refused {
        push:
            Push {
                attacker,
                defender,
                knock_down,
                ..
            },
        has_second_block,
    } = refused;
    if knock_down {
        let after = drop_on(m, m.player(defender)?.at);
        knock_down_on_square(
            m,
            (attacker, defender),
            Around {
                before: Vec::new(),
                after,
            },
        )?;
    }
    if has_second_block && !knock_down {
        let op = Frenzy {
            attacker,
            defender,
            target: FrenzyTarget::Standing,
        };
        return m.add(move |m| frenzy(m, op, None));
    }
    finish_block(m, attacker)
}

pub fn start_ball_and_chain_push(m: &mut Match, attacker: PlayerId, pushed: PlayerId) -> Flow {
    let from = m.player(attacker)?.at;
    if from.is_none() || m.player(pushed)?.at.is_none() {
        return Ok(());
    }
    let chain = PushChain {
        force_follow_up: true,
        ..plain_chain(attacker, BlockFace::Push)
    };
    request_push_decision(m, chain, (from, pushed))
}

const fn plain_chain(attacker: PlayerId, result: BlockFace) -> PushChain {
    PushChain {
        attacker,
        result,
        knock_down_defender: is_pow(result),
        prevent_follow_up: false,
        strip_ball: false,
        eye_gouge: false,
        grab_push: false,
        side_step_push: false,
        blocker_ignores_reactions: false,
        force_follow_up: false,
        frenzy: false,
        links: Vec::new(),
    }
}

struct Offered {
    push: PushOptions,
    is_any_square: bool,
}

fn offered_squares(m: &Match, chain: &PushChain, (from, pushed): (Square, Square)) -> Offered {
    let is_occupied = |square| m.player_at(square).is_some();
    let squares = PushSquares {
        format: &m.format,
        pushed,
        is_occupied: &is_occupied,
    };
    let may_pick_any = (chain.grab_push && chain.links.is_empty()) || chain.side_step_push;
    let options = if may_pick_any {
        get_grab_push_options(squares)
    } else {
        Vec::new()
    };
    if options.is_empty() {
        return Offered {
            push: get_push_options(squares, from),
            is_any_square: false,
        };
    }
    Offered {
        push: PushOptions {
            options,
            tier: PushTier::Open,
        },
        is_any_square: true,
    }
}

fn announce_open_push(m: &mut Match, holder: PlayerId, skill: Skill) -> Flow {
    let effect = format!(
        "{skill}: this push is offered among all open adjacent squares, not just the usual three"
    );
    m.emit(Event::SkillTriggered(SkillTriggered::of(
        holder, skill, effect,
    )))
}

fn request_push_decision(
    m: &mut Match,
    chain: PushChain,
    pushing: (Option<Square>, PlayerId),
) -> Flow {
    let (pusher, defender) = pushing;
    let attacker = chain.attacker;
    let Some((pusher, at)) = pusher.zip(m.player(defender)?.at) else {
        return Ok(());
    };
    let Offered {
        push,
        is_any_square,
    } = offered_squares(m, &chain, (pusher, at));
    let is_side_step = chain.side_step_push && is_any_square;
    let holder = if is_side_step { defender } else { attacker };
    let request = SelectPushDirection {
        defender,
        attacker,
        valid_directions: push.options,
        can_follow_up: allows_follow_up(chain.result) && !chain.prevent_follow_up,
        result_type: Some(chain.result.word().into()),
        after_push: Some(after_push(&chain)),
        chooser: Some(m.player(holder)?.team),
        push_tier: Some(push.tier),
    };
    m.blocks.chain = Some(chain);
    if is_any_square {
        announce_open_push(
            m,
            holder,
            if is_side_step {
                Skill::Sidestep
            } else {
                Skill::Grab
            },
        )?;
    }
    m.emit(Event::SelectPushDirection(request))
}

#[derive(Clone, Copy, Debug)]
pub struct ExecutePushArgs {
    pub attacker: PlayerId,
    pub defender: PlayerId,
    pub direction: Square,
    pub result: BlockFace,
}

pub fn execute_push(m: &mut Match, args: ExecutePushArgs) -> Flow {
    from_rest(m, |m| push_towards(m, args))
}

fn push_towards(m: &mut Match, args: ExecutePushArgs) -> Flow {
    let ExecutePushArgs {
        attacker,
        defender,
        direction,
        result,
    } = args;
    let Some(from) = m.player(defender)?.at else {
        return Ok(());
    };
    let mut chain = m
        .blocks
        .chain
        .clone()
        .unwrap_or_else(|| plain_chain(attacker, result));
    let link = PushLink {
        player: defender,
        from,
        to: None,
        pit: None,
        crowd: None,
    };
    let link = match push_landing_at(&m.format, from, direction) {
        PushLanding::Wall => return push_into_wall(m, &chain, (link, direction)),
        PushLanding::Crowd => PushLink {
            crowd: Some(direction),
            ..link
        },
        PushLanding::Pit => PushLink {
            pit: Some(direction),
            ..link
        },
        PushLanding::Pitch => PushLink {
            to: Some(direction),
            ..link
        },
    };
    chain.links.push(link);
    m.blocks.chain = Some(chain.clone());
    let occupant = link
        .to
        .and_then(|to| m.player_at(to))
        .map(|occupant| occupant.id);
    match occupant.filter(|occupant| *occupant != defender) {
        Some(occupant) => push_on(m, chain, (from, occupant)),
        None => apply_chain(m, &chain),
    }
}

fn push_on(m: &mut Match, chain: PushChain, (from, occupant): (Square, PlayerId)) -> Flow {
    let push = Push {
        attacker: chain.attacker,
        defender: occupant,
        result: chain.result,
        knock_down: false,
    };
    let mut ctx = PushContext {
        blocker_ignores_reactions: chain.blocker_ignores_reactions,
        chain_push: true,
        side_step_choice: side_step_choice(m, Some(from), occupant),
        ..push_context(m, push)
    };
    fold_push(m, &[occupant], &mut ctx)?;
    m.announce(core::mem::take(&mut ctx.triggers))?;
    if ctx.refused {
        return refuse_chain(m, &chain);
    }
    let chain = PushChain {
        side_step_push: ctx.side_step_push,
        ..chain
    };
    request_push_decision(m, chain, (Some(from), occupant))
}

fn side_step_choice(m: &Match, from: Option<Square>, pushed: PlayerId) -> bool {
    let is_occupied = |square| m.player_at(square).is_some();
    let squares = from.zip(m.find(pushed).and_then(|pushed| pushed.at));
    squares.is_some_and(|(from, pushed)| {
        side_step_changes_push(
            PushSquares {
                format: &m.format,
                pushed,
                is_occupied: &is_occupied,
            },
            from,
        )
    })
}

fn blocked_push(chain: &PushChain, defender: PlayerId) -> Push {
    Push {
        attacker: chain.attacker,
        defender,
        result: chain.result,
        knock_down: chain.knock_down_defender,
    }
}

fn refuse_chain(m: &mut Match, chain: &PushChain) -> Flow {
    m.blocks.chain = None;
    let Some(first) = chain.links.first() else {
        return Ok(());
    };
    resolve_refused_push(
        m,
        Refused {
            push: blocked_push(chain, first.player),
            has_second_block: chain.frenzy,
        },
    )
}

fn push_into_wall(m: &mut Match, chain: &PushChain, (link, wall): (PushLink, Square)) -> Flow {
    m.blocks.chain = None;
    let PushLink {
        player: pushed,
        from: square,
        ..
    } = link;
    let attacker = chain.attacker;
    let defender = chain.links.first().map_or(pushed, |first| first.player);
    let is_defender = pushed == defender;
    let is_knocked_down = chain.knock_down_defender && is_defender;
    let fell = is_knocked_down || fails_at_the_wall(m, square, wall)?;
    m.emit(Event::PlayerPushedIntoWall(PlayerPushedIntoWall {
        player: pushed,
        square,
        wall,
        fell,
    }))?;
    if fell {
        knock_down_against_wall(m, chain, link)?;
    }
    if is_knocked_down {
        return finish_block(m, attacker);
    }
    let has_second_block = chain.frenzy && !(fell && is_defender);
    resolve_refused_push(
        m,
        Refused {
            push: blocked_push(chain, defender),
            has_second_block,
        },
    )
}

fn fails_at_the_wall(m: &mut Match, square: Square, wall: Square) -> Flow<bool> {
    let is_barricade = barricade_between(&m.format, square, wall);
    let reason = if is_barricade {
        "Pushed into the Barricade"
    } else {
        "Pushed into the Wall"
    };
    Ok(m.roll_d6(reason, None)? >= FALLS_AT_THE_WALL_ON)
}

fn knock_down_against_wall(m: &mut Match, chain: &PushChain, link: PushLink) -> Flow {
    let player = link.player;
    let is_the_block = chain.knock_down_defender
        && chain
            .links
            .first()
            .is_none_or(|first| first.player == player);
    knock_down_target(m, player)?;
    let armour_modifier = if is_the_block {
        m.format.rules.armour.wall_push
    } else {
        0
    };
    let hit = Armour {
        armour_modifier,
        ..Armour::by(player, chain.attacker)
    };
    let mut operations: Vec<Task> = Vec::from([armour_task(hit)]);
    operations.extend(drop_on(m, m.player(player)?.at));
    queue_in_order(m, operations)
}
