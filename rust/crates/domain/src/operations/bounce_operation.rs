use alloc::vec::Vec;

use crate::{
    controllers::catch_controller::{
        CalculateModifiersArgs, calculate_modifiers, count_marking_opponents,
    },
    events::{BallPlaced, CatchSucceeded, Event, Fumbler, PassAction, PassCompleted, PassFumbled},
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    inducements::souvenir_modifiers::{SouvenirRoll, souvenir_modifier},
    kickoff::ball_conditions::catch_modifier,
    operations::agility_test_operation::{AgilityTest, agility_test},
    rules::{
        ball_flight::{d8_offset, settle_off_obstacle},
        balls::{ball_square, may_take_ball, other_ball_square, resting_ball},
        pitch_squares::is_on_pitch,
    },
    skills::{
        contexts::{CatchContext, CatchOrigin},
        folds::{Involved, fold_catch, gather_participants},
    },
    square::Square,
    state::{moves::ThrowIn, player::Player, questions::RollKind, turn::BallId, words::Stat},
    variants::Format,
};

const BOUNCE_SHOWN_MS: u32 = 6_000;
const DISTURBS_WITHIN: i32 = 3;
const SET_PIECE_TARGET: i32 = 2;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Bounce {
    pub start_position: Square,
    pub is_kickoff: bool,
    pub bounces: Option<i32>,
    pub ball: Option<BallId>,
}

impl Bounce {
    #[must_use]
    pub const fn at(start_position: Square) -> Self {
        Self {
            start_position,
            is_kickoff: false,
            bounces: None,
            ball: None,
        }
    }
}

#[derive(Clone, Copy)]
struct Landing {
    from: Square,
    away: Square,
    square: Square,
    bounces: i32,
    ball: BallId,
    is_kickoff: bool,
}

pub(crate) fn ball_placed(at: Square) -> Event {
    Event::BallPlaced(BallPlaced {
        x: at.column(),
        y: at.row(),
        awaits_follow_up: None,
    })
}

fn on_other_ball(m: &Match, ball: BallId) -> bool {
    let here = ball_square(m, ball);
    here.is_some() && here == other_ball_square(m, ball)
}

fn bounces_left(m: &Match, op: Bounce) -> i32 {
    op.bounces.unwrap_or_else(|| {
        let least = i32::from(m.player_at(op.start_position).is_some());
        m.format.rules.ball_bounces.max(least)
    })
}

pub fn bounce(m: &mut Match, op: Bounce) -> Flow {
    m.let_caller_finish()?;
    m.wait_for_board();
    let from = op.start_position;
    let bounces = bounces_left(m, op);
    let ball = op.ball.unwrap_or_else(|| resting_ball(m, from));
    if bounces == 0 {
        m.place_ball(ball, from)?;
        return m.emit(ball_placed(from));
    }
    let away = from.plus(d8_offset(m.roll_d8("Bounce Direction", None)?)?);
    let square = if is_on_pitch(&m.format, away) {
        settle_off_obstacle(m, away)?
    } else {
        away
    };
    let presentation_id = Some(m.next_presentation("bounce"));
    m.emit(Event::PassFumbled(PassFumbled {
        player: Fumbler::Bounce,
        position: from,
        bounce_position: square,
        presentation_id,
    }))?;
    m.await_presentation(BOUNCE_SHOWN_MS);
    let landing = Landing {
        from,
        away,
        square,
        bounces,
        ball,
        is_kickoff: op.is_kickoff,
    };
    m.add_next(move |m| land_bounce(m, landing))
}

fn land_bounce(m: &mut Match, landing: Landing) -> Flow {
    let Landing {
        from,
        away,
        square,
        ball,
        is_kickoff,
        ..
    } = landing;
    if is_kickoff && m.kickoff_bounce_touchback(square)? {
        return Ok(());
    }
    if !is_on_pitch(&m.format, away) {
        m.emit(Event::Notification("Ball Out of Bounds!".into()))?;
        return m.throw_in_ball(
            from,
            ThrowIn {
                ball,
                toward: Some(away),
                is_kickoff,
            },
        );
    }
    m.place_ball(ball, square)?;
    settle_bounce(m, landing)
}

