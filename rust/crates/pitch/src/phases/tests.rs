use domain::{
    commands::{ChooseInducement, Command, ReadyWeather},
    events::Event,
    game::Voice,
    ids::TeamId,
    state::{
        inducements::Pregame,
        words::{MatchType, Phase, Status, SubPhase},
    },
    table::Table,
    variants::Format,
};

use super::Phases;
use crate::{
    playback::Pace,
    rig::{Art2d, Rig, player},
    show::Outcome,
};

fn before_weather() -> Rig {
    let rig = Rig::new(&[(0, (1, 1)), (1, (15, 2))], Art2d::Whole);
    rig.change(|game| {
        game.voice = Voice::Showing;
        game.format = Format::of(Some(MatchType::StreetBowl), None);
        game.phase = Phase::Setup;
        game.sub_phase = Some(SubPhase::Intro);
        game.pregame = Some(Pregame {
            ready: Table::default(),
            offer: None,
            buy_order: None,
            complete: None,
            resolving: None,
        });
        for player in &mut game.players {
            player.at = None;
            player.status = Status::Reserve;
        }
    });
    rig.show.playback().set_pace(Pace::Skipped);
    Phases::install(&rig.show);
    for _ in 0..5 {
        rig.show.step(2500.0);
    }
    assert!(rig.told().iter().any(|name| name == "ui:startWeather"));
    rig
}

#[test]
fn the_toss_waits_for_both_potion_answers_after_weather() {
    let rig = before_weather();
    let show = &rig.show;
    for team in [TeamId::FIRST, TeamId::SECOND] {
        let ready = Command::ReadyWeather(ReadyWeather { team });
        assert_eq!(show.execute(&ready), Outcome::Done);
    }
    show.tell(&Event::WeatherComplete);
    show.step(100.0);
    for drinker in [Some(player(0)), None] {
        assert!(!rig.told().iter().any(|name| name == "ui:startCoinFlip"));
        let answer = Command::ChooseInducement(ChooseInducement {
            player: drinker,
            skill: None,
            stat: None,
            spell: None,
            x: None,
            y: None,
        });
        assert_eq!(show.execute(&answer), Outcome::Done);
        show.step(100.0);
    }
    assert!(show.live().pending.is_none());
    assert_eq!(show.live().sub_phase, Some(SubPhase::CoinFlip));
    assert!(rig.told().iter().any(|name| name == "ui:startCoinFlip"));
}
