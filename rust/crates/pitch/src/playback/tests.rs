use alloc::{
    boxed::Box,
    format,
    rc::Rc,
    string::{String, ToString as _},
    sync::Arc,
    vec,
    vec::Vec,
};
use core::cell::{OnceCell, RefCell};

use domain::{
    events::{
        Announce, AnnouncementKind, DiceInAir, Event, KickoffSequenceCompleted, MatchMoment,
        PresentationAcknowledged, TouchbackAwarded, UiTurnover,
    },
    game::{Library, Match, Rulebook},
    ids::TeamId,
    reel::{Beat, Said, Shot},
    service::CALLS,
    variants::Format,
};

use super::{Audience, Drawing, Pace, Playback, Sprites};
use crate::tasks::Moment;

const TICK: f64 = 100.0;

#[derive(Default)]
struct Diary {
    lines: RefCell<Vec<String>>,
    playback: OnceCell<Playback>,
    turn: RefCell<i32>,
    drawing: RefCell<Option<Moment>>,
}

struct Evening {
    diary: Rc<Diary>,
    playback: Playback,
}

impl Diary {
    fn note(&self, words: &str) {
        let now = self.playback.get().unwrap().clock().now();
        self.lines.borrow_mut().push(format!("{now} {words}"));
    }
}

fn words_of(event: &Event) -> String {
    if let Event::PresentMoment(moment) = event {
        return moment.as_ref().map_or("shows nothing".into(), told);
    }
    event.name().to_string()
}

fn told(moment: &MatchMoment) -> String {
    let kind = &moment.kind;
    let reason = moment.reason.as_ref();
    reason.map_or_else(
        || format!("shows {kind}"),
        |reason| format!("shows {kind}, {reason}"),
    )
}

impl Audience for Diary {
    fn see(&self, game: Rc<Match>) {
        *self.turn.borrow_mut() = game.turn.number;
    }

    fn hear(&self, event: &Event) {
        self.note(&words_of(event));
        self.playback.get().unwrap().hear(event);
    }

    fn rest(&self) {}

    fn drawn(&self) -> Drawing {
        let drawing = self.drawing.borrow().clone();
        Box::pin(async move {
            if let Some(drawing) = drawing {
                drawing.await;
            }
        })
    }
}

fn game(turn: i32) -> Match {
    let rulebook = Rulebook {
        calls: &CALLS,
        library: Arc::new(Library::default()),
    };
    let mut game = Match::blank(rulebook, Format::of(None, None), (vec![], vec![]));
    game.turn.number = turn;
    game
}

fn shot(said: Said) -> Shot<Match> {
    Shot {
        said,
        game: Rc::new(game(1)),
    }
}

fn beat(beat: Beat) -> Shot<Match> {
    shot(Said::Beat(beat))
}

fn event(event: Event) -> Shot<Match> {
    shot(Said::Event(event))
}

fn mark() -> Shot<Match> {
    event(Event::RefreshBoard)
}

fn announce(kind: AnnouncementKind) -> Event {
    Event::Announce(Announce {
        kind,
        headline: "Headline".into(),
        subtitle: None,
    })
}

fn dice(thrown: i32, landed_through: i32) -> Event {
    Event::DiceInAir(DiceInAir {
        count: thrown - landed_through,
        thrown,
        landed_through,
    })
}

fn turnover() -> Event {
    Event::UiTurnover(UiTurnover {
        team: TeamId::FIRST,
        reason: "Failed Dodge".into(),
        player_name: Some("Grim".into()),
    })
}

fn acknowledged(id: &str) -> Event {
    Event::PresentationAcknowledged(PresentationAcknowledged { id: id.into() })
}

impl Evening {
    fn new() -> Self {
        let diary = Rc::new(Diary::default());
        let audience: Rc<dyn Audience> = Rc::<Diary>::clone(&diary);
        let playback = Playback::new(Rc::downgrade(&audience));
        assert!(diary.playback.set(playback.clone()).is_ok());
        playback.start();
        Self { diary, playback }
    }

