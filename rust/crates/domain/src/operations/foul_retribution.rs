use alloc::{format, sync::Arc};

use crate::{
    events::{CasualtyCause, Event},
    game::{Flow, Match},
    ids::PlayerId,
    operations::{
        armour_operation::{
            AnnounceArmourArgs, Armour, ArmourRoll, announce_armour, armour, armour_broken,
            fold_armour_roll,
        },
        knock_down::{
            SpecialArmourHit, bounce_if_ball_under, knock_down_player, settle_special_armour,
        },
    },
    variants::FoulRetribution,
};

const RETRIBUTION_HITS_ON: i32 = 4;
const ROCK_ARMOUR_BONUS: i32 = 1;

fn retribution_hits(m: &mut Match, reason: &str, target: PlayerId) -> Flow<bool> {
    let victim = m.player(target)?;
    let (reason, team) = (format!("{reason} ({})", victim.name()), victim.team);
    Ok(m.roll_d6(&reason, Some(team))? >= RETRIBUTION_HITS_ON)
}

pub fn sand_stops_foul(m: &mut Match, fouler: PlayerId, target: PlayerId) -> Flow<bool> {
    if m.format.rules.foul_retribution != FoulRetribution::Sand {
        return Ok(false);
    }
    let does_hit = retribution_hits(m, "Sand in the Face", target)?;
    let name = m.player(target)?.name();
    if !does_hit {
        let text = format!("{name} misses with the sand: the Foul goes ahead");
        m.emit(Event::GameLog(text))?;
        return Ok(false);
    }
    let text = format!(
        "{name} throws sand in {}'s face: Knocked Down",
        m.player(fouler)?.name()
    );
    m.emit(Event::GameLog(text))?;
    knock_down_player(m, fouler)?;
    bounce_if_ball_under(m, fouler)?;
    let hit = Armour {
        cause: CasualtyCause::Special,
        ..Armour::of(fouler)
    };
    m.add_next(move |m| armour(m, hit))?;
    m.commit_action(fouler)?;
    m.trigger_turnover("Sand in the Face")?;
    Ok(true)
}

pub fn rock_from_the_crowd(m: &mut Match, fouler: PlayerId, target: PlayerId) -> Flow {
    if m.format.rules.foul_retribution != FoulRetribution::Rock || m.player(fouler)?.at.is_none() {
        return Ok(());
    }
    if !retribution_hits(m, "Rock from the Crowd", target)? {
        return Ok(());
    }
    let hit = m.player(fouler)?;
    let (card, dice_team) = (Arc::clone(&hit.card), hit.team);
    m.emit(Event::GameLog(format!(
        "The crowd hits {} with a rock",
        card.name
    )))?;
    let roll_type = format!("Armour Roll ({})", card.name);
    let total = m.roll_2d6(&roll_type, Some(dice_team))?;
    let roll = ArmourRoll {
        armour_modifier: ROCK_ARMOUR_BONUS,
        ..ArmourRoll::of(fouler, total)
    };
    let ctx = fold_armour_roll(m, &[], roll)?;
    let broken = armour_broken(m, &ctx, total);
    let rolled = total.saturating_add(ctx.armour_modifier);
    announce_armour(
        m,
        AnnounceArmourArgs {
            player: fouler,
            roll: rolled,
            broken,
            roll_type: &roll_type,
            dice_team,
        },
    )?;
    let injury_modifier = ctx.injury_modifier;
    let hit = SpecialArmourHit {
        victim: fouler,
        caused_by: None,
        broken,
        injury_modifier,
        announce_break: true,
    };
    if settle_special_armour(m, hit)? {
        return m.trigger_turnover("Hit by a Rock");
    }
    Ok(())
}
