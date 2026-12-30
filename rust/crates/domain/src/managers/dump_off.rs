use alloc::{boxed::Box, format, string::String, vec::Vec};

use crate::{
    controllers::{
        catch_controller::count_marking_opponents,
        pass_controller::{
            AttemptPassArgs, PassResult, PassType, attempt_pass, range_value, scatter_pass,
            settle_landing,
        },
    },
    events::{Event, PassAttempted, SkillTriggered},
    game::{Flow, Match, Task},
    ids::PlayerId,
    operations::{
        bounce_operation::{Bounce, bounce},
        catch_operation::{Catch, CatchOptions, catch},
        in_order_operation::drive_over,
    },
    rules::{
        balls::{ball_on_square, resting_ball},
        pitch_squares::is_on_pitch,
    },
    skill::Skill,
    skills::contexts::CatchOrigin,
    square::Square,
    state::{moves::ThrowIn, player::Player, questions::ReactionQuestion, words::Status},
    variants::Format,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct DumpOffTarget {
    pub receiver: Option<PlayerId>,
    pub square: Square,
}

fn nearest_first(from: Square, to: Square) -> (i32, i8, i8) {
    (from.distance(to), to.y, to.x)
}

fn can_receive(passer: &Player, candidate: &Player) -> bool {
    candidate.id != passer.id && candidate.team == passer.team && candidate.is(Status::Active)
}

fn is_quick(from: Square, to: Square) -> bool {
    range_value(from, to) == Some(PassType::QuickPass)
}

fn dump_off_receiver(passer: &Player, from: Square, players: &[&Player]) -> Option<DumpOffTarget> {
    players
        .iter()
        .filter(|candidate| can_receive(passer, candidate))
        .filter_map(|candidate| {
            candidate.at.map(|square| DumpOffTarget {
                receiver: Some(candidate.id),
                square,
            })
        })
        .filter(|target| is_quick(from, target.square))
        .min_by_key(|target| nearest_first(from, target.square))
}

fn empty_quick_square(format: &Format, from: Square, players: &[&Player]) -> Option<Square> {
    let is_free = |square: &Square| {
        *square != from && players.iter().all(|player| player.at != Some(*square))
    };
    (0..format.layout.rows)
        .flat_map(|y| (0..format.layout.cols).map(move |x| Square { x, y }))
        .filter(|square| is_free(square) && is_quick(from, *square))
        .min_by_key(|square| nearest_first(from, *square))
}

#[must_use]
pub fn dump_off_target(
    format: &Format,
    passer: &Player,
    players: &[&Player],
) -> Option<DumpOffTarget> {
    let from = passer.at?;
    dump_off_receiver(passer, from, players).or_else(|| {
        empty_quick_square(format, from, players).map(|square| DumpOffTarget {
            receiver: None,
            square,
        })
    })
}

#[derive(Clone, Copy)]
struct Dump {
    passer: PlayerId,
    from: Square,
    target: DumpOffTarget,
}

fn dump_of(m: &Match, passer: PlayerId) -> Option<Dump> {
    let holder = m.find(passer).filter(|holder| holder.has(Skill::DumpOff))?;
    let from = holder.at.filter(|&at| ball_on_square(m, at))?;
    let players: Vec<&Player> = m.everyone().collect();
    let target = dump_off_target(&m.format, holder, &players)?;
    Some(Dump {
        passer,
        from,
        target,
    })
}

fn is_accepted(m: &mut Match, passer: PlayerId) -> Flow<bool> {
    let holder = m.player(passer)?;
    let prompt = format!(
        "{} may make an immediate Quick Pass before the action resolves — use Dump-Off?",
        holder.name()
    );
    m.accepts(ReactionQuestion::of(holder, Skill::DumpOff, prompt))
}

fn named(m: &Match, target: DumpOffTarget) -> String {
    let DumpOffTarget {
        receiver,
        square: Square { x, y },
    } = target;
    receiver
        .and_then(|receiver| m.find(receiver))
        .map_or_else(|| format!("({x}, {y})"), |player| player.name().into())
}

pub fn offer_dump_off(m: &mut Match, target: PlayerId) -> Flow<bool> {
    let Some(dump) = dump_of(m, target) else {
        return Ok(true);
    };
    if !is_accepted(m, target)? {
        return Ok(true);
    }
    let effect = format!(
        "Dump-Off: Quick Pass to {} before the targeting action",
        named(m, dump.target)
    );
    m.emit(Event::SkillTriggered(SkillTriggered::of(
        target,
        Skill::DumpOff,
        effect,
    )))?;
    let landing = throw(m, dump)?;
    m.run_to_rest(landing)?;
    Ok(!drive_over(m.phase))
}

fn throw(m: &mut Match, dump: Dump) -> Flow<Task> {
    let Dump {
        passer,
        from,
        target,
    } = dump;
    let opponents: Vec<&Player> = m.opponents_of(m.player(passer)?.team).collect();
    let marking_opponents = count_marking_opponents(from, &opponents);
    let result = attempt_pass(
        m,
        AttemptPassArgs {
            player: passer,
            from,
            to: target.square,
            marking_opponents,
            extra_modifier: 0,
            hail_mary: false,
            set_piece: false,
        },
    )?;
    land_dump_off(m, dump, result)
}

struct Landing {
    scatter_path: Option<Vec<Square>>,
    final_position: Square,
}

fn landing_of(m: &mut Match, dump: Dump, result: PassResult) -> Flow<Landing> {
    if result.fumbled {
        return Ok(Landing {
            scatter_path: None,
            final_position: dump.from,
        });
    }
    let to = dump.target.square;
    let scatter_path = if result.accurate {
        None
    } else {
        Some(scatter_pass(m, to)?)
    };
    let end = scatter_path
        .as_ref()
        .and_then(|path| path.last().copied())
        .unwrap_or(to);
    let final_position = settle_landing(m, end)?;
    Ok(Landing {
        scatter_path,
        final_position,
    })
}

fn land_dump_off(m: &mut Match, dump: Dump, result: PassResult) -> Flow<Task> {
    let Dump {
        passer: player,
        from,
        target,
    } = dump;
    let Landing {
        scatter_path,
        final_position,
    } = landing_of(m, dump, result)?;
    m.emit(Event::PassAttempted(PassAttempted {
        presentation_id: None,
        progress: None,
        player,
        from,
        to: target.square,
        pass_type: result.pass_type.word().into(),
        accurate: result.accurate,
        final_position,
        scatter_path: scatter_path.clone(),
    }))?;
    let ball = resting_ball(m, from);
    if !is_on_pitch(&m.format, final_position) {
        let left_from = scatter_path
            .and_then(|path| path.into_iter().rev().nth(1))
            .unwrap_or(target.square);
        let flight = ThrowIn {
            ball,
            toward: Some(final_position),
            is_kickoff: false,
        };
        return Ok(Box::new(move |m| throw_in(m, left_from, flight)));
    }
    m.place_ball(ball, final_position)?;
    let catcher = m
        .player_at(final_position)
        .map(|catcher| catcher.id)
        .filter(|_| !result.fumbled);
    let Some(catcher) = catcher else {
        return Ok(Box::new(move |m| bounce(m, Bounce::at(final_position))));
    };
    let options = CatchOptions {
        origin: Some(CatchOrigin::Pass),
        is_pass_target: result.accurate && target.receiver == Some(catcher),
        ..CatchOptions::default()
    };
    Ok(Box::new(move |m| {
        catch(
            m,
            Catch::of(catcher, options),
        )
    }))
}

fn throw_in(m: &mut Match, from: Square, flight: ThrowIn) -> Flow {
    m.emit(Event::Notification("Ball Out of Bounds!".into()))?;
    m.throw_in_ball(from, flight)
}