    fn play(shots: Vec<Shot<Match>>) -> Self {
        let evening = Self::new();
        evening.add(shots);
        evening
    }

    fn add(&self, shots: Vec<Shot<Match>>) {
        self.playback.append(shots, Rc::new(game(2)));
    }

    fn hear(&self, event: &Event) {
        self.diary.hear(event);
    }

    fn pass(&self, ms: f64) {
        let end = self.playback.clock().now() + ms;
        while self.playback.clock().now() < end {
            self.playback.step(TICK);
        }
    }

    fn told(&self) -> Vec<String> {
        self.diary.lines.take()
    }
}

#[test]
fn an_event_waits_for_the_beat_before_it() {
    let evening = Evening::play(vec![
        event(Event::KickoffStarted),
        beat(Beat::Wait(300)),
        mark(),
    ]);
    evening.pass(500.0);
    assert_eq!(evening.told(), ["0 kickoffStarted", "300 refreshBoard"]);
}

#[test]
fn the_shown_match_follows_the_events_and_ends_on_the_live_one() {
    let evening = Evening::play(vec![event(Event::KickoffStarted), beat(Beat::Wait(200))]);
    assert_eq!(*evening.diary.turn.borrow(), 1);
    assert!(!evening.playback.is_caught_up());
    evening.pass(200.0);
    assert_eq!(*evening.diary.turn.borrow(), 2);
    assert!(evening.playback.is_caught_up());
}

#[test]
fn a_command_given_during_a_beat_is_shown_after_it() {
    let evening = Evening::play(vec![beat(Beat::Wait(200)), mark()]);
    evening.pass(100.0);
    evening.add(vec![event(Event::KickoffStarted)]);
    evening.pass(300.0);
    assert_eq!(evening.told(), ["200 refreshBoard", "200 kickoffStarted"]);
}

#[test]
fn moments_are_shown_one_after_another_and_awaited() {
    let evening = Evening::play(vec![
        event(announce(AnnouncementKind::Casualty)),
        event(announce(AnnouncementKind::Touchdown)),
        beat(Beat::Moments),
        mark(),
    ]);
    evening.pass(6000.0);
    assert_eq!(
        evening.told(),
        [
            "0 ui:announce",
            "0 shows casualty",
            "0 ui:announce",
            "2300 shows nothing",
            "2300 shows touchdown",
            "5400 shows nothing",
            "5400 refreshBoard",
        ]
    );
}

#[test]
fn a_turnover_is_told_once_the_dice_have_landed() {
    let evening = Evening::new();
    evening.hear(&dice(1, 0));
    evening.add(vec![event(turnover())]);
    evening.pass(400.0);
    evening.hear(&dice(1, 1));
    evening.pass(2000.0);
    assert_eq!(
        evening.told(),
        [
            "0 ui:diceInAir",
            "0 ui:turnover",
            "400 ui:diceInAir",
            "700 shows turnover, Grim: Failed Dodge",
            "2200 shows nothing",
        ]
    );
}

#[test]
fn the_first_turn_after_a_kick_off_waits_for_a_quiet_half_second() {
    let evening = Evening::play(vec![
        event(Event::KickoffSequenceCompleted(KickoffSequenceCompleted {
            is_touchback: false,
        })),
        event(announce(AnnouncementKind::TurnStarted)),
        event(announce(AnnouncementKind::TurnStarted)),
    ]);
    evening.pass(3000.0);
    assert_eq!(
        evening.told(),
        [
            "0 kickoffSequenceCompleted",
            "0 ui:announce",
            "0 ui:announce",
            "500 shows turn-started",
            "2800 shows nothing",
            "2800 shows turn-started",
        ]
    );
}

