use crate::{
    events::{CasualtyCause, Event, PlayerKnockedDown},
    game::{Flow, Match},
    ids::PlayerId,
    operations::{
        bounce_operation::{Bounce, bounce},
        injury_operation::{Injury, injury},
    },
    rules::balls::ball_on_square,
    state::words::Status,
};

pub(crate) fn fall(m: &mut Match, player: PlayerId, status: Status) -> Flow {
    m.player_mut(player)?.status = status;
    m.emit(Event::PlayerKnockedDown(PlayerKnockedDown {
        player,
        spill: None,
    }))
}

pub(crate) fn fall_prone(m: &mut Match, player: PlayerId) -> Flow {
    fall(m, player, Status::Prone)
}

pub fn knock_down_player(m: &mut Match, player: PlayerId) -> Flow {
    fall_prone(m, player)?;
    m.emit_status(player)
}

pub fn bounce_if_ball_under(m: &mut Match, player: PlayerId) -> Flow<bool> {
    let Some(square) = m.player(player)?.at.filter(|&at| ball_on_square(m, at)) else {
        return Ok(false);
    };
    m.add_next(move |m| bounce(m, Bounce::at(square)))?;
    Ok(true)
}

#[derive(Clone, Copy, Debug)]
pub struct SpecialArmourHit {
    pub victim: PlayerId,
    pub caused_by: Option<PlayerId>,
    pub broken: bool,
    pub injury_modifier: i32,
    pub announce_break: bool,
}

pub fn settle_special_armour(m: &mut Match, hit: SpecialArmourHit) -> Flow<bool> {
    let SpecialArmourHit {
        victim,
        caused_by,
        broken,
        injury_modifier,
        announce_break,
    } = hit;
    if !broken {
        m.emit(Event::Notification("Armour Holds.".into()))?;
        return Ok(false);
    }
    if announce_break {
        m.emit(Event::Notification("ARMOUR BROKEN!".into()))?;
    }
    knock_down_player(m, victim)?;
    bounce_if_ball_under(m, victim)?;
    let cause = caused_by.map(|_| CasualtyCause::Special);
    let hurt = Injury {
        modifier: injury_modifier,
        caused_by,
        cause,
        ..Injury::of(victim)
    };
    m.add_next(move |m| injury(m, hurt))?;
    Ok(true)
}
