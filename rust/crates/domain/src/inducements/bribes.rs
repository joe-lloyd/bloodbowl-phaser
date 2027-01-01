use alloc::format;

use crate::{
    events::Event,
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    inducements::{
        inventory::{inducement_uses_left, spend_inducement},
        match_inducements::ask_plain_reaction,
    },
    state::{inducements::Inducement, questions::ReactionQuestion},
};

pub const BRIBE_DECISION: &str = "Bribe";

const WORKS_ON: i32 = 2;

fn free_bribes(m: &Match, team: TeamId) -> i32 {
    m.bribes.as_ref().map_or(0, |bribes| bribes.count(team))
}

#[must_use]
pub fn bribes_left(m: &Match, team: TeamId) -> i32 {
    free_bribes(m, team).saturating_add(inducement_uses_left(m, team, Inducement::Bribe))
}

fn spend_bribe(m: &mut Match, team: TeamId) -> Flow {
    if free_bribes(m, team) > 0
        && let Some(bribes) = &mut m.bribes
    {
        bribes.add(team, -1);
        return Ok(());
    }
    spend_inducement(m, team, Inducement::Bribe).map(|_| ())
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Bribe {
    pub roll: i32,
    pub works: bool,
}

pub fn wants_to_bribe(m: &mut Match, player: PlayerId) -> Flow<bool> {
    let accused = m.player(player)?;
    let (name, team) = (accused.card.name.clone(), accused.team);
    let held = bribes_left(m, team);
    if held <= 0 {
        return Ok(false);
    }
    let prompt = format!(
        "{name} is being Sent-off. Use a Bribe ({held} left)? A 2+ keeps them on the pitch."
    );
    let question = ReactionQuestion {
        player,
        chooser: team,
        skill: BRIBE_DECISION.into(),
        prompt,
        opponent: None,
        after_push: None,
        square: None,
        scatter: None,
    };
    ask_plain_reaction(m, question)
}

pub fn pay_bribe(m: &mut Match, player: PlayerId) -> Flow<Bribe> {
    let accused = m.player(player)?;
    let (name, team) = (accused.card.name.clone(), accused.team);
    spend_bribe(m, team)?;
    let roll = m.roll_d6(&format!("Bribe ({name})"), Some(team))?;
    let works = roll >= WORKS_ON;
    m.emit(Event::Notification(if works {
        format!("Bribe accepted ({roll}): {name} stays on the pitch.")
    } else {
        format!("The referee pockets the Bribe ({roll}): {name} is Sent-off anyway.")
    }))?;
    Ok(Bribe { roll, works })
}
