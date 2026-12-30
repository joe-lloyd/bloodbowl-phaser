use alloc::vec::Vec;

use crate::{
    events::{BlockRollData, Event, RerollUsed, SkillOutcome, SkillTriggered},
    game::{Flow, Match, fault},
    ids::PlayerId,
    json::Json,
    kickoff::ball_conditions::{RerolledRoll, team_reroll_barred},
    managers::block_manager_base::is_blitz_block,
    rolls::Check,
    skill::Skill,
    skills::{
        reroll_arbiter::{
            consume_once, consume_veteran_reroll, once_available, team_reroll_available,
            veteran_reroll_available,
        },
        rerolls::{PRO_TARGET, spend_team_reroll},
    },
    state::{
        player::Player,
        questions::{BlockDie, ChoiceStage, RerollSource},
        words::BlockFace,
    },
};

pub(crate) fn faces(results: &[BlockDie]) -> Json {
    Json::List(
        results
            .iter()
            .map(|die| Json::Text(die.label().into()))
            .collect(),
    )
}

fn block_knocks_attacker_down(attacker: &Player, roll: &BlockRollData) -> bool {
    let knocks_down = |die: &BlockDie| match die.0 {
        BlockFace::Skull => true,
        BlockFace::BothDown => !attacker.has(Skill::Block),
        BlockFace::Push | BlockFace::Pow | BlockFace::PowDodge => false,
    };
    if roll.is_attacker_choice {
        !roll.results.is_empty() && roll.results.iter().all(knocks_down)
    } else {
        roll.results.iter().any(knocks_down)
    }
}

fn is_active(m: &Match, player: &Player) -> bool {
    m.active_as(player.id).is_some()
}

fn pro_usable(m: &Match, attacker: &Player) -> bool {
    attacker.has(Skill::Pro) && is_active(m, attacker) && once_available(m, attacker.id, Skill::Pro)
}

fn brawler_usable(m: &Match, attacker: &Player) -> bool {
    attacker.has(Skill::Brawler)
        && is_active(m, attacker)
        && !is_blitz_block(m, attacker.id)
        && once_available(m, attacker.id, Skill::Brawler)
}

fn team_reroll_usable(m: &Match, attacker: &Player) -> bool {
    team_reroll_available(m, attacker.team) && !team_reroll_barred(m, RerolledRoll::Block)
}

fn veteran_usable(m: &Match, attacker: &Player, roll: &BlockRollData) -> bool {
    veteran_reroll_available(m, attacker.id) && block_knocks_attacker_down(attacker, roll)
}

pub(crate) fn offer_block_rerolls(m: &Match, roll: &mut BlockRollData) -> Flow {
    let attacker = m.player(roll.attacker)?;
    let has_both_down = roll.results.contains(&BlockDie(BlockFace::BothDown));
    roll.veteran_reroll_available = Some(veteran_usable(m, attacker, roll));
    roll.team_reroll_available = Some(team_reroll_usable(m, attacker));
    roll.pro_available = Some(pro_usable(m, attacker));
    roll.brawler_available = Some(brawler_usable(m, attacker) && has_both_down);
    Ok(())
}

fn pending_of(m: &mut Match, attacker: PlayerId) -> Option<&mut BlockRollData> {
    m.blocks
        .pending_roll
        .as_mut()
        .filter(|roll| roll.attacker == attacker)
}

fn close_offers(roll: &mut BlockRollData) -> BlockRollData {
    roll.team_reroll_available = Some(false);
    roll.pro_available = Some(false);
    roll.brawler_available = Some(false);
    roll.veteran_reroll_available = Some(false);
    roll.choice_stage = Some(ChoiceStage::Pick);
    roll.clone()
}

fn close_rerolls(m: &mut Match, attacker: PlayerId) -> Flow {
    match pending_of(m, attacker).map(close_offers) {
        Some(closed) => m.emit(Event::BlockDiceRolled(closed)),
        None => Ok(()),
    }
}

pub fn keep_block_dice(m: &mut Match, attacker: PlayerId) -> Flow {
    let pending = pending_of(m, attacker)
        .filter(|roll| roll.choice_stage == Some(ChoiceStage::AttackerReroll));
    match pending.map(close_offers) {
        Some(kept) => m.emit(Event::BlockDiceKept(kept)),
        None => Ok(()),
    }
}

struct Rerolled {
    attacker: PlayerId,
    source: RerollSource,
    skill: Option<Skill>,
}

