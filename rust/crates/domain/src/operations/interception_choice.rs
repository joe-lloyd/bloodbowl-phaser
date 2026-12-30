use alloc::string::String;

use crate::{
    game::{Flow, Match},
    ids::PlayerId,
    state::questions::{Answer, InterceptionQuestion, Interceptor, Question},
};

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct InterceptionCandidate {
    pub player: PlayerId,
    pub name: String,
    pub base: i32,
    pub marking: i32,
    pub modifier: i32,
}

pub fn choose_interceptor<'a>(
    m: &mut Match,
    passer: PlayerId,
    candidates: &'a [InterceptionCandidate],
) -> Flow<Option<&'a InterceptionCandidate>> {
    let Some(first) = candidates.first() else {
        return Ok(None);
    };
    let offered = candidates.iter().map(|candidate| Interceptor {
        player: candidate.player,
        name: Some(candidate.name.clone()),
        modifier: candidate.modifier,
    });
    let question = InterceptionQuestion {
        chooser: m.player(first.player)?.team,
        passer,
        candidates: offered.collect(),
    };
    let answer = m.ask(Question::Interception(question))?;
    Ok(candidates
        .iter()
        .find(|candidate| answer == Answer::Interceptor(Some(candidate.player))))
}
