use alloc::{format, vec::Vec};

use crate::{
    controllers::{
        ball_movement_controller::{ScatterArgs, scatter},
        catch_controller::count_marking_opponents,
        pass_controller::{
            AccuracyTest, AttemptInterceptionArgs, CheckInterceptionsArgs, InterceptionAttempt,
            MeasureRangeArgs, TestAccuracyArgs, ThrowName, attempt_interception,
            check_interceptions, measure_range, test_accuracy,
        },
    },
    events::{BombExploded, BombThrown, CasualtyCause, Event, SkillTriggered},
    game::{Flow, Match},
    ids::PlayerId,
    operations::{
        armour_operation::{Armour, armour},
        bounce_operation::{CatchRollOptions, catch_roll},
        interception_choice::{InterceptionCandidate, choose_interceptor},
        knock_down::{bounce_if_ball_under, knock_down_player},
    },
    rules::{pitch_bounds::clamp_to_pitch, weather::weather_effects},
    skill::Skill,
    skills::contexts::CatchOrigin,
    square::Square,
    state::{player::Player, words::Status},
};

const BOMB_MS: u32 = 600;
const MAX_RETHROWS: i32 = 5;
const BOMB_SCATTERS: usize = 3;
const BLAST_TARGET: i32 = 4;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Bombardier {
    pub thrower: PlayerId,
    pub target: Square,
}

#[derive(Clone, Copy)]
struct Lob {
    thrower: PlayerId,
    from: Square,
    target: Square,
    depth: i32,
}

#[derive(Clone, Copy)]
struct Lobbed {
    lob: Lob,
    accurate: bool,
}

#[derive(Clone, Copy)]
struct Holder {
    player: PlayerId,
    depth: i32,
}

pub fn bombardier(m: &mut Match, op: Bombardier) -> Flow {
    let Bombardier { thrower, target } = op;
    let bomber = m.player(thrower)?;
    let Some(from) = bomber.at else {
        return Ok(());
    };
    if !bomber.is(Status::Active) {
        return m.emit(Event::Notification("The Bomber must be Standing!".into()));
    }
    if !bomber.has(Skill::Bombardier) {
        return Ok(());
    }
    let notice = format!("{} lobs a bomb!", bomber.name());
    m.emit(Event::Notification(notice))?;
    m.emit(Event::SkillTriggered(SkillTriggered::of(
        thrower,
        Skill::Bombardier,
        "Throw Bomb Special Action",
    )))?;
    m.let_caller_finish()?;
    resolve_throw(
        m,
        Lob {
            thrower,
            from,
            target,
            depth: 0,
        },
    )?;
    m.add(move |m| m.finish_activation(thrower))
}

fn roll_lob(m: &mut Match, lob: Lob) -> Flow<AccuracyTest> {
    let opponents: Vec<&Player> = m.opponents_of(m.player(lob.thrower)?.team).collect();
    let marking_opponents = count_marking_opponents(lob.from, &opponents);
    let range = MeasureRangeArgs {
        from: lob.from,
        to: lob.target,
        hail_mary: false,
    };
    let args = TestAccuracyArgs {
        player: lob.thrower,
        pass_range: measure_range(&m.format, range),
        marking_opponents,
        extra_modifier: weather_effects(m.weather).passing_ability,
        roll_name: ThrowName::Pass,
    };
    test_accuracy(m, args)
}

fn show_bomb(m: &mut Match, lob: Lob, to: Square) -> Flow {
    m.emit(Event::BombThrown(BombThrown {
        player: lob.thrower,
        from: lob.from,
        to,
    }))?;
    m.wait(BOMB_MS);
    Ok(())
}

fn resolve_throw(m: &mut Match, lob: Lob) -> Flow {
    m.wait(BOMB_MS);
    let AccuracyTest { accurate, fumbled } = roll_lob(m, lob)?;
    if fumbled {
        return fumble_bomb(m, lob);
    }
    let lobbed = Lobbed { lob, accurate };
    if let Some(player) = resolve_interception(m, lobbed)? {
        if let Some(to) = m.player(player)?.at {
            show_bomb(m, lob, to)?;
        }
        return rethrow(
            m,
            Holder {
                player,
                depth: lob.depth,
            },
        );
    }
    let landing = if accurate {
        lob.target
    } else {
        scatter_from(m, lob.target)?
    };
    let to = clamp_to_pitch(&m.format, landing);
    let notice = if accurate {
        "The bomb is on target!"
    } else {
        "The bomb scatters!"
    };
    m.emit(Event::Notification(notice.into()))?;
    show_bomb(m, lob, to)?;
    match m.player_at(to).map(|occupant| occupant.id) {
        Some(occupant) if is_bomb_caught(m, occupant, lobbed)? => rethrow(
            m,
            Holder {
                player: occupant,
                depth: lob.depth,
            },
        ),
        Some(_) | None => explode_bomb(m, to, Some(lob.thrower)),
    }
}

fn fumble_bomb(m: &mut Match, lob: Lob) -> Flow {
    let bomber = m.player(lob.thrower)?;
    let team = bomber.team;
    let notice = format!("Fumble! The bomb goes off in {}'s square!", bomber.name());
    m.emit(Event::Notification(notice))?;
    explode_bomb(m, lob.from, Some(lob.thrower))?;
    if m.active_team == Some(team) {
        m.trigger_turnover("Fumbled Bomb")
    } else {
        Ok(())
    }
}