fn put_dice(m: &mut Match, rerolled: &Rerolled, results: Vec<BlockDie>) -> Flow {
    let Rerolled {
        attacker: player,
        source,
        skill,
    } = *rerolled;
    let after = faces(&results);
    let Some(pending) = pending_of(m, player) else {
        return Ok(());
    };
    let before = faces(&core::mem::replace(&mut pending.results, results));
    m.emit(Event::RerollUsed(RerollUsed {
        player,
        source,
        roll_kind: "block".into(),
        skill: skill.map(|skill| skill.word().into()),
        before,
        after,
    }))
}

fn reroll_all(m: &mut Match, rerolled: &Rerolled, dice: i32) -> Flow {
    let team = m.player(rerolled.attacker)?.team;
    let results = m.roll_block_dice(usize::try_from(dice).unwrap_or(0), Some(team))?;
    put_dice(m, rerolled, results)
}

pub fn team_reroll_block(m: &mut Match, attacker: PlayerId) -> Flow {
    let Some(dice) = pending_of(m, attacker).map(|roll| roll.num_dice) else {
        return Ok(());
    };
    if !team_reroll_usable(m, m.player(attacker)?) {
        return Ok(());
    }
    if spend_team_reroll(m, attacker)? {
        reroll_all(
            m,
            &Rerolled {
                attacker,
                source: RerollSource::Team,
                skill: None,
            },
            dice,
        )?;
    }
    close_rerolls(m, attacker)
}

fn reroll_one(m: &mut Match, rerolled: &Rerolled, place: usize) -> Flow {
    let team = m.player(rerolled.attacker)?.team;
    let Some(&die) = m.roll_block_dice(1, Some(team))?.first() else {
        return fault("Block dice roll returned no result");
    };
    let mut results = pending_of(m, rerolled.attacker).map_or_default(|roll| roll.results.clone());
    if let Some(held) = results.get_mut(place) {
        *held = die;
    }
    put_dice(m, rerolled, results)
}

pub fn pro_reroll_block_die(m: &mut Match, attacker: PlayerId, die_index: i32) -> Flow {
    let dice = pending_of(m, attacker).map_or(0, |roll| roll.results.len());
    let Some(place) = usize::try_from(die_index)
        .ok()
        .filter(|place| *place < dice)
    else {
        return Ok(());
    };
    let user = m.player(attacker)?;
    if !pro_usable(m, user) {
        return Ok(());
    }
    let name = user.card.name.clone();
    consume_once(m, attacker, Skill::Pro)?;
    let check = Check {
        reason: "Pro",
        target: PRO_TARGET,
        modifier: 0,
        player: Some(&name),
        team: None,
    };
    let trigger = if m.roll_skill_check(check)?.success {
        reroll_one(
            m,
            &Rerolled {
                attacker,
                source: RerollSource::Pro,
                skill: None,
            },
            place,
        )?;
        SkillTriggered::of(attacker, Skill::Pro, "Pro: re-rolled a block die")
            .ending(SkillOutcome::Passed)
    } else {
        SkillTriggered::of(
            attacker,
            Skill::Pro,
            "Pro: the attempt fails — no other re-roll may be used",
        )
        .ending(SkillOutcome::Failed)
    };
    m.emit(Event::SkillTriggered(trigger))?;
    close_rerolls(m, attacker)
}

pub fn brawler_reroll_block_die(m: &mut Match, attacker: PlayerId) -> Flow {
    let offered = pending_of(m, attacker).filter(|roll| roll.brawler_available == Some(true));
    let place = offered.and_then(|roll| {
        roll.results
            .iter()
            .position(|die| die.0 == BlockFace::BothDown)
    });
    let Some(place) = place else {
        return Ok(());
    };
    if !brawler_usable(m, m.player(attacker)?) {
        return Ok(());
    }
    consume_once(m, attacker, Skill::Brawler)?;
    reroll_one(
        m,
        &Rerolled {
            attacker,
            source: RerollSource::Skill,
            skill: Some(Skill::Brawler),
        },
        place,
    )?;
    let trigger = SkillTriggered::of(attacker, Skill::Brawler, "Brawler: re-rolled a Both Down");
    m.emit(Event::SkillTriggered(trigger.ending(SkillOutcome::Used)))?;
    close_rerolls(m, attacker)
}

pub fn veteran_reroll_block(m: &mut Match, attacker: PlayerId) -> Flow {
    let Some(roll) = pending_of(m, attacker).cloned() else {
        return Ok(());
    };
    if !veteran_usable(m, m.player(attacker)?, &roll) {
        return Ok(());
    }
    consume_veteran_reroll(m, attacker)?;
    reroll_all(
        m,
        &Rerolled {
            attacker,
            source: RerollSource::Veteran,
            skill: None,
        },
        roll.num_dice,
    )?;
    close_rerolls(m, attacker)
}
