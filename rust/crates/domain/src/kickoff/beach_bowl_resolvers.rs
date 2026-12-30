use alloc::{format, vec::Vec};
use core::cmp::Reverse;

use crate::{
    events::CasualtyCause,
    game::{Flow, Match},
    ids::PlayerId,
    kickoff::{
        drive_effects::{add_drive_condition, get_drive_effects},
        kickoff_dice::{
            Resolver, ResolverContext, RollOffModifier, RollOffRule, dice_shown, everyone_on_pitch,
            move_players, note_both_teams, note_turn_markers, players_in_wide_zone,
            random_pitch_player, random_wide_zone, reroll_for_only_winner, roll_off,
        },
        kickoff_shoves::PitchMove,
    },
    managers::turn_manager::{get_turn_number, move_turn_markers},
    operations::{
        injury_operation::{Injury, injury},
        knock_down::knock_down_player,
    },
    rules::{
        player_location::{PlayerDestination, move_player_to_box},
        scatter::{d8_step, stepped},
    },
    square::Square,
    state::{
        kick::KickoffEvent,
        words::{DriveCondition, LostBall, WideZone},
    },
};

const LATE_TURN: i32 = 5;

fn wade_target(m: &Match, square: Square, zone: WideZone) -> Option<Square> {
    let centre = m.format.layout.frames.first()?.arm.centre;
    let mut rows: Vec<i8> = (centre.min..=centre.max).collect();
    if zone == WideZone::Bottom {
        rows.reverse();
    }
    let is_taken = |square| m.everyone().any(|player| player.at == Some(square));
    rows.into_iter()
        .map(|y| Square::new(square.x, y))
        .find(|&square| !is_taken(square))
}

fn waders(m: &Match, ctx: &ResolverContext, zone: WideZone) -> Vec<(PlayerId, Square)> {
    let in_zone = players_in_wide_zone(m, ctx, zone);
    let mut waders: Vec<(PlayerId, Square)> = in_zone
        .into_iter()
        .filter_map(|player| Some((player, m.find(player)?.at?)))
        .collect();
    match zone {
        WideZone::Top => waders.sort_by_key(|(_, at)| Reverse(at.y)),
        WideZone::Bottom => waders.sort_by_key(|(_, at)| at.y),
    }
    waders
}

fn high_tide(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let zone = random_wide_zone(m, "High Tide")?;
    get_drive_effects(m).flooded = Some(zone);
    note_both_teams(ctx, &format!("the {zone} Wide Zone floods for this drive"));
    for (player, from) in waders(m, ctx, zone) {
        match wade_target(m, from, zone) {
            Some(to) => move_players(m, &[PitchMove { player, to }])?,
            None => move_player_to_box(m, player, PlayerDestination::Reserves)?,
        }
    }
    Ok(())
}

fn rousted(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let delta = match get_turn_number(m, ctx.sides.receiving) {
        LATE_TURN.. => -1,
        0 => 1,
        _ => {
            let roll = m.roll_d6("Rousted: D6, 1-3 forward, 4-6 back", None)?;
            dice_shown(m);
            if roll <= 3 { 1 } else { -1 }
        }
    };
    move_turn_markers(m, delta)?;
    note_turn_markers(ctx, delta);
    Ok(())
}

fn lost_ball(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let roll = m.roll_d6("Lost Ball: D6, 1-3 a conch shell, 4-6 a beach ball", None)?;
    dice_shown(m);
    let (ball, note) = if roll <= 3 {
        (
            LostBall::Conch,
            "the game goes on with a conch shell: -1 pick-up, catch and intercept",
        )
    } else {
        (
            LostBall::BeachBall,
            "the game goes on with a beach ball: -1 pass, +1 pick-up, catch and intercept",
        )
    };
    m.lost_ball = Some(ball);
    note_both_teams(ctx, note);
    Ok(())
}

fn samba(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let rule = RollOffRule::highest("Samba!", "higher total gets a free re-roll")
        .plus(RollOffModifier::Cheerleaders);
    reroll_for_only_winner(m, ctx, &rule)
}

fn jellyfish(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let rule = RollOffRule::lowest("Jellyfish!?", "lower roll is stung");
    for team in roll_off(m, &rule, ctx.sides)? {
        let Some(player) = random_pitch_player(m, team, "Jellyfish!?")? else {
            continue;
        };
        ctx.grant(
            team,
            format!(
                "{} is stung and makes an Injury roll",
                m.player(player)?.name()
            ),
        );
        knock_down_player(m, player)?;
        let sting = Injury {
            cause: Some(CasualtyCause::Special),
            ..Injury::of(player)
        };
        m.run_to_rest(move |m| injury(m, sting))?;
    }
    Ok(())
}

fn seagull_attack(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    add_drive_condition(m, DriveCondition::Seagulls)?;
    note_both_teams(
        ctx,
        "passes suffer -1 (Quick, Short) or -2 (Long, Bomb) this drive",
    );
    Ok(())
}

fn wash_off(m: &mut Match, ctx: &mut ResolverContext, player: PlayerId) -> Flow {
    move_player_to_box(m, player, PlayerDestination::Reserves)?;
    let washed = m.player(player)?;
    ctx.grant(
        washed.team,
        format!("{} is washed off the pitch", washed.name()),
    );
    Ok(())
}

fn monster_wave(m: &mut Match, ctx: &mut ResolverContext) -> Flow {
    let direction = m.roll_d8("Monster Wave: direction", None)?;
    let distance = m.roll_d3("Monster Wave: squares", None)?;
    dice_shown(m);
    let step = d8_step(direction)?;
    let mut moves = Vec::new();
    for player in everyone_on_pitch(m, ctx) {
        let to = m
            .player(player)?
            .at
            .map(|from| stepped(from, step, distance));
        match to.filter(|&to| m.format.layout.is_inside(to)) {
            Some(to) => moves.push(PitchMove { player, to }),
            None => wash_off(m, ctx, player)?,
        }
    }
    move_players(m, &moves)?;
    note_both_teams(ctx, &format!("every player is washed {distance} squares"));
    Ok(())
}

pub(crate) static BEACH_BOWL_RESOLVERS: [(KickoffEvent, Resolver); 7] = [
    (KickoffEvent::HighTide, high_tide),
    (KickoffEvent::Rousted, rousted),
    (KickoffEvent::LostBall, lost_ball),
    (KickoffEvent::Samba, samba),
    (KickoffEvent::Jellyfish, jellyfish),
    (KickoffEvent::SeagullAttack, seagull_attack),
    (KickoffEvent::MonsterWave, monster_wave),
];
