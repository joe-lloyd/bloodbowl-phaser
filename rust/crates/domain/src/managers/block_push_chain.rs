use alloc::{boxed::Box, format, vec::Vec};

use crate::{
    events::{
        BallPlaced, Event, FollowUpData, PlayerMoved, PlayerPushedIntoCrowd, PlayerPushedIntoWall, PushTier,
        PushedBy, SelectPushDirection, SkillTriggered,
    },
    game::{Flow, Match, Task},
    ids::PlayerId,
    inducements::match_inducements::trapdoor_opens,
    managers::{
        block_activation::{
            Frenzy, FrenzyTarget, Vacated, crowd_surf_step, end_pushed_block, follow_up_crowd_surf, frenzy,
        },
        block_manager_base::{is_ball_and_chain, is_blitz_block, is_multiple_blocker, is_on_ball, knock_down_target},
        block_operations::{fall_into_pit, finish_block},
        push_chain::{
            FollowUpStep, PushOptions, PushSquares, after_push, allows_follow_up, follow_up_step,
            get_grab_push_options, get_push_options, is_pow, side_step_changes_push,
        },
    },
    operations::{
        armour_operation::{Armour, armour},
        bounce_operation::{Bounce, bounce, drop_from},
        crowd_injury_operation::{CrowdFall, CrowdInjury, Trapdoor, add_crowd_injury},
        in_order_operation::{add_next_from_rest, from_rest, queue_in_order},
    },
    rules::{
        balls::{ball_at, mark_stray, place_ball},
        pitch_squares::{PushLanding, barricade_between, push_landing_at},
        player_location::{SewerFall, drop_into_sewer_pit},
    },
    skill::Skill,
    skills::{
        contexts::PushContext,
        folds::{block_participants, fold_push},
    },
    square::Square,
    state::{
        blocks::{ChainLanding, CrowdExit, HeldPush, HeldStep, LandedPush, PushChain, PushLink, PushedTarget},
        turn::BallId,
        words::{BlockFace, ConditionKind},
    },
};

const FALLS_AT_THE_WALL_ON: i32 = 4;

#[must_use]
pub fn awaits_choice(m: &Match) -> bool {
    let blocks = &m.blocks;
    blocks.pending_roll.is_some() || blocks.chain.is_some() || blocks.held_knock_down.is_some()
}

pub fn release_held_knock_down(
    m: &mut Match,
    attacker: PlayerId,
    finish: impl FnOnce(&mut Match) -> Flow + 'static,
) -> Flow<bool> {
    let held = m.blocks.held_knock_down.take_if(|held| held.landing.pushed_by == attacker);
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
    let Push { attacker, defender, result, knock_down } = push;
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
        side_step_choice: side_step_choice(m, m.find(attacker).and_then(|attacker| attacker.at), defender),
        force_follow_up: false,
        triggers: Vec::new(),
    }
}

