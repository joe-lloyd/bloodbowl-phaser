use alloc::{format, string::ToString as _, vec::Vec};

use crate::{
    events::{CasualtyCause, Event, InjuryResult, PlayerCasualtyInflicted},
    game::{Flow, Match},
    ids::PlayerId,
    kickoff::{
        drive_effects::{add_drive_condition, get_drive_effects},
        kickoff_dice::{
            Resolver, ResolverContext, RollOffModifier, RollOffRule, dice_shown, everyone_on_pitch,
            note_both_teams, place_prone, place_prone_and_stunned, players_in_wide_zone,
            random_pitch_player, random_wide_zone, roll_off, shove_back, special_armour,
            stun_a_loser,
        },
        kickoff_shoves::{line_of_scrimmage_players, within_two_of_obstacle},
        street_bowl_resolvers::grant_potions,
    },
    managers::turn_manager::get_turn_number,
    operations::casualty_operation::{Casualty, CasualtyOutcome, casualty},
    rules::player_location::{PlayerDestination, move_player_to_box},
    state::{
        inducements::Inducement,
        kick::KickoffEvent,
        words::{DriveCondition, Status},
    },
};

fn drive_condition(
    m: &mut Match,
    ctx: &mut ResolverContext,
    (condition, note): (DriveCondition, &str),
) -> Flow {
    add_drive_condition(m, condition)?;
    note_both_teams(ctx, note);
    Ok(())
}

fn round_on_us(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let note = "a KO'd player goes to the Reserves on a D6 of 4+ this drive";
    drive_condition(m, ctx, (DriveCondition::RoundOnUs, note))
}

fn loose_dogs(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    drive_condition(
        m,
        ctx,
        (
            DriveCondition::LooseDogs,
            "no team re-rolls on pick-ups or Blocks this drive",
        ),
    )
}

fn sticky_sludge(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let note = "pick-ups are at +1 but a ball carrier cannot Pass this drive";
    drive_condition(m, ctx, (DriveCondition::StickySludge, note))
}

fn rats(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let note = "a player ending an activation by a wall Falls Over on a D6 of 1 this drive";
    drive_condition(m, ctx, (DriveCondition::SwarmOfRats, note))
}

fn falling_roof_tiles(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let zone = random_wide_zone(m, "Falling Roof Tiles")?;
    for player in players_in_wide_zone(m, ctx, zone) {
        let hit = m.player(player)?;
        ctx.grant(hit.team, format!("{} is hit by roof tiles", hit.name()));
        special_armour(m, player, 0)?;
    }
    Ok(())
}

pub static RIOT_BATCH: core::sync::atomic::AtomicUsize = core::sync::atomic::AtomicUsize::new(1);

fn riot_batches(m: &Match, ctx: &ResolverContext, size: usize) -> Vec<Vec<PlayerId>> {
    let everyone = everyone_on_pitch(m, ctx);
    if size >= 14 {
        return Vec::from([everyone]);
    }
    let first = m.player(everyone[0]).map(|p| p.team).ok();
    let (a, b): (Vec<_>, Vec<_>) = everyone
        .into_iter()
        .partition(|&p| m.player(p).map(|q| q.team).ok() == first);
    [a, b]
        .iter()
        .flat_map(|side| side.chunks(size).map(<[PlayerId]>::to_vec))
        .collect()
}

fn gutter_riot(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let size = RIOT_BATCH.load(core::sync::atomic::Ordering::Relaxed);
    for batch in riot_batches(m, ctx, size) {
        let mut hit = Vec::new();
        for player in batch {
            let rioter = m.player(player)?;
            let team = rioter.team;
            let reason = format!("Riot!: D6 for {}, a 6 is Stunned", rioter.name());
            if m.roll_d6(&reason, Some(team))? == 6 {
                hit.push((player, team));
            }
        }
        dice_shown(m);
        for (player, team) in hit {
            place_prone_and_stunned(m, player)?;
            let name = m.player(player)?.name().to_string();
            let told = if size == 1 { "is Placed Prone and Stunned by the riot" } else { "is Stunned" };
            ctx.grant(team, format!("{name} {told}"));
        }
    }
    Ok(())
}

fn rogue_washing_line(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    for team in ctx.sides.both() {
        let Some(player) = random_pitch_player(m, team, "Rogue Washing Line")? else {
            continue;
        };
        let next_turn = get_turn_number(m, team).saturating_add(1);
        if let Some(modifiers) = get_drive_effects(m).modifiers.or_default(player) {
            modifiers.misses_turn = Some(next_turn);
        }
        ctx.grant(
            team,
            format!(
                "{} is tangled in washing and cannot act next turn",
                m.player(player)?.name()
            ),
        );
    }
    Ok(())
}