#[test]
fn an_open_touchback_holds_the_first_turn_back() {
    let evening = Evening::play(vec![
        event(Event::KickoffSequenceCompleted(KickoffSequenceCompleted {
            is_touchback: true,
        })),
        event(Event::TouchbackAwarded(TouchbackAwarded {
            team: TeamId::FIRST,
        })),
        event(announce(AnnouncementKind::TurnStarted)),
    ]);
    evening.pass(1000.0);
    let settled = evening.playback.settled(Sprites::Moving);
    let task = evening.playback.spawn(settled);
    assert!(task.has_ended());
    evening.told();
    evening.hear(&Event::BallPlaced(domain::events::BallPlaced {
        x: 1,
        y: 2,
        awaits_follow_up: None,
    }));
    evening.pass(700.0);
    assert_eq!(
        evening.told(),
        ["1000 ballPlaced", "1500 shows turn-started"]
    );
}

#[test]
fn the_page_skips_a_skippable_beat() {
    let evening = Evening::play(vec![beat(Beat::Skippable(2000)), mark()]);
    evening.pass(300.0);
    evening.hear(&Event::SkipDriveSequence);
    assert_eq!(
        evening.told(),
        ["300 ui:skipDriveSequence", "300 refreshBoard"]
    );
}

#[test]
fn a_plain_beat_cannot_be_skipped() {
    let evening = Evening::play(vec![beat(Beat::Wait(400)), mark()]);
    evening.hear(&Event::SkipDriveSequence);
    evening.pass(400.0);
    assert_eq!(
        evening.told(),
        ["0 ui:skipDriveSequence", "400 refreshBoard"]
    );
}

#[test]
fn a_celebration_waits_for_its_moment_or_for_two_seconds() {
    let with_moment = Evening::play(vec![
        event(announce(AnnouncementKind::Touchdown)),
        beat(Beat::MomentsOr(2000)),
        mark(),
    ]);
    with_moment.pass(4000.0);
    assert_eq!(
        with_moment.told(),
        [
            "0 ui:announce",
            "0 shows touchdown",
            "3100 shows nothing",
            "3100 refreshBoard"
        ]
    );
    let without = Evening::play(vec![beat(Beat::MomentsOr(2000)), mark()]);
    without.pass(4000.0);
    assert_eq!(without.told(), ["2000 refreshBoard"]);
}

fn presentation(id: &str) -> Shot<Match> {
    beat(Beat::Shown {
        id: id.into(),
        at_most: 600,
    })
}

#[test]
fn a_presentation_ends_when_the_board_says_so() {
    let evening = Evening::play(vec![presentation("bounce-1"), mark()]);
    evening.pass(200.0);
    evening.hear(&acknowledged("bounce-2"));
    evening.pass(100.0);
    evening.hear(&acknowledged("bounce-1"));
    assert_eq!(
        evening.told(),
        [
            "200 ui:presentationAcknowledged",
            "300 ui:presentationAcknowledged",
            "300 refreshBoard"
        ]
    );
}

#[test]
fn a_presentation_that_ended_early_is_not_awaited() {
    let evening = Evening::new();
    evening.hear(&acknowledged("bounce-1"));
    evening.add(vec![presentation("bounce-1"), mark()]);
    assert_eq!(
        evening.told(),
        ["0 ui:presentationAcknowledged", "0 refreshBoard"]
    );
}

#[test]
fn a_presentation_nobody_ends_stops_at_its_limit() {
    let evening = Evening::play(vec![presentation("bounce-1"), mark()]);
    evening.pass(1000.0);
    assert_eq!(evening.told(), ["600 refreshBoard"]);
}

#[test]
fn a_coach_may_think_as_long_as_it_takes() {
    let evening = Evening::play(vec![beat(Beat::Coach { id: "roll".into() }), mark()]);
    evening.pass(60_000.0);
    assert_eq!(evening.told(), Vec::<String>::new());
    evening.hear(&acknowledged("roll"));
    assert_eq!(
        evening.told(),
        ["60000 ui:presentationAcknowledged", "60000 refreshBoard"]
    );
}

