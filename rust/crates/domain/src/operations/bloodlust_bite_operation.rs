use alloc::{boxed::Box, format, vec::Vec};

use crate::{
    events::{CasualtyCause, Event, SkillTriggered},
    game::{Flow, Match, Task},
    ids::PlayerId,
    operations::{
        bounce_operation::{Bounce, bounce},
        injury_operation::{Injury, injury},
    },
    rules::{balls::ground_ball, bloodlust::adjacent_thralls},
    skill::Skill,
    square::Square,
    state::{
        player::Player,
        questions::{Answer, BiteQuestion, Question, ReactionQuestion},
        words::{ConditionKind, Status},
    },
};

pub type Bitten = Box<dyn FnOnce(&mut Match, bool) -> Flow>;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Unsated {
    Consequences,
    Refuse,
}

pub struct BloodlustBite {
    pub player: PlayerId,
    pub unsated: Unsated,
    pub then: Bitten,
}

pub fn bloodlust_bite(m: &mut Match, op: BloodlustBite) -> Flow {
    let BloodlustBite {
        player,
        unsated,
        then,
    } = op;
    if m.find(player).is_none_or(|vampire| vampire.at.is_none()) {
        return then(m, false);
    }
    let thrall = choose_thrall(m, player)?;
    let mut follow_ups = match (thrall, unsated) {
        (Some(thrall), _) => bite(m, player, thrall)?,
        (None, Unsated::Refuse) => {
            let notice = format!(
                "{} must bite a Thrall Lineman first",
                m.player(player)?.name()
            );
            m.emit(Event::Notification(notice))?;
            Vec::new()
        }
        (None, Unsated::Consequences) => go_hungry(m, player)?,
    };
    let is_sated = thrall.is_some();
    follow_ups.push(Box::new(move |m| then(m, is_sated)));
    follow_ups
        .into_iter()
        .rev()
        .try_for_each(|follow_up| m.add_next(follow_up))
}

fn ball_under(m: &Match, player: PlayerId) -> Option<Square> {
    ground_ball(m).filter(|ball| {
        m.find(player)
            .is_some_and(|player| player.at == Some(*ball))
    })
}

fn drop_ball(square: Option<Square>) -> Option<Task> {
    square.map(|square| -> Task { Box::new(move |m| bounce(m, Bounce::at(square))) })
}

fn bite(m: &mut Match, vampire: PlayerId, thrall: PlayerId) -> Flow<Vec<Task>> {
    let effect = format!(
        "Bloodlust: {} bites {}",
        m.player(vampire)?.name(),
        m.player(thrall)?.name()
    );
    m.emit(Event::SkillTriggered(SkillTriggered::of(
        vampire,
        Skill::Bloodlust,
        effect,
    )))?;
    let wound = Injury {
        caused_by: Some(vampire),
        cause: Some(CasualtyCause::Special),
        casualty_is_badly_hurt: true,
        ..Injury::of(thrall)
    };
    let ball = ball_under(m, thrall);
    if ball.is_some() {
        m.trigger_turnover("A bitten Thrall dropped the ball")?;
    }
    let wound: Task = Box::new(move |m| injury(m, wound));
    Ok(core::iter::once(wound).chain(drop_ball(ball)).collect())
}

fn go_hungry(m: &mut Match, vampire: PlayerId) -> Flow<Vec<Task>> {
    let hungry = m.player_mut(vampire)?;
    hungry.add_condition(ConditionKind::Distracted, None);
    let effect = format!(
        "Bloodlust: {} bit nobody — Distracted, and a Turnover",
        hungry.name()
    );
    m.emit(Event::SkillTriggered(SkillTriggered::of(
        vampire,
        Skill::Bloodlust,
        effect,
    )))?;
    m.emit_status(vampire)?;
    let ball = ball_under(m, vampire);
    m.trigger_turnover("Bloodlust: no Thrall Lineman bitten")?;
    Ok(drop_ball(ball).into_iter().collect())
}

fn thralls_beside(m: &Match, vampire: &Player) -> Vec<PlayerId> {
    if !vampire.is(Status::Active) {
        return Vec::new();
    }
    let teammates: Vec<&Player> = m.teammates_of(vampire.id).collect();
    adjacent_thralls(vampire, &teammates)
        .into_iter()
        .map(|thrall| thrall.id)
        .collect()
}

fn choose_thrall(m: &mut Match, vampire: PlayerId) -> Flow<Option<PlayerId>> {
    let hungry = m.player(vampire)?;
    let (name, chooser) = (hungry.card.name.clone(), hungry.team);
    let thralls = thralls_beside(m, hungry);
    if thralls.is_empty() {
        return Ok(None);
    }
    if let [thrall] = *thralls.as_slice() {
        let prompt = format!("Bloodlust: {name} bites {}?", m.player(thrall)?.name());
        let question = ReactionQuestion::of(m.player(vampire)?, Skill::Bloodlust, prompt);
        return Ok(m.accepts(question)?.then_some(thrall));
    }
    let question = BiteQuestion {
        player: vampire,
        chooser,
        targets: thralls.clone(),
        purpose: None,
    };
    let Answer::Bite(Some(chosen)) = m.ask(Question::Bite(question))? else {
        return Ok(None);
    };
    Ok(thralls.into_iter().find(|thrall| *thrall == chosen))
}