fn furious_neighbour(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let rule = RollOffRule::lowest("Furious Neighbour", "lower total has a player KO'd")
        .plus(RollOffModifier::DedicatedFans);
    for team in roll_off(m, &rule, ctx.sides)? {
        let Some(player) = random_pitch_player(m, team, "Furious Neighbour")? else {
            continue;
        };
        move_player_to_box(m, player, PlayerDestination::Ko)?;
        ctx.grant(
            team,
            format!(
                "{} is knocked out by a flower pot",
                m.player(player)?.name()
            ),
        );
    }
    Ok(())
}

fn guards_are_coming(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    for team in ctx.sides.both() {
        let Some(player) = random_pitch_player(m, team, "The Guards Are Coming!")? else {
            continue;
        };
        let name = m.player(player)?.name();
        let reason = format!("The Guards Are Coming!: D6 for {name}, 1-2 is arrested");
        let slips = format!("{name} slips away from the Guards");
        let arrested = format!("{name} is arrested for the rest of the game");
        let roll = m.roll_d6(&reason, Some(team))?;
        dice_shown(m);
        if roll > 2 {
            ctx.grant(team, slips);
            continue;
        }
        move_player_to_box(m, player, PlayerDestination::SentOff)?;
        ctx.grant(team, arrested);
    }
    Ok(())
}

fn become_casualty(m: &mut Match, player: PlayerId) -> Flow {
    m.player_mut(player)?.status = Status::Injured;
    m.emit(Event::PlayerCasualtyInflicted(PlayerCasualtyInflicted {
        causer: None,
        victim: player,
        cause: CasualtyCause::Special,
        spp_eligible: false,
    }))?;
    let outcome = CasualtyOutcome::Result(InjuryResult::BadlyHurt);
    let hurt = Casualty {
        player,
        outcome,
        caused_by: None,
        cause: Some(CasualtyCause::Special),
    };
    m.run_to_rest(move |m| casualty(m, hurt))
}

fn tentacled_terror(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let rule = RollOffRule::lowest(
        "Tentacled Terror",
        "lower roll loses a player to the tentacles",
    );
    for team in roll_off(m, &rule, ctx.sides)? {
        if let Some(player) = random_pitch_player(m, team, "Tentacled Terror")? {
            become_casualty(m, player)?;
            ctx.grant(
                team,
                format!("{} is dragged into the sewer", m.player(player)?.name()),
            );
        }
    }
    Ok(())
}

fn sudden_stink(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let everyone = everyone_on_pitch(m, ctx);
    for player in line_of_scrimmage_players(m, &everyone) {
        shove_back(m, ctx, player)?;
    }
    note_both_teams(ctx, "the Lines of Scrimmage reel back from the stink");
    Ok(())
}

fn bats(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let rule = RollOffRule::lowest("Bats!", "lower roll has a player Stunned");
    stun_a_loser(m, ctx, (rule, "bats"))
}

fn fresh_sewage(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    for player in everyone_on_pitch(m, ctx) {
        let near = m.player(player)?;
        if !near
            .at
            .is_some_and(|at| within_two_of_obstacle(&m.format, at))
        {
            continue;
        }
        ctx.grant(
            near.team,
            format!("{} slips in the sewage and is Placed Prone", near.name()),
        );
        place_prone(m, player)?;
    }
    note_both_teams(ctx, "fresh sewage spills from the pits");
    Ok(())
}

fn black_market_dealer(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    grant_potions(m, ctx, Inducement::LesserMagicPotion)
}

pub(crate) static GUTTER_BOWL_RESOLVERS: [(KickoffEvent, Resolver); 14] = [
    (KickoffEvent::FallingRoofTiles, falling_roof_tiles),
    (KickoffEvent::GutterRiot, gutter_riot),
    (KickoffEvent::RogueWashingLine, rogue_washing_line),
    (KickoffEvent::RoundOnUs, round_on_us),
    (KickoffEvent::LooseDogs, loose_dogs),
    (KickoffEvent::BlackMarketDealer, black_market_dealer),
    (KickoffEvent::FuriousNeighbour, furious_neighbour),
    (KickoffEvent::GuardsAreComing, guards_are_coming),
    (KickoffEvent::TentacledTerror, tentacled_terror),
    (KickoffEvent::SuddenStink, sudden_stink),
    (KickoffEvent::Bats, bats),
    (KickoffEvent::StickySludge, sticky_sludge),
    (KickoffEvent::FreshSewage, fresh_sewage),
    (KickoffEvent::SwarmOfRats, rats),
];