fn scatter_from(m: &mut Match, target: Square) -> Flow<Square> {
    let args = ScatterArgs {
        position: target,
        roll_type: "Scatter",
        squares: BOMB_SCATTERS,
    };
    Ok(scatter(m, args)?.last().copied().unwrap_or(target))
}

fn is_bomb_caught(m: &mut Match, occupant: PlayerId, lobbed: Lobbed) -> Flow<bool> {
    let options = CatchRollOptions {
        origin: Some(CatchOrigin::Pass),
        is_pass_target: lobbed.accurate,
        ..CatchRollOptions::default()
    };
    let is_caught = catch_roll(m, occupant, options)?;
    let name = m.player(occupant)?.name();
    let notice = if is_caught {
        format!("{name} catches the bomb — and must throw it again!")
    } else {
        format!("{name} drops the bomb — it explodes!")
    };
    m.emit(Event::Notification(notice))?;
    Ok(is_caught)
}

fn rethrow(m: &mut Match, holder: Holder) -> Flow {
    let Holder { player, depth } = holder;
    let Some(from) = m.player(player)?.at else {
        return Ok(());
    };
    let depth = depth.saturating_add(1);
    if depth >= MAX_RETHROWS {
        m.emit(Event::Notification(
            "The bomb is dropped and explodes!".into(),
        ))?;
        return explode_bomb(m, from, None);
    }
    let target = auto_rethrow_target(m, m.player(player)?).unwrap_or(from);
    resolve_throw(
        m,
        Lob {
            thrower: player,
            from,
            target,
            depth,
        },
    )
}

fn auto_rethrow_target(m: &Match, thrower: &Player) -> Option<Square> {
    let here = thrower.at?;
    m.opponents_of(thrower.team)
        .filter_map(|enemy| enemy.at)
        .min_by_key(|at| at.distance(here))
}

fn bomb_candidates(m: &Match, lobbed: Lobbed) -> Flow<Vec<InterceptionCandidate>> {
    let Lobbed { lob, accurate } = lobbed;
    let thrower = m.player(lob.thrower)?;
    let opponents: Vec<&Player> = m.opponents_of(thrower.team).collect();
    let passing_team: Vec<&Player> = core::iter::once(thrower)
        .chain(m.teammates_of(thrower.id))
        .collect();
    let args = CheckInterceptionsArgs {
        from: lob.from,
        target: lob.target,
        opponents: &opponents,
        is_accurate: accurate,
    };
    let eligible = check_interceptions(&args);
    let candidate = |attempt: &InterceptionAttempt| {
        let interceptor = m.player(attempt.player)?;
        let marking = count_marking_opponents(interceptor.at, &passing_team);
        Ok(InterceptionCandidate {
            player: attempt.player,
            name: interceptor.name().into(),
            base: attempt.modifier,
            marking,
            modifier: attempt.modifier - marking,
        })
    };
    eligible.iter().map(candidate).collect()
}

fn resolve_interception(m: &mut Match, lobbed: Lobbed) -> Flow<Option<PlayerId>> {
    let candidates = bomb_candidates(m, lobbed)?;
    let Some(chosen) = choose_interceptor(m, lobbed.lob.thrower, &candidates)? else {
        return Ok(None);
    };
    let args = AttemptInterceptionArgs {
        player: chosen.player,
        base_modifier: chosen.base,
        marking_opponents: chosen.marking,
    };
    let is_caught = attempt_interception(m, args)?.success;
    let deed = if is_caught {
        "intercepts"
    } else {
        "fails to catch"
    };
    m.emit(Event::Notification(format!(
        "{} {deed} the bomb!",
        chosen.name
    )))?;
    Ok(is_caught.then_some(chosen.player))
}

fn explode_bomb(m: &mut Match, square: Square, thrower: Option<PlayerId>) -> Flow {
    m.emit(Event::Notification("BOOM! The bomb explodes!".into()))?;
    m.emit(Event::BombExploded(BombExploded {
        x: square.column(),
        y: square.row(),
    }))?;
    let mut hits: Vec<PlayerId> = m
        .player_at(square)
        .map(|player| player.id)
        .into_iter()
        .collect();
    let beside: Vec<PlayerId> = square
        .around()
        .filter_map(|at| m.player_at(at))
        .map(|player| player.id)
        .collect();
    for player in beside {
        let team = m.player(player)?.team;
        if m.roll_d6("Bomb Blast", Some(team))? >= BLAST_TARGET {
            hits.push(player);
        }
    }
    for player in hits {
        if m.player(player)?.is(Status::Active) {
            knock_down_player(m, player)?;
            bounce_if_ball_under(m, player)?;
        }
        let caused_by = thrower.filter(|&thrower| thrower != player);
        let hurt = Armour {
            caused_by,
            cause: CasualtyCause::Special,
            ..Armour::of(player)
        };
        m.add_next(move |m| armour(m, hurt))?;
    }
    Ok(())
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct BombBlast {
    pub square: Square,
}

pub fn bomb_blast(m: &mut Match, op: BombBlast) -> Flow {
    explode_bomb(m, op.square, None)
}
