use alloc::{format, string::String, vec::Vec};

use crate::{
    events::{Event, SkillTriggered},
    game::{Flow, Match},
    ids::PlayerId,
    rules::{chebyshev::chebyshev, pitch_squares::is_on_pitch, scatter::scatter_path},
    skill::Skill,
    square::Square,
    state::questions::{ReactionQuestion, ScatterChoice},
    variants::Format,
};

const TEAM_MATE_SCATTERS: usize = 3;
const BULLSEYE_SCATTERS: usize = 2;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TeamMateThrow {
    pub thrower: PlayerId,
    pub teammate: PlayerId,
    pub aim: Square,
    pub superb_throw: bool,
}

fn miss_description(format: &Format, aim: Square, landing: Square) -> String {
    if !is_on_pitch(format, landing) {
        return "flies off the pitch".into();
    }
    match chebyshev(aim, landing) {
        0 => "lands on the target".into(),
        1 => "lands 1 square from the target".into(),
        miss => format!("lands {miss} squares from the target"),
    }
}

fn bullseye_reroll(m: &mut Match, launch: TeamMateThrow, mut rolled: Vec<i32>) -> Flow<Vec<i32>> {
    let TeamMateThrow {
        thrower,
        teammate,
        aim,
        ..
    } = launch;
    let path = scatter_path(&m.format, aim, &rolled)?;
    let landing = path.last().copied().unwrap_or(aim);
    let miss = format!(
        "{} {}",
        m.player(teammate)?.name(),
        miss_description(&m.format, aim, landing)
    );
    let scatters = rolled.len();
    for (place, step) in (0..path.len()).zip(0..) {
        let number = place + 1;
        let prompt = format!("{miss}. Re-roll scatter {number} of {scatters}?");
        let question = ReactionQuestion {
            square: Some(landing),
            scatter: Some(ScatterChoice {
                aim,
                directions: rolled.clone(),
                step,
            }),
            ..ReactionQuestion::of(m.player(thrower)?, Skill::Bullseye, prompt)
        };
        if m.accepts(question)? {
            let reroll = m.roll_d8("Bullseye Scatter Re-roll", None)?;
            rolled.splice(place..=place, [reroll]);
            let effect = format!("Bullseye: re-rolls scatter {number}");
            m.emit(Event::SkillTriggered(SkillTriggered::of(
                thrower,
                Skill::Bullseye,
                effect,
            )))?;
            return Ok(rolled);
        }
    }
    Ok(rolled)
}

pub fn team_mate_scatter(m: &mut Match, launch: TeamMateThrow) -> Flow<Vec<i32>> {
    let has_bullseye = m.player(launch.thrower)?.has(Skill::Bullseye);
    let is_tighter = has_bullseye && launch.superb_throw;
    if is_tighter {
        let effect = format!(
            "Bullseye: a Superb Throw scatters {BULLSEYE_SCATTERS} instead of {TEAM_MATE_SCATTERS}"
        );
        m.emit(Event::SkillTriggered(SkillTriggered::of(
            launch.thrower,
            Skill::Bullseye,
            effect,
        )))?;
    }
    let count = if is_tighter {
        BULLSEYE_SCATTERS
    } else {
        TEAM_MATE_SCATTERS
    };
    let rolled = m.roll_multiple_d8("Team-mate Scatter", count, None)?;
    if has_bullseye {
        bullseye_reroll(m, launch, rolled)
    } else {
        Ok(rolled)
    }
}