pub(crate) fn begin_push(m: &mut Match, push: Push) -> Flow {
    let Push { attacker, defender, result, knock_down } = push;
    let mut ctx = push_context(m, push);
    constrain_push(m, &mut ctx)?;
    fold_push(m, &block_participants(m, attacker, defender), &mut ctx)?;
    m.announce(core::mem::take(&mut ctx.triggers))?;
    let is_frenzied =
        m.player(attacker)?.has(Skill::Frenzy) && !is_multiple_blocker(m, attacker) && !ctx.prevent_follow_up;
    let has_second_block = is_frenzied && m.blocks.frenzy_extra_for != Some(attacker);
    if ctx.refused {
        return resolve_refused_push(m, Refused { push, has_second_block });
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
    let PushContext { attacker, pushed: defender, .. } = *ctx;
    if m.player(defender)?.has_condition(ConditionKind::Rooted) {
        ctx.refused = true;
        let effect = "Rooted: cannot be pushed back";
        m.emit(Event::SkillTriggered(SkillTriggered::of(defender, Skill::TakeRoot, effect)))?;
    }
    if m.player(attacker)?.has_condition(ConditionKind::Rooted) || is_multiple_blocker(m, attacker) {
        ctx.prevent_follow_up = true;
    }
    if is_ball_and_chain(m, attacker) {
        ctx.prevent_follow_up = false;
        ctx.force_follow_up = true;
    }
    Ok(())
}

fn resolve_refused_push(m: &mut Match, refused: Refused) -> Flow {
    let Refused { push: Push { attacker, defender, knock_down, .. }, has_second_block } = refused;
    if knock_down {
        let after = drop_on(m, m.player(defender)?.at);
        knock_down_on_square(m, (attacker, defender), Around { before: Vec::new(), after })?;
    }
    if has_second_block && !knock_down {
        let op = Frenzy { attacker, defender, target: FrenzyTarget::Standing };
        return m.add(move |m| frenzy(m, op, None));
    }
    finish_block(m, attacker)
}

pub fn start_ball_and_chain_push(m: &mut Match, attacker: PlayerId, pushed: PlayerId) -> Flow {
    let pusher = m.player(attacker)?.at;
    if pusher.is_none() || m.player(pushed)?.at.is_none() {
        return Ok(());
    }
    let chain = PushChain { force_follow_up: true, ..plain_chain(attacker, BlockFace::Push) };
    request_push_decision(m, chain, (pusher, pushed))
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

fn offered_squares(m: &Match, chain: &PushChain, (pusher, pushed): (Square, Square)) -> Offered {
    let is_occupied = |square| m.player_at(square).is_some();
    let squares = PushSquares { format: &m.format, pushed, is_occupied: &is_occupied };
    let may_pick_any = (chain.grab_push && chain.links.is_empty()) || chain.side_step_push;
    let options = if may_pick_any { get_grab_push_options(squares) } else { Vec::new() };
    if options.is_empty() {
        return Offered { push: get_push_options(squares, pusher), is_any_square: false };
    }
    Offered { push: PushOptions { options, tier: PushTier::Open }, is_any_square: true }
}

fn announce_open_push(m: &mut Match, holder: PlayerId, skill: Skill) -> Flow {
    let effect =
        format!("{skill}: this push is offered among all open adjacent squares, not just the usual three");
    m.emit(Event::SkillTriggered(SkillTriggered::of(holder, skill, effect)))
}

fn request_push_decision(m: &mut Match, chain: PushChain, pushing: (Option<Square>, PlayerId)) -> Flow {
    let (pusher, defender) = pushing;
    let attacker = chain.attacker;
    let Some((pusher, at)) = pusher.zip(m.player(defender)?.at) else {
        return Ok(());
    };
    let Offered { push, is_any_square } = offered_squares(m, &chain, (pusher, at));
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
        announce_open_push(m, holder, if is_side_step { Skill::Sidestep } else { Skill::Grab })?;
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
    let ExecutePushArgs { attacker, defender, direction, result } = args;
    let Some(from) = m.player(defender)?.at else {
        return Ok(());
    };
    let mut chain = m.blocks.chain.clone().unwrap_or_else(|| plain_chain(attacker, result));
    let link = PushLink { player: defender, from, to: None, pit: None };
    let link = match push_landing_at(&m.format, from, direction) {
        PushLanding::Wall => return push_into_wall(m, &chain, (link, direction)),
        PushLanding::Crowd => link,
        PushLanding::Pit => PushLink { pit: Some(direction), ..link },
        PushLanding::Pitch => PushLink { to: Some(direction), ..link },
    };
    chain.links.push(link);
    m.blocks.chain = Some(chain.clone());
    let occupant = link.to.and_then(|to| m.player_at(to)).map(|occupant| occupant.id);
    match occupant.filter(|occupant| *occupant != defender) {
        Some(occupant) => push_on(m, chain, (from, occupant)),
        None => apply_chain(m, &chain),
    }
}

fn push_on(m: &mut Match, chain: PushChain, (from, occupant): (Square, PlayerId)) -> Flow {
    let push = Push { attacker: chain.attacker, defender: occupant, result: chain.result, knock_down: false };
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
    let chain = PushChain { side_step_push: ctx.side_step_push, ..chain };
    request_push_decision(m, chain, (Some(from), occupant))
}

fn side_step_choice(m: &Match, pusher: Option<Square>, pushed: PlayerId) -> bool {
    let is_occupied = |square| m.player_at(square).is_some();
    let squares = pusher.zip(m.find(pushed).and_then(|pushed| pushed.at));
    squares.is_some_and(|(pusher, pushed)| {
        side_step_changes_push(PushSquares { format: &m.format, pushed, is_occupied: &is_occupied }, pusher)
    })
}

fn blocked_push(chain: &PushChain, defender: PlayerId) -> Push {
    Push { attacker: chain.attacker, defender, result: chain.result, knock_down: chain.knock_down_defender }
}

fn refuse_chain(m: &mut Match, chain: &PushChain) -> Flow {
    m.blocks.chain = None;
    let Some(first) = chain.links.first() else {
        return Ok(());
    };
    resolve_refused_push(m, Refused { push: blocked_push(chain, first.player), has_second_block: chain.frenzy })
}

fn apply_chain(m: &mut Match, chain: &PushChain) -> Flow {
    m.blocks.chain = None;
    let Some(&first) = chain.links.first() else {
        return Ok(());
    };
    let knock_down = chain.knock_down_defender;
    if chain.eye_gouge {
        eye_gouge(m, chain.attacker, first.player)?;
    }
    if let Some(pit) = first.pit.filter(|_| knock_down) {
        return knock_into_pit(m, chain, (first.player, SewerFall { from: first.from, pit }));
    }
    let Some(to) = first.to else {
        let settle = land_holding(m, chain, (crowd_surf_step(m, chain), None))?;
        return follow_up_crowd_surf(m, chain, Vacated { square: first.from, settle });
    };
    let target = PushedTarget { player: first.player, to, knock_down, strip_ball: chain.strip_ball };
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
    let mut landing = Landing { step, steps: Vec::new(), chain: landing };
    for (place, link) in chain.links.iter().enumerate().rev() {
        land_link(m, &mut landing, (*link, if place == 0 { target_of(chain) } else { Pushed::Along }))?;
    }
    let held = HeldPush { steps: landing.steps, landing: landing.chain, target };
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
    if chain.knock_down_defender { Pushed::Down } else { Pushed::Back }
}

fn knock_into_pit(m: &mut Match, chain: &PushChain, (player, fall): (PlayerId, SewerFall)) -> Flow {
    let mut after = drop_on(m, Some(fall.from));
    after.push(Box::new(move |m| fall_into_pit(m, player, fall)));
    knock_down_on_square(m, (chain.attacker, player), Around { before: Vec::new(), after })?;
    follow_up_crowd_surf(m, chain, Vacated { square: fall.from, settle: Box::new(|_| Ok(())) })
}

fn eye_gouge(m: &mut Match, attacker: PlayerId, target: PlayerId) -> Flow {
    let gouged = m.player_mut(target)?;
    gouged.add_condition(ConditionKind::EyeGouged, None);
    let effect = format!("Eye Gouge: {} cannot assist until next activated", gouged.name());
    m.emit(Event::SkillTriggered(SkillTriggered::of(attacker, Skill::EyeGouge, effect)))
}

fn land_link(m: &mut Match, landing: &mut Landing, (link, pushed): (PushLink, Pushed)) -> Flow {
    let PushLink { player, from, .. } = link;
    let Some(to) = link.to else {
        return leave_the_pitch(m, landing, link);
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
        follow_up: awaits_follow_up.filter(|_| is_target).map(|_| FollowUpData { attacker: by, target: from }),
        awaits_follow_up,
        pushed: Some(PushedBy { by, blocked: is_target }),
        ball_from: carried_ball.then_some(from),
        ball_path: carried_ball.then(|| path.clone()),
        ..PlayerMoved::along(player, (from, to), path)
    }))?;
    landing.later(m, HeldStep::Land(LandedPush { player, to, carried_ball, on_loose_ball, falls, resting }))
}

