use std::path::Path;

use boundary::{read_recording, rulebook};
use domain::{
    game::Match,
    ids::{PlayerId, TeamId},
    inducements::{potion_hooks::act_first_blocks, variant_state::add_potion_effect},
    managers::turn_manager::start_turn,
    restore::restore,
    service::opening::open,
    square::Square,
    state::{
        inducements::PotionEffect,
        words::{Phase, Status},
    },
    validators::activation_validator::can_activate,
};

const TEAM: TeamId = TeamId::FIRST;

fn board(statuses: [Status; 3]) -> Result<(Match, [PlayerId; 3]), String> {
    let path =
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../recordings/street-bowl-7000.jsonl.gz");
    let mut game = restore(&read_recording(&path)?.save, rulebook())?;
    let squad: Vec<PlayerId> = game.squad(TEAM).map(|player| player.id).collect();
    let chosen = *squad
        .first_chunk::<3>()
        .ok_or("a team of fewer than three")?;
    for (row, (id, status)) in (1..).zip(chosen.into_iter().zip(statuses)) {
        let player = game
            .players
            .iter_mut()
            .find(|player| player.id == id)
            .ok_or("no such player")?;
        player.at = Some(Square::new(8, row));
        player.status = status;
    }
    Ok((game, chosen))
}

fn can_act(game: &Match, players: [PlayerId; 3]) -> [bool; 3] {
    players.map(|id| {
        game.find(id).is_some_and(|player| {
            can_activate(player, &game.turn) && !act_first_blocks(game, player)
        })
    })
}

#[test]
fn a_stunned_player_turns_over_as_the_turn_starts_and_has_acted() {
    let (mut game, players) = board([Status::Stunned, Status::Prone, Status::Active]).unwrap();
    start_turn(&mut game, TEAM).unwrap();
    let [stunned, ..] = players;
    assert_eq!(game.find(stunned).unwrap().status, Status::Prone);
    assert_eq!(game.turn.activated, [stunned]);
    assert_eq!(can_act(&game, players), [false, true, true]);
}

#[test]
fn a_tincture_drinker_still_acts_first_beside_a_stunned_team_mate() {
    let (mut game, players) = board([Status::Stunned, Status::Active, Status::Active]).unwrap();
    let [_, drinker, _] = players;
    add_potion_effect(&mut game, drinker, PotionEffect::ActFirst).unwrap();
    start_turn(&mut game, TEAM).unwrap();
    assert_eq!(can_act(&game, players), [false, true, false]);
}

#[test]
fn a_stunned_tincture_drinker_does_not_hold_up_the_team() {
    let (mut game, players) = board([Status::Stunned, Status::Active, Status::Active]).unwrap();
    let [drinker, ..] = players;
    add_potion_effect(&mut game, drinker, PotionEffect::ActFirst).unwrap();
    start_turn(&mut game, TEAM).unwrap();
    assert_eq!(can_act(&game, players), [false, true, true]);
}

#[test]
fn a_match_saved_before_the_change_turns_its_stunned_players_over() {
    let (mut game, players) = board([Status::Stunned, Status::Stunned, Status::Active]).unwrap();
    let [stunned, bitten, _] = players;
    game.phase = Phase::Play;
    game.turn.team = Some(TEAM);
    game.turn.activated = Vec::new();
    game.turns.stunned_at_start = Some(Vec::from([stunned]));
    open(&mut game).unwrap();
    assert_eq!(game.find(stunned).unwrap().status, Status::Prone);
    assert_eq!(game.find(bitten).unwrap().status, Status::Stunned);
    assert_eq!(game.turn.activated, [stunned]);
}
