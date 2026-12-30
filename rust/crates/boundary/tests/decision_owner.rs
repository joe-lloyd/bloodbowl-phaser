use std::path::Path;

use boundary::{read_recording, rulebook};
use domain::{
    ids::TeamId,
    restore::restore,
    rules::decision_owner::decision_owner,
    state::questions::{BlockDicePending, ChoiceStage, Pending},
};

#[test]
fn the_attacker_can_reroll_before_the_other_coach_picks_the_die() {
    let file =
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../recordings/beach-bowl-7000.jsonl.gz");
    let recording = read_recording(&file).unwrap();
    let game = restore(&recording.save, rulebook()).unwrap();
    let attacker = game.squad(TeamId::FIRST).next().unwrap().id;
    let defender = game.squad(TeamId::SECOND).next().unwrap().id;
    let block = |stage| {
        Pending::BlockDice(BlockDicePending {
            attacker,
            defender,
            chooser: TeamId::SECOND,
            options: Vec::new(),
            stage,
            team_reroll: Some(true),
            pro: None,
            brawler: None,
            veteran: None,
        })
    };
    let owner = |stage| decision_owner(&game, &block(stage));
    assert_eq!(
        owner(Some(ChoiceStage::AttackerReroll)),
        Some(TeamId::FIRST)
    );
    assert_eq!(owner(Some(ChoiceStage::Pick)), Some(TeamId::SECOND));
    assert_eq!(owner(None), Some(TeamId::SECOND));
}
