use alloc::{string::String, vec::Vec};

use crate::{
    events::{Event, SkillOutcome, SkillTriggered},
    game::{Flow, Match},
    ids::PlayerId,
    skill::Skill,
    state::{
        player::Player,
        questions::{Answer, Question, ReactionQuestion},
    },
};

impl SkillTriggered {
    #[must_use]
    pub fn of(player: PlayerId, skill: Skill, effect: impl Into<String>) -> Self {
        Self {
            player,
            skill: skill.word().into(),
            effect: effect.into(),
            outcome: None,
        }
    }

    #[must_use]
    pub fn used(player: PlayerId, skill: Skill, effect: impl Into<String>) -> Self {
        Self::of(player, skill, effect).ending(SkillOutcome::Used)
    }

    #[must_use]
    pub fn ending(self, outcome: SkillOutcome) -> Self {
        Self {
            outcome: Some(outcome),
            ..self
        }
    }
}

pub(crate) trait Telling {
    fn tell(&mut self, holder: PlayerId, skill: Skill, effect: impl Into<String>);
}

impl Telling for Vec<SkillTriggered> {
    fn tell(&mut self, holder: PlayerId, skill: Skill, effect: impl Into<String>) {
        self.push(SkillTriggered::of(holder, skill, effect));
    }
}

impl ReactionQuestion {
    #[must_use]
    pub fn of(player: &Player, skill: Skill, prompt: String) -> Self {
        Self {
            player: player.id,
            chooser: player.team,
            skill: skill.word().into(),
            prompt,
            opponent: None,
            after_push: None,
            square: None,
            scatter: None,
        }
    }
}

impl Match {
    pub fn announce(&mut self, triggers: Vec<SkillTriggered>) -> Flow {
        for trigger in triggers {
            self.emit(Event::SkillTriggered(trigger))?;
        }
        Ok(())
    }

    pub fn accepts(&mut self, question: ReactionQuestion) -> Flow<bool> {
        Ok(self.ask(Question::Reaction(question))? == Answer::Accept(true))
    }
}
