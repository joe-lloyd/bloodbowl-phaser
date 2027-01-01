use alloc::{
    format,
    string::{String, ToString},
    vec::Vec,
};

use crate::{
    events::Event,
    game::{Flow, Match},
    ids::{PlayerId, TeamId},
    kickoff::{
        beach_bowl_resolvers::BEACH_BOWL_RESOLVERS,
        drive_effects::get_drive_effects,
        gutter_bowl_resolvers::GUTTER_BOWL_RESOLVERS,
        kickoff_dice::{
            LoggedEffect, Resolver, ResolverContext, RollOffModifier, RollOffRule, dice_shown,
            grant_drive_reroll, note_both_teams, note_turn_markers, random_pitch_players,
            reroll_for_only_winner, roll_off, stun_a_loser, tell_drive_effect,
        },
        street_bowl_resolvers::STREET_BOWL_RESOLVERS,
    },
    managers::{
        turn_manager::{get_turn_number, move_turn_markers},
        weather_manager::roll_weather,
    },
    rules::weather::normal_weather,
    state::{
        kick::KickoffEvent,
        turn::{DriveModifiers, OwedAssist},
        words::{Status, Weather},
    },
    variants::TableId,
};

const LATE_TURN: i32 = 5;

const fn weather_scatter_squares(table: TableId) -> i32 {
    match table {
        TableId::Sevens | TableId::StreetBowl | TableId::GutterStreet => 3,
        TableId::BeachBowl => 1,
        TableId::GutterSewer => 0,
    }
}

fn get_the_ref(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    for team in ctx.sides.both() {
        m.bribes.get_or_insert_default().add(team, 1);
        ctx.grant(team, "gains a Bribe (lost at full time)");
        let detail = "one Bribe, usable until the end of the match";
        tell_drive_effect(
            m,
            LoggedEffect {
                team,
                effect: "bribe",
                detail,
            },
        )?;
    }
    Ok(())
}

fn time_out(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let delta = if get_turn_number(m, ctx.sides.kicking) >= LATE_TURN {
        -1
    } else {
        1
    };
    move_turn_markers(m, delta)?;
    note_turn_markers(ctx, delta);
    Ok(())
}

fn owe_assist(m: &mut Match, ctx: &mut ResolverContext, team: TeamId) -> Flow {
    let turn = get_turn_number(m, team).saturating_add(1);
    get_drive_effects(m)
        .owed_assists
        .set(team, OwedAssist { turn, used: false });
    ctx.grant(
        team,
        "owes an extra Offensive Assist to the first Block of its next turn",
    );
    let detail = "+1 Offensive Assist on the first Block of your next turn";
    tell_drive_effect(
        m,
        LoggedEffect {
            team,
            effect: "offensive-assist",
            detail,
        },
    )
}

fn cheering_fans(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    if m.format.kickoff_table() != TableId::Sevens {
        return fan_factor_reroll(m, ctx, "Cheering Fans");
    }
    let rule = RollOffRule::highest("Cheering Fans", "higher total gets an extra assist")
        .plus(RollOffModifier::Cheerleaders);
    for team in roll_off(m, &rule, ctx.sides)? {
        owe_assist(m, ctx, team)?;
    }
    Ok(())
}

fn fan_factor_reroll(m: &mut Match, ctx: &mut ResolverContext, label: &'static str) -> Flow {
    let rule = RollOffRule::highest(label, "higher total gets a free re-roll")
        .plus(RollOffModifier::DedicatedFans);
    reroll_for_only_winner(m, ctx, &rule)
}

fn brilliant_coaching(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let table = m.format.kickoff_table();
    if table == TableId::StreetBowl {
        return fan_factor_reroll(m, ctx, "Brilliant Coaching");
    }
    let rule = RollOffRule::highest("Brilliant Coaching", "higher total gets a free re-roll")
        .plus(RollOffModifier::AssistantCoaches);
    if table == TableId::BeachBowl {
        return reroll_for_only_winner(m, ctx, &rule);
    }
    for team in roll_off(m, &rule, ctx.sides)? {
        grant_drive_reroll(m, ctx, team)?;
    }
    Ok(())
}