fn settle_bounce(m: &mut Match, landing: Landing) -> Flow {
    let Landing {
        square,
        bounces,
        ball,
        is_kickoff,
        ..
    } = landing;
    if let Some(player) = m.player_at(square).map(|player| player.id) {
        m.emit(Event::Notification("Ball hits player!".into()))?;
        let options = CatchOptions {
            origin: Some(CatchOrigin::Bounce),
            is_kickoff,
            ball: Some(ball),
            ..CatchOptions::default()
        };
        return m.add_next(move |m| catch(m, Catch::of(player, options)));
    }
    if bounces > 1 || on_other_ball(m, ball) {
        let bounces = Some(bounces.saturating_sub(1).max(1));
        return m.add_next(move |m| {
            bounce(
                m,
                Bounce {
                    start_position: square,
                    is_kickoff,
                    bounces,
                    ball: Some(ball),
                },
            )
        });
    }
    m.emit(Event::Notification("Ball lands in empty square.".into()))?;
    m.emit(ball_placed(square))
}

#[must_use]
pub fn drop_from(format: &Format, square: Square, ball: BallId) -> Bounce {
    Bounce {
        bounces: Some(format.rules.ball_bounces.max(1)),
        ball: Some(ball),
        ..Bounce::at(square)
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct CatchRollOptions {
    pub origin: Option<CatchOrigin>,
    pub is_pass_target: bool,
    pub diving_catch: bool,
    pub set_piece: bool,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct CatchOptions {
    pub origin: Option<CatchOrigin>,
    pub is_pass_target: bool,
    pub diving_catch: bool,
    pub landing_position: Option<Square>,
    pub is_kickoff: bool,
    pub ball: Option<BallId>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct CatchPass {
    pub passer: PlayerId,
    pub passer_team: TeamId,
    pub accurate: bool,
    pub action: PassAction,
    pub set_piece: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Catch {
    pub player: PlayerId,
    pub options: CatchOptions,
    pub pass: Option<CatchPass>,
}

impl Catch {
    #[must_use]
    pub const fn of(player: PlayerId, options: CatchOptions) -> Self {
        Self {
            player,
            options,
            pass: None,
        }
    }
}

pub(crate) fn opponents_nearby(m: &Match, team: TeamId, square: Square) -> Vec<PlayerId> {
    let is_near = |at: Square| at != square && at.distance(square) <= DISTURBS_WITHIN;
    m.opponents_of(team)
        .filter(|player| player.at.is_some_and(is_near))
        .map(|player| player.id)
        .collect()
}

fn catch_context(m: &Match, player: &Player, options: CatchRollOptions) -> Option<CatchContext> {
    let position = player.at.filter(|_| player.has_tackle_zone())?;
    let opponents: Vec<&Player> = m.opponents_of(player.team).collect();
    let is_from = |origin| options.origin == Some(origin);
    let base = calculate_modifiers(CalculateModifiersArgs {
        position,
        opponents: &opponents,
        is_bounce: is_from(CatchOrigin::Bounce),
        is_throw_in: is_from(CatchOrigin::ThrowIn),
    });
    Some(CatchContext {
        player: player.id,
        marking: count_marking_opponents(position, &opponents),
        modifiers: base + catch_modifier(m) + souvenir_modifier(m, player.id, SouvenirRoll::Catch),
        auto_fail: false,
        origin: options.origin,
        is_pass_target: options.is_pass_target,
        diving_catch: options.diving_catch,
        triggers: Vec::new(),
    })
}

pub fn catch_roll(m: &mut Match, player: PlayerId, options: CatchRollOptions) -> Flow<bool> {
    let catcher = m.player(player)?;
    let (team, at) = (catcher.team, catcher.at);
    let (Some(mut ctx), Some(at)) = (catch_context(m, catcher, options), at) else {
        return Ok(false);
    };
    let participants = gather_participants(
        m,
        Involved {
            actor: player,
            target: None,
            others: &opponents_nearby(m, team, at),
        },
    );
    fold_catch(m, &participants, &mut ctx)?;
    m.announce(ctx.triggers)?;
    if ctx.auto_fail {
        return Ok(false);
    }
    let agility = m.player(player)?.stats.get(Stat::Ag);
    let (target_number, modifiers) = if options.set_piece {
        (SET_PIECE_TARGET, 0)
    } else {
        (agility, ctx.modifiers)
    };
    let test = AgilityTest {
        player,
        test_name: "Catch",
        target_number,
        modifiers,
        reroll_kind: RollKind::Catch,
    };
    Ok(agility_test(m, test)?.success)
}

fn may_catch(m: &Match, catcher: &Player, ball: Option<BallId>) -> bool {
    catcher.has_tackle_zone() && ball.is_none_or(|ball| may_take_ball(m, catcher, ball))
}

impl Catch {
    fn loose_ball(self, m: &Match, at: Square) -> BallId {
        let resting = || resting_ball(m, self.options.landing_position.unwrap_or(at));
        self.options.ball.unwrap_or_else(resting)
    }

    fn bounce_on(self, m: &mut Match, at: Square) -> Flow {
        let onward = Bounce {
            start_position: self.options.landing_position.unwrap_or(at),
            is_kickoff: self.options.is_kickoff,
            bounces: None,
            ball: Some(self.loose_ball(m, at)),
        };
        m.add_next(move |m| bounce(m, onward))
    }

    fn roll(self, m: &mut Match, team: TeamId) -> Flow<bool> {
        let CatchOptions {
            origin,
            is_pass_target,
            diving_catch,
            ..
        } = self.options;
        let set_piece = self
            .pass
            .is_some_and(|pass| pass.set_piece && pass.passer_team == team);
        catch_roll(
            m,
            self.player,
            CatchRollOptions {
                origin,
                is_pass_target,
                diving_catch,
                set_piece,
            },
        )
    }

    fn completes_for(self, team: TeamId) -> Option<CatchPass> {
        self.pass
            .filter(|pass| pass.accurate && pass.passer_team == team && pass.passer != self.player)
    }
}

pub fn catch(m: &mut Match, op: Catch) -> Flow {
    let catcher = m.player(op.player)?;
    let team = catcher.team;
    let Some(at) = catcher.at else {
        return Ok(());
    };
    if !may_catch(m, catcher, op.options.ball) {
        return op.bounce_on(m, at);
    }
    m.let_caller_finish()?;
    if op.roll(m, team)? {
        return caught(m, op, team);
    }
    m.emit(Event::Notification("Catch Failed!".into()))?;
    op.bounce_on(m, at)
}

fn caught(m: &mut Match, op: Catch, team: TeamId) -> Flow {
    let Some(position) = m.player(op.player)?.at else {
        return Ok(());
    };
    let is_pass = op.pass.is_some_and(|pass| pass.action == PassAction::Pass);
    if is_pass {
        m.wait_for_dice();
    }
    if op.options.diving_catch || is_pass {
        m.place_ball(op.loose_ball(m, position), position)?;
    }
    m.emit(Event::Notification("Catch Successful!".into()))?;
    m.emit(Event::CatchSucceeded(CatchSucceeded {
        player: op.player,
        position,
    }))?;
    if let Some(CatchPass { passer, action, .. }) = op.completes_for(team) {
        m.emit(Event::PassCompleted(PassCompleted {
            player: passer,
            catcher: op.player,
            action,
            position,
        }))?;
    }
    m.check_for_touchdown(op.player)?;
    Ok(())
}