fn after_landing(m: &mut Match, landing: &mut ChainLanding, landed: LandedPush) -> Flow {
    let LandedPush { player, to, carried_ball, on_loose_ball, falls, resting } = landed;
    if fall_through_trapdoor(m, landed)? {
        landing.fell_through.push(player);
        return Ok(());
    }
    if carried_ball && falls {
        landing.stray_ball = resting;
    } else if carried_ball && let Some(ball) = resting {
        add_bounce(m, Bounce { ball: Some(ball), ..Bounce::at(to) })?;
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
        HeldStep::Bounce { at, ball } => add_bounce(m, Bounce { ball, ..Bounce::at(at) }),
        HeldStep::Crowd(CrowdExit { player, exit_square, ball, is_turnover }) => {
            let pushed_by = Some(landing.pushed_by);
            let fall = CrowdFall { is_turnover, trapdoor: None, carried_ball: Some(ball.is_some()), ball, pushed_by };
            add_crowd_injury(m, CrowdInjury { player, exit_square, fall })
        }
        HeldStep::Land(landed) => after_landing(m, landing, landed),
        HeldStep::PitTurnover => m.trigger_turnover("Fell into a Sewer Pit"),
    }
}

fn settle(m: &mut Match, held: HeldPush) -> Flow {
    let HeldPush { steps, mut landing, target } = held;
    for step in steps {
        take_step(m, &mut landing, step)?;
    }
    target.map_or(Ok(()), |target| settle_pushed_target(m, &landing, target))
}

