use alloc::{format, vec::Vec};

use crate::{
    game::{Flow, Match, invalid_roll},
    ids::{PlayerId, TeamId},
    inducements::{
        inventory::inducement_count,
        match_inducements::{get_match_inducements, revoke_grant},
        potion_shared::grant_skills,
        variant_state::get_variant_inducements,
    },
    skill::Skill,
    state::inducements::{HeldSouvenir, Inducement, Souvenir},
};

const fn souvenir_skills(souvenir: Souvenir) -> &'static [Skill] {
    match souvenir {
        Souvenir::SportsSandals | Souvenir::SuntanLotion | Souvenir::StickyBun => &[],
        Souvenir::Thong => &[Skill::DisturbingPresence],
        Souvenir::Sunglasses => &[Skill::Accurate, Skill::SafePass],
        Souvenir::Bottle => &[Skill::Stab],
        Souvenir::PukaShellNecklace => &[Skill::Pro],
        Souvenir::Gatorcade => &[Skill::Frenzy, Skill::JumpUp, Skill::NoBall],
    }
}

fn souvenir_for_roll(roll: i32) -> Flow<Souvenir> {
    let place = usize::try_from(roll.clamp(1, 8).saturating_sub(1)).unwrap_or(0);
    let souvenir = Souvenir::ALL.get(place).copied();
    souvenir.map_or_else(|| invalid_roll("No souvenir for", roll), Ok)
}

pub fn roll_souvenirs(m: &mut Match) -> Flow<Vec<HeldSouvenir>> {
    if core::mem::replace(&mut get_variant_inducements(m).souvenirs_rolled, true) {
        return Ok(Vec::new());
    }
    let mut rolled = Vec::new();
    for team in m.team_ids() {
        let reason = format!("Souvenir Shop ({})", m.team(team)?.name());
        for _ in 0..inducement_count(m, team, Inducement::Souvenir) {
            let souvenir = souvenir_for_roll(m.roll_d8(&reason, Some(team))?)?;
            rolled.push(HeldSouvenir {
                team,
                souvenir,
                player: None,
            });
        }
    }
    get_variant_inducements(m)
        .souvenirs
        .extend(rolled.iter().cloned());
    Ok(rolled)
}

#[must_use]
pub fn unassigned_souvenirs(m: &Match, team: TeamId) -> Vec<HeldSouvenir> {
    let variant = m
        .match_inducements
        .as_ref()
        .and_then(|held| held.variant.as_ref());
    let souvenirs = variant.into_iter().flat_map(|variant| &variant.souvenirs);
    souvenirs
        .filter(|held| held.team == team && held.player.is_none())
        .cloned()
        .collect()
}

pub fn assign_souvenir(m: &mut Match, held: &HeldSouvenir, player: PlayerId) -> Flow {
    let souvenirs = &mut get_variant_inducements(m).souvenirs;
    if let Some(carried) = souvenirs.iter_mut().find(|other| *other == held) {
        carried.player = Some(player);
    }
    let before = get_match_inducements(m).grants.len();
    grant_skills(m, player, souvenir_skills(held.souvenir))?;
    let grants = get_match_inducements(m).grants.split_off(before);
    get_variant_inducements(m).half_grants.extend(grants);
    Ok(())
}

pub fn break_souvenirs(m: &mut Match) -> Flow {
    let Some(variant) = m
        .match_inducements
        .as_mut()
        .and_then(|held| held.variant.as_mut())
    else {
        return Ok(());
    };
    variant.souvenirs.retain(|held| held.player.is_none());
    let grants = core::mem::take(&mut variant.half_grants);
    grants.iter().try_for_each(|grant| revoke_grant(m, grant))
}
