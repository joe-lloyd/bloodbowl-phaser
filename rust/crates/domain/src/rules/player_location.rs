use crate::{
    events::{Event, PlayerFellIntoPit},
    game::{Flow, Match},
    ids::PlayerId,
    square::Square,
    state::{player::Player, words::Status},
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PlayerBox {
    Pitch,
    Reserves,
    Ko,
    Casualty,
    SentOff,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PlayerDestination {
    Pitch { position: Square, status: Status },
    Reserves,
    Ko,
    Casualty,
    Dead,
    SentOff,
}

#[must_use]
pub const fn player_box_of(player: &Player) -> PlayerBox {
    match player.now.status {
        Status::Ko => PlayerBox::Ko,
        Status::Injured | Status::Dead => PlayerBox::Casualty,
        Status::Removed => PlayerBox::SentOff,
        Status::Reserve => PlayerBox::Reserves,
        Status::Active | Status::Prone | Status::Stunned => {
            if player.now.at.is_some() {
                PlayerBox::Pitch
            } else {
                PlayerBox::Reserves
            }
        }
    }
}

const fn place_in(destination: PlayerDestination) -> (Option<Square>, Status) {
    match destination {
        PlayerDestination::Pitch { position, status } => (Some(position), status),
        PlayerDestination::Reserves => (None, Status::Reserve),
        PlayerDestination::Ko => (None, Status::Ko),
        PlayerDestination::Casualty => (None, Status::Injured),
        PlayerDestination::Dead => (None, Status::Dead),
        PlayerDestination::SentOff => (None, Status::Removed),
    }
}

pub fn move_player_to_box_quietly(
    m: &mut Match,
    player: PlayerId,
    destination: PlayerDestination,
) -> Flow {
    let (at, status) = place_in(destination);
    let moved = m.player_mut(player)?;
    moved.at = at;
    moved.pit = None;
    moved.status = status;
    Ok(())
}

pub fn move_player_to_box(m: &mut Match, player: PlayerId, destination: PlayerDestination) -> Flow {
    move_player_to_box_quietly(m, player, destination)?;
    m.emit_status(player)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SewerFall {
    pub from: Square,
    pub pit: Square,
}

pub fn drop_into_sewer_pit(m: &mut Match, player: PlayerId, fall: SewerFall) -> Flow {
    let fallen = m.player_mut(player)?;
    fallen.at = None;
    fallen.pit = Some(fall.pit);
    fallen.status = Status::Active;
    m.emit(Event::PlayerFellIntoPit(PlayerFellIntoPit {
        player,
        from: fall.from,
        pit: fall.pit,
    }))?;
    m.emit_status(player)
}