fn leave_the_pitch(m: &mut Match, landing: &mut Landing, link: PushLink) -> Flow {
    let PushLink { player, from, pit, .. } = link;
    let ball = ball_at(m, from);
    let is_own = m.active_team == Some(m.player(player)?.team);
    if let Some(pit) = pit {
        drop_into_sewer_pit(m, player, SewerFall { from, pit })?;
        if let Some(ball) = ball {
            place_ball(m, ball, Some(pit))?;
            landing.later(m, HeldStep::Bounce { at: pit, ball: Some(ball) })?;
        }
        return if is_own { landing.later(m, HeldStep::PitTurnover) } else { Ok(()) };
    }
    m.player_mut(player)?.at = None;
    if let Some(ball) = ball {
        place_ball(m, ball, None)?;
    }
    let awaits_follow_up = landing.awaits_follow_up();
    m.emit(Event::PlayerPushedIntoCrowd(PlayerPushedIntoCrowd { player, exit_square: from, awaits_follow_up }))?;
    landing.later(m, HeldStep::Crowd(CrowdExit { player, exit_square: from, ball, is_turnover: is_own }))
}

fn push_into_wall(m: &mut Match, chain: &PushChain, (link, wall): (PushLink, Square)) -> Flow {
    m.blocks.chain = None;
    let PushLink { player: pushed, from: square, .. } = link;
    let attacker = chain.attacker;
    let defender = chain.links.first().map_or(pushed, |first| first.player);
    let is_defender = pushed == defender;
    let is_knocked_down = chain.knock_down_defender && is_defender;
    let fell = is_knocked_down || fails_at_the_wall(m, square, wall)?;
    m.emit(Event::PlayerPushedIntoWall(PlayerPushedIntoWall { player: pushed, square, wall, fell }))?;
    if fell {
        knock_down_against_wall(m, chain, link)?;
    }
    if is_knocked_down {
        return finish_block(m, attacker);
    }
    let has_second_block = chain.frenzy && !(fell && is_defender);
    resolve_refused_push(m, Refused { push: blocked_push(chain, defender), has_second_block })
}

