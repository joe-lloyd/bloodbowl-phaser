use crate::{
    board_input::Table,
    camera::CameraController,
    ground::Scenery,
    interaction::Interaction,
    playback::Pace,
    rig::{Art2d, Rig, player},
};
use domain::{
    events::{Event, PlayerPlaced},
    ids::TeamId,
    json::{Json, Record},
    state::words::{Phase, SubPhase},
};

fn board(phase: Phase) -> Table {
    let rig = Rig::new(
        &[(0, (2, 4)), (0, (4, 4)), (0, (6, 4)), (1, (14, 9))],
        Art2d::Whole,
    );
    rig.change(|game| {
        game.active_team = Some(TeamId::FIRST);
        game.turn.team = Some(TeamId::FIRST);
        game.phase = phase;
        game.sub_phase = (phase == Phase::Setup).then_some(SubPhase::SetupKicking);
    });
    let scenery = Scenery::new(&rig.show);
    let camera = CameraController::new(&rig.show, scenery.grounds());
    let interaction = Interaction::new(&rig.show, &rig.pitch, &rig.players);
    rig.show.playback().set_pace(Pace::Skipped);
    let table = Table {
        show: rig.show,
        scenery,
        pitch: rig.pitch,
        players: rig.players,
        camera,
        interaction,
    };
    super::install(&table);
    table.show.step(1.0);
    table
}

fn send(table: &Table, kind: &str, mut fields: Record) {
    fields.insert("kind".into(), Json::Text(kind.into()));
    let data = Json::Record(fields);
    let event = Event::read(("ui:pad", &data), &table.show.live().names())
        .unwrap()
        .unwrap();
    table.show.hear_page(&event);
}

#[test]
fn the_pad_wakes_then_cycles_only_our_players_and_selects_one() {
    let table = board(Phase::Play);
    send(&table, "press", Record::new());
    assert_eq!(table.interaction.selected_player(), None);
    send(
        &table,
        "player",
        Record::from([("by".into(), Json::Whole(1))]),
    );
    send(&table, "press", Record::new());
    assert_eq!(table.interaction.selected_player(), Some(player(2)));
    send(&table, "back", Record::new());
    assert_eq!(table.interaction.selected_player(), None);
}

#[test]
fn sleeping_during_a_setup_move_puts_the_player_back() {
    let table = board(Phase::Setup);
    let sprite = table.players.sprite(player(1)).unwrap();
    let start = sprite.position();
    send(&table, "press", Record::new());
    send(&table, "press", Record::new());
    let direction = Record::from([("x".into(), Json::Whole(1)), ("y".into(), Json::Whole(0))]);
    send(
        &table,
        "step",
        Record::from([("heading".into(), Json::Record(direction))]),
    );
    assert_ne!(sprite.position(), start);
    send(&table, "sleep", Record::new());
    assert_eq!(sprite.position(), start);
}

#[test]
fn a_loaded_formation_takes_the_player_from_the_cursor() {
    let table = board(Phase::Setup);
    let id = player(1);
    let sprite = table.players.sprite(id).unwrap();
    send(&table, "press", Record::new());
    send(&table, "press", Record::new());
    let placed = PlayerPlaced {
        player: id,
        x: 4,
        y: 2,
    };
    table.show.tell(&Event::PlayerPlaced(placed));
    let to = table
        .pitch
        .get_pixel_position(domain::square::Square::of(4, 2));
    sprite.set_position(to);
    send(&table, "sleep", Record::new());
    assert_eq!(sprite.position(), to);
}
