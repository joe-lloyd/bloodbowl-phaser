use alloc::{format, string::String, vec::Vec};

use crate::{
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    inducements::inventory::grant_free_potion,
    kickoff::{
        guards_block::{GuardOutcome, chosen_guard_outcome, guard_dice},
        kickoff_dice::{
            Draw, LoggedEffect, Resolver, ResolverContext, RollOffModifier, RollOffRule,
            dice_shown, draw_players, everyone_on_pitch, knock_down_with_armour, on_pitch,
            picks_which, players_in_wide_zone, random_pitch_players, random_wide_zone, roll_off,
            shove_back, stun_players, tell_drive_effect,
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
    let mut draws = Vec::new();
    for team in roll_off(m, &rule, ctx.sides)? {
        let reason = format!("Riot: D3 {} players", m.team(team)?.name());
        let count = m.roll_d3(&reason, Some(team))?;
        draws.push(Draw {
            reason: picks_which(m, "Riot", team)?,
            team: Some(team),
            pool: on_pitch(m, team),
            count: usize::try_from(count).unwrap_or(0),
        });
    }
    dice_shown(m);
    let picks = draw_players(m, &draws)?;
    for player in picks.into_iter().flatten() {
        let team = m.player(player)?.team;
        stun_players(m, ctx, &[(team, player)])?;
    }
    Ok(())
}

fn pony_dodge(m: &mut Match, ctx: &mut ResolverContext, player: PlayerId) -> Flow<bool> {
    let dodger = m.player(player)?;
    let (team, target, name) = (
        dodger.team,
        i32::from(dodger.stats.ag),
        String::from(dodger.name()),
    );
    if dodger.stats.st >= PONY_AVOIDS_STRENGTH {
        ctx.grant(team, format!("the pony goes round {name}"));
        return Ok(true);
    }
    let dodge = m.roll_skill_check(Check {
        reason: "Stray Pony: Dodge",
        target,
        modifier: 0,
        player: Some(&name),
        team: Some(team),
    })?;
    Ok(dodge.success)
}

fn stray_pony(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let everyone = everyone_on_pitch(m, ctx);
    let mut shoved = Vec::new();
    for player in line_of_scrimmage_players(m, &everyone) {
        if shove_back(m, ctx, player)? {
            shoved.push(player);
        }
    }
    let mut trampled = Vec::new();
    for player in shoved {
        if !pony_dodge(m, ctx, player)? {
            trampled.push(player);
        }
    }
    dice_shown(m);
    for player in trampled {
        let hit = m.player(player)?;
        ctx.grant(hit.team, format!("{} is trampled by the pony", hit.name()));
        knock_down_with_armour(m, player, TRAMPLED_ARMOUR)?;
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
    let Some(&(_, victim)) = random_pitch_players(m, &[team], "Throw a Bomb")?.first() else {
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

fn slowest_players(m: &mut Match, teams: &[TeamId]) -> Flow<Vec<PlayerId>> {
    let mut draws = Vec::new();
    for &team in teams {
        let players = on_pitch(m, team);
        let pace = |player: &PlayerId| m.find(*player).map(|player| player.stats.ma);
        let slowest = players.iter().filter_map(pace).min();
        let pool: Vec<PlayerId> = players
            .iter()
            .copied()
            .filter(|player| pace(player) == slowest)
            .collect();
        draws.push(Draw {
            reason: picks_which(m, "Guards!", team)?,
            team: Some(team),
            count: 1,
            pool,
        });
    }
    let (certain, tied): (Vec<Draw>, Vec<Draw>) =
        draws.into_iter().partition(|draw| draw.pool.len() <= 1);
    let picks = draw_players(m, &tied)?;
    let certain = certain.into_iter().flat_map(|draw| draw.pool);
    Ok(certain.chain(picks.into_iter().flatten()).collect())
}

fn guards_block(m: &mut Match, ctx: &mut ResolverContext, blocked: &Blocked) -> Flow {
    let Blocked { target, outcome } = *blocked;
    let team = m.player(target)?.team;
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

struct Blocked {
    target: PlayerId,
    outcome: GuardOutcome,
}

fn guards(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let mut blocks = Vec::new();
    for target in slowest_players(m, &ctx.sides.both())? {
        let hit = m.player(target)?;
        let (team, dice) = (hit.team, guard_dice(hit.stats.st.into()));
        let faces = m.roll_block_dice(dice.count, Some(team))?;
        let outcome = chosen_guard_outcome(&faces, m.player(target)?, dice.chooser);
        blocks.push(Blocked { target, outcome });
    }
    dice_shown(m);
    for blocked in &blocks {
        guards_block(m, ctx, blocked)?;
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