fn fails_at_the_wall(m: &mut Match, square: Square, wall: Square) -> Flow<bool> {
    let is_barricade = barricade_between(&m.format, square, wall);
    let reason = if is_barricade { "Pushed into the Barricade" } else { "Pushed into the Wall" };
    Ok(m.roll_d6(reason, None)? >= FALLS_AT_THE_WALL_ON)
}

fn knock_down_against_wall(m: &mut Match, chain: &PushChain, link: PushLink) -> Flow {
    let player = link.player;
    let is_the_block = chain.knock_down_defender && chain.links.first().is_none_or(|first| first.player == player);
    knock_down_target(m, player)?;
    let armour_modifier = if is_the_block { m.format.rules.armour.wall_push } else { 0 };
    let hit = Armour { armour_modifier, ..Armour::by(player, chain.attacker) };
    let mut operations: Vec<Task> = Vec::from([armour_task(hit)]);
    operations.extend(drop_on(m, m.player(player)?.at));
    queue_in_order(m, operations)
}

fn armour_task(hit: Armour) -> Task {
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
    m.emit(Event::BallPlaced(BallPlaced { x: to.column(), y: to.row(), awaits_follow_up }))?;
    Ok(true)
}

fn fall_through_trapdoor(m: &mut Match, landed: LandedPush) -> Flow<bool> {
    let LandedPush { player, to, carried_ball, on_loose_ball, falls, .. } = landed;
    if !trapdoor_opens(m, player, to)? {
        return Ok(false);
    }
    m.player_mut(player)?.at = None;
    if on_loose_ball && falls {
        add_bounce(m, Bounce::at(to))?;
    }
    let is_turnover = m.active_team == Some(m.player(player)?.team);
    let fall = CrowdFall { is_turnover, trapdoor: Some(Trapdoor { carried_ball }), ..CrowdFall::default() };
    add_crowd_injury(m, CrowdInjury { player, exit_square: to, fall })?;
    Ok(true)
}

fn settle_pushed_target(m: &mut Match, landing: &ChainLanding, target: PushedTarget) -> Flow {
    let PushedTarget { player, to, knock_down, strip_ball } = target;
    if landing.fell_through.contains(&player) {
        return Ok(());
    }
    if !knock_down {
        let is_stripped = strip_ball && ball_at(m, to).is_some();
        return if is_stripped { add_bounce(m, Bounce::at(to)) } else { Ok(()) };
    }
    let is_on_loose_ball = landing.landed_on_loose_ball.contains(&player);
    let underfoot = if is_on_loose_ball { ball_at(m, to) } else { landing.stray_ball };
    let before = underfoot.map(|ball| bounce_task(Bounce { ball: Some(ball), ..Bounce::at(to) }));
    let after = if is_on_loose_ball { Vec::new() } else { drop_on(m, Some(to)) };
    knock_down_on_square(m, (landing.pushed_by, player), Around { before: before.into_iter().collect(), after })
}

fn bounce_task(op: Bounce) -> Task {
    Box::new(move |m| bounce(m, op))
}

fn drop_on(m: &Match, square: Option<Square>) -> Vec<Task> {
    let ball: Option<BallId> = ball_at(m, square);
    square.zip(ball).map(|(square, ball)| bounce_task(drop_from(&m.format, square, ball))).into_iter().collect()
}

struct Around {
    before: Vec<Task>,
    after: Vec<Task>,
}

fn knock_down_on_square(m: &mut Match, (attacker, defender): (PlayerId, PlayerId), around: Around) -> Flow {
    knock_down_target(m, defender)?;
    if m.player(attacker)?.has(Skill::PileDriver) {
        m.blocks.pile_driver_targets.set(attacker, defender);
    }
    let Around { before: mut operations, after } = around;
    operations.push(armour_task(Armour::by(defender, attacker)));
    operations.extend(after);
    queue_in_order(m, operations)
}
