use alloc::{format, string::String, vec::Vec};

use crate::{
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    inducements::inventory::grant_free_potion,
    kickoff::{
        guards_block::{GuardOutcome, chosen_guard_outcome, guard_dice},
        kickoff_dice::{
            D16Pick, LoggedEffect, RandomPlayers, Resolver, ResolverContext, RollOffModifier,
            RollOffRule, dice_shown, everyone_on_pitch, knock_down_with_armour, on_pitch,
            pick_on_d16, picks_which, place_prone_and_stunned, players_in_wide_zone,
            random_pitch_player, random_players, random_wide_zone, roll_off, shove_back,
            tell_drive_effect,
        },
        kickoff_shoves::line_of_scrimmage_players,
    },
    operations::bombardier_operation::{BombBlast, bomb_blast},
    rolls::Check,
    rules::player_location::{PlayerDestination, move_player_to_box},
    state::{inducements::Inducement, kick::KickoffEvent},
};

const PONY_AVOIDS_STRENGTH: i8 = 5;
const TRAMPLED_ARMOUR: i32 = 2;

pub(crate) fn grant_potions(m: &mut Match, ctx: &mut ResolverContext, potion: Inducement) -> Flow {
    let detail = format!("gains a free {potion}");
    for team in ctx.sides.both() {
        grant_free_potion(m, team, potion)?;
        ctx.grant(team, detail.as_str());
        tell_drive_effect(
            m,
            LoggedEffect {
                team,
                effect: "magic-potion",
                detail: &detail,
            },
        )?;
    }
    Ok(())
}

fn potion_peddler(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    grant_potions(m, ctx, Inducement::MagicPotion)
}

fn loose_masonry(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let zone = random_wide_zone(m, "Loose Masonry")?;
    for player in players_in_wide_zone(m, ctx, zone) {
        let hit = m.player(player)?;
        ctx.grant(
            hit.team,
            format!("{} is Knocked Down by falling bricks", hit.name()),
        );
        knock_down_with_armour(m, player, 0)?;
    }
    Ok(())
}

fn riot(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let rule = RollOffRule::lowest("Riot", "lower roll has D3 players Stunned");
    for team in roll_off(m, &rule, ctx.sides)? {
        let reason = format!("Riot: D3 {} players", m.team(team)?.name());
        let count = m.roll_d3(&reason, Some(team))?;
        dice_shown(m);
        let reason = picks_which(m, "Riot", team)?;
        let pool = on_pitch(m, team);
        for player in random_players(
            m,
            pool,
            RandomPlayers {
                reason: &reason,
                team,
                count,
            },
        )? {
            place_prone_and_stunned(m, player)?;
            ctx.grant(
                team,
                format!(
                    "{} is Placed Prone and Stunned by the riot",
                    m.player(player)?.name()
                ),
            );
        }
    }
    Ok(())
}

fn pony_dodge(m: &mut Match, ctx: &mut ResolverContext, player: PlayerId) -> Flow {
    let dodger = m.player(player)?;
    let (team, target, name) = (
        dodger.team,
        i32::from(dodger.stats.ag),
        String::from(dodger.name()),
    );
    if dodger.stats.st >= PONY_AVOIDS_STRENGTH {
        ctx.grant(team, format!("the pony goes round {name}"));
        return Ok(());
    }
    let dodge = m.roll_skill_check(Check {
        reason: "Stray Pony: Dodge",
        target,
        modifier: 0,
        player: Some(&name),
        team: Some(team),
    })?;
    dice_shown(m);
    if dodge.success {
        return Ok(());
    }
    ctx.grant(team, format!("{name} is trampled by the pony"));
    knock_down_with_armour(m, player, TRAMPLED_ARMOUR)
}

fn stray_pony(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let everyone = everyone_on_pitch(m, ctx);
    for player in line_of_scrimmage_players(m, &everyone) {
        if shove_back(m, ctx, player)? {
            pony_dodge(m, ctx, player)?;
        }
    }
    Ok(())
}

fn throw_a_bomb(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let rule = RollOffRule::lowest("Throw a Bomb", "lower total is bombed")
        .plus(RollOffModifier::DedicatedFans);
    let &[team] = roll_off(m, &rule, ctx.sides)?.as_slice() else {
        ctx.grant(ctx.sides.kicking, "the bomb is a dud");
        return Ok(());
    };
    let Some(victim) = random_pitch_player(m, team, "Throw a Bomb")? else {
        return Ok(());
    };
    let hit = m.player(victim)?;
    let Some(square) = hit.at else {
        return Ok(());
    };
    ctx.grant(
        team,
        format!("{} is hit by a bomb from the crowd", hit.name()),
    );
    m.run_to_rest(move |m| bomb_blast(m, BombBlast { square }))
}

fn slowest_player(m: &mut Match, team: TeamId) -> Flow<Option<PlayerId>> {
    let players = on_pitch(m, team);
    let pace = |player: &PlayerId| m.find(*player).map(|player| player.stats.ma);
    let slowest = players.iter().filter_map(pace).min();
    let tied: Vec<PlayerId> = players
        .iter()
        .copied()
        .filter(|player| pace(player) == slowest)
        .collect();
    if tied.len() <= 1 {
        return Ok(tied.first().copied());
    }
    let reason = picks_which(m, "Guards!", team)?;
    pick_on_d16(
        m,
        &tied,
        D16Pick {
            reason: &reason,
            team: Some(team),
        },
    )
}

fn guards_block(m: &mut Match, ctx: &mut ResolverContext, target: PlayerId) -> Flow {
    let team = m.player(target)?.team;
    let dice = guard_dice(m.player(target)?.stats.st.into());
    let faces = m.roll_block_dice(dice.count, Some(team))?;
    dice_shown(m);
    let outcome = chosen_guard_outcome(&faces, m.player(target)?, dice.chooser);
    let name = String::from(m.player(target)?.name());
    let effect = match outcome {
        GuardOutcome::Pushed => {
            shove_back(m, ctx, target)?;
            format!("{name} is shoved back by the Watch")
        }
        GuardOutcome::Arrested => {
            move_player_to_box(m, target, PlayerDestination::SentOff)?;
            format!("{name} is arrested for the rest of the game")
        }
        GuardOutcome::Safe => format!("{name} shrugs off the Watch"),
    };
    ctx.grant(team, effect);
    Ok(())
}

fn guards(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    for team in ctx.sides.both() {
        if let Some(target) = slowest_player(m, team)? {
            guards_block(m, ctx, target)?;
        }
    }
    Ok(())
}

pub(crate) static STREET_BOWL_RESOLVERS: [(KickoffEvent, Resolver); 6] = [
    (KickoffEvent::LooseMasonry, loose_masonry),
    (KickoffEvent::Riot, riot),
    (KickoffEvent::StrayPony, stray_pony),
    (KickoffEvent::PotionPeddler, potion_peddler),
    (KickoffEvent::ThrowABomb, throw_a_bomb),
    (KickoffEvent::Guards, guards),
];