#[test]
fn dice_that_never_land_are_given_up_after_eight_seconds() {
    let evening = Evening::new();
    evening.hear(&dice(2, 1));
    evening.add(vec![beat(Beat::Dice { at_most: None }), mark()]);
    evening.pass(9000.0);
    assert_eq!(evening.told(), ["0 ui:diceInAir", "8000 refreshBoard"]);
}

#[test]
fn the_board_is_awaited_until_it_stands_still() {
    let evening = Evening::new();
    let drawing = Moment::new();
    evening.diary.drawing.replace(Some(drawing.clone()));
    evening.add(vec![beat(Beat::Board), mark()]);
    evening.pass(700.0);
    drawing.fire();
    evening.pass(100.0);
    assert_eq!(evening.told(), ["800 refreshBoard"]);
}

fn leaves(evening: &Evening, name: &'static str) {
    let diary = Rc::clone(&evening.diary);
    evening
        .playback
        .depart_pitch(move |delay| diary.note(&format!("{name} leaves after {delay}")));
}

#[test]
fn players_leave_the_pitch_one_after_another_when_the_crash_is_over() {
    let evening = Evening::play(vec![
        beat(Beat::HoldExits),
        beat(Beat::Wait(300)),
        beat(Beat::ReleaseExits),
        mark(),
    ]);
    leaves(&evening, "goblin");
    leaves(&evening, "troll");
    leaves(&evening, "orc");
    evening.pass(300.0);
    leaves(&evening, "elf");
    assert_eq!(
        evening.told(),
        [
            "300 goblin leaves after 0",
            "300 troll leaves after 180",
            "300 orc leaves after 360",
            "300 refreshBoard",
            "300 elf leaves after 0"
        ]
    );
}

#[test]
fn without_pacing_everything_is_told_at_once_and_no_moment_is_shown() {
    let evening = Evening::new();
    evening.playback.set_pace(Pace::Skipped);
    evening.add(vec![
        event(announce(AnnouncementKind::Touchdown)),
        beat(Beat::Moments),
        beat(Beat::Wait(5000)),
        beat(Beat::Coach { id: "roll".into() }),
        mark(),
    ]);
    assert_eq!(evening.told(), ["0 ui:announce", "0 refreshBoard"]);
    assert!(evening.playback.is_caught_up());
}

#[test]
fn a_running_beat_ends_when_pacing_is_switched_off() {
    let evening = Evening::play(vec![
        beat(Beat::Wait(5000)),
        mark(),
        beat(Beat::Wait(5000)),
        mark(),
    ]);
    evening.pass(100.0);
    evening.playback.set_pace(Pace::Skipped);
    assert_eq!(evening.told(), ["100 refreshBoard", "100 refreshBoard"]);
}

#[test]
fn the_screen_has_settled_after_the_log_the_moments_the_dice_and_the_sprites() {
    let evening = Evening::play(vec![
        event(announce(AnnouncementKind::Casualty)),
        beat(Beat::Wait(200)),
    ]);
    let drawing = Moment::new();
    evening.diary.drawing.replace(Some(drawing.clone()));
    let task = evening
        .playback
        .spawn(evening.playback.settled(Sprites::Moving));
    evening.pass(2400.0);
    evening.hear(&dice(1, 0));
    assert!(!task.has_ended());
    evening.pass(200.0);
    evening.hear(&dice(1, 1));
    assert!(!task.has_ended());
    drawing.fire();
    evening.pass(100.0);
    assert!(task.has_ended());
}

#[test]
fn a_playback_with_nothing_to_wait_for_rests() {
    let evening = Evening::play(vec![presentation("bounce-1"), mark()]);
    assert!(!evening.playback.is_resting());
    evening.hear(&acknowledged("bounce-1"));
    assert!(evening.playback.is_resting());
}