fn weather_note(weather: Weather, squares: i32) -> String {
    let start = String::from("weather becomes ");
    if squares == 0 {
        return start + weather.word();
    }
    let name = if weather == Weather::Nice {
        "Perfect Conditions"
    } else {
        weather.word()
    };
    start + name + " — the kick Scatters (" + &squares.to_string() + ") in the air"
}

fn changing_weather(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let weather = roll_weather(m)?;
    dice_shown(m);
    let is_normal = weather == normal_weather(&m.format);
    let squares = if is_normal {
        weather_scatter_squares(m.format.kickoff_table())
    } else {
        0
    };
    note_both_teams(ctx, &weather_note(weather, squares));
    if squares > 0
        && let Some(kick) = &mut m.kick
    {
        kick.scatter = squares;
    }
    Ok(())
}

fn send_to_reserves(m: &mut Match, player: PlayerId) -> Flow {
    let sick = m.player_mut(player)?;
    sick.at = None;
    sick.status = Status::Reserve;
    m.emit(Event::PlayerRemoved(player))
}

#[derive(Clone, Copy)]
struct Eaten {
    player: PlayerId,
    roll: i32,
}

fn eat_snack(m: &mut Match, ctx: &mut ResolverContext, eaten: Eaten) -> Flow {
    let Eaten { player, roll } = eaten;
    let team = m.player(player)?.team;
    let name = String::from(m.player(player)?.name());
    let detail = if roll == 1 {
        get_drive_effects(m).modifiers.set(
            player,
            DriveModifiers {
                confined: Some(true),
                ..DriveModifiers::default()
            },
        );
        send_to_reserves(m, player)?;
        ctx.grant(
            team,
            format!("{name} is confined to the Reserves for the drive"),
        );
        format!("{name} is confined to Reserves for the drive")
    } else {
        let sick = DriveModifiers {
            ma: Some(-1),
            av: Some(-1),
            ..DriveModifiers::default()
        };
        get_drive_effects(m).modifiers.set(player, sick);
        ctx.grant(
            team,
            format!("{name} suffers -1 MA and -1 AV for the drive"),
        );
        format!("{name} has -1 MA and -1 AV for the drive")
    };
    m.emit_status(player)?;
    tell_drive_effect(
        m,
        LoggedEffect {
            team,
            effect: "dodgy-snack",
            detail: &detail,
        },
    )
}

fn dodgy_snack(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let rule = RollOffRule::lowest("Dodgy Snack", "lower roll eats the snack");
    let losers = roll_off(m, &rule, ctx.sides)?;
    let mut eaten = Vec::new();
    for (team, player) in random_pitch_players(m, &losers, "Dodgy Snack")? {
        let name = m.player(player)?.name();
        let reason = format!("Dodgy Snack: D6 for {name}, a 1 sends them to the Reserves");
        let roll = m.roll_d6(&reason, Some(team))?;
        eaten.push(Eaten { player, roll });
    }
    dice_shown(m);
    for snack in eaten {
        eat_snack(m, ctx, snack)?;
    }
    Ok(())
}

fn pitch_invasion(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let rule = RollOffRule::lowest("Pitch Invasion", "lower total has a player Stunned")
        .plus(RollOffModifier::DedicatedFans);
    stun_a_loser(m, ctx, &rule)
}

static SEVENS_RESOLVERS: [(KickoffEvent, Resolver); 7] = [
    (KickoffEvent::GetTheRef, get_the_ref),
    (KickoffEvent::TimeOut, time_out),
    (KickoffEvent::CheeringFans, cheering_fans),
    (KickoffEvent::BrilliantCoaching, brilliant_coaching),
    (KickoffEvent::ChangingWeather, changing_weather),
    (KickoffEvent::DodgySnack, dodgy_snack),
    (KickoffEvent::PitchInvasion, pitch_invasion),
];

pub(crate) fn resolve_kickoff_event(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let event = ctx.outcome.event;
    let resolvers = SEVENS_RESOLVERS
        .iter()
        .chain(&STREET_BOWL_RESOLVERS)
        .chain(&BEACH_BOWL_RESOLVERS)
        .chain(&GUTTER_BOWL_RESOLVERS);
    let resolver = resolvers.copied().find(|(known, _)| *known == event);
    resolver.map_or(Ok(()), |(_, resolve)| resolve(m, ctx))
}
