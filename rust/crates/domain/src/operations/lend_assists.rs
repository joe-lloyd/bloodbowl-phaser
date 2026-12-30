use crate::{
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    state::questions::{Answer, AssistAction, AssistSide, CrossAssistQuestion, Question},
    validators::cross_assists::{Contact, Lent, TeamOffers, cross_assist_offers},
};

#[derive(Clone, Copy, Debug)]
pub struct LendAssistsArgs {
    pub attacker: PlayerId,
    pub defender: PlayerId,
    pub action: AssistAction,
    pub active_team: Option<TeamId>,
}

pub fn lend_assists(m: &mut Match, args: LendAssistsArgs) -> Flow<Lent> {
    let LendAssistsArgs {
        attacker,
        defender,
        action,
        active_team,
    } = args;
    let contact = Contact {
        attacker: m.player(attacker)?,
        defender: m.player(defender)?,
        action,
        active_team,
    };
    let mut lent = Lent::default();
    for TeamOffers { team, offers } in cross_assist_offers(m, contact) {
        let question = CrossAssistQuestion {
            chooser: team,
            attacker,
            defender,
            action,
            offers,
        };
        let Answer::CrossAssist(pledges) = m.ask(Question::CrossAssist(question))? else {
            continue;
        };
        for (player, side) in pledges {
            match side {
                AssistSide::Attacker => lent.attacker.push(player),
                AssistSide::Defender => lent.defender.push(player),
            }
        }
    }
    Ok(lent)
}
