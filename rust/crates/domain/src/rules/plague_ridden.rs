use alloc::{format, sync::Arc};

use crate::{
    events::{Event, SkillTriggered},
    game::{Flow, Match},
    ids::PlayerId,
    rules::raise_dead::{add_reserve_lineman, raise_dead},
    skill::Skill,
    state::{player::Player, words::KeyWord},
    words::words,
};

words!(CasualtyCause {
    Block = "block", Special = "special", Foul = "foul", Dodge = "dodge", LethalFlight = "lethal-flight",
    LashOut = "lash-out",
});

fn is_plague_ridden_eligible_target(target: &Player) -> bool {
    !target.has_keyword(KeyWord::BigGuy)
        && !target.has(Skill::Decay)
        && !target.has(Skill::Regeneration)
        && !target.has(Skill::Stunty)
}

#[must_use]
pub fn plague_ridden_applies(killer: &Player, victim: &Player, cause: Option<CasualtyCause>) -> bool {
    cause == Some(CasualtyCause::Block)
        && killer.has(Skill::PlagueRidden)
        && killer.plague_ridden_used != Some(true)
        && killer.team != victim.team
        && is_plague_ridden_eligible_target(victim)
}

#[derive(Clone, Copy, Debug)]
pub struct ConfirmKillArgs {
    pub victim: PlayerId,
    pub killer: Option<PlayerId>,
    pub arms_plague_ridden: bool,
}

fn spread_plague(m: &mut Match, killer: PlayerId, victim: PlayerId) -> Flow {
    let Some(added) = add_reserve_lineman(m, m.player(killer)?.team)? else {
        return Ok(());
    };
    m.player_mut(killer)?.plague_ridden_used = Some(true);
    let name = |player: PlayerId| m.player(player).map(|player| Arc::clone(&player.card.name));
    let (killer_name, victim_name, added_name) = (name(killer)?, name(victim)?, name(added)?);
    m.emit(Event::SkillTriggered(SkillTriggered {
        player: killer,
        skill: Skill::PlagueRidden.word().into(),
        effect: Some(format!("Plague Ridden: {victim_name}'s death summons {added_name} to the Reserves")),
        ..SkillTriggered::default()
    }))?;
    m.emit(Event::UiNotification(format!("Plague Ridden — {killer_name} adds {added_name} to the Reserves!")))?;
    m.emit(Event::RefreshBoard)
}

pub fn confirm_kill(m: &mut Match, args: ConfirmKillArgs) -> Flow {
    let ConfirmKillArgs { victim, killer, arms_plague_ridden } = args;
    m.emit(Event::PlayerKilled(PlayerKilled { causer: killer, victim }))?;
    raise_dead(m, victim)?;
    match killer.filter(|_| arms_plague_ridden) {
        Some(killer) => spread_plague(m, killer, victim),
        None => Ok(()),
    }
}
