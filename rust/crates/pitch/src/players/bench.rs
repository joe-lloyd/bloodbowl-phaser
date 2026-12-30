use alloc::{collections::BTreeMap, rc::Rc};
use core::cell::RefCell;

use domain::{
    events::{Event, RefereeCall},
    ids::PlayerId,
    rules::player_location::{PlayerBox, player_box_of},
    state::player::Player,
};

use super::{
    cast::Cast,
    dugouts::{Dugouts, Leaving},
    hit_area::PLAYER_HIT_AREA,
    sprite::{DugoutPose, PlayerSprite, Stance, Start},
};
use crate::{
    figures::Facing,
    ground::Pitch,
    show::{Show, on},
    stage::Point,
};

type Seats = BTreeMap<PlayerId, Rc<PlayerSprite>>;

pub struct Bench {
    show: Show,
    pitch: Rc<Pitch>,
    cast: Rc<Cast>,
    seats: Rc<RefCell<Seats>>,
}

const fn pose_in(place: PlayerBox) -> DugoutPose {
    match place {
        PlayerBox::Ko | PlayerBox::Casualty => DugoutPose::Lying,
        PlayerBox::Pitch | PlayerBox::Reserves | PlayerBox::SentOff => DugoutPose::Standing,
    }
}

impl Bench {
    #[must_use]
    pub fn new(show: &Show, pitch: &Rc<Pitch>, cast: &Rc<Cast>) -> Rc<Self> {
        let bench = Rc::new(Self {
            show: show.clone(),
            pitch: Rc::clone(pitch),
            cast: Rc::clone(cast),
            seats: Rc::default(),
        });
        let this = Rc::clone(&bench);
        on!(show, Callouts, Event::RefereeCall(RefereeCall::Outcome(call)) => {
            this.show.acknowledge(&call.presentation_id);
        });
        bench
    }

    fn seat(&self, player: &Player, at: Point) -> Rc<PlayerSprite> {
        let mut seats = self.seats.borrow_mut();
        let seat = seats.entry(player.id).or_insert_with(|| {
            let facing = Facing::S;
            let sprite = self.cast.enter(player, Stance { at, facing });
            sprite.set_hit_area(PLAYER_HIT_AREA);
            self.show.stage().set_draggable(sprite.node());
            sprite
        });
        Rc::clone(seat)
    }
}

impl Dugouts for Bench {
    fn refresh(&self) {
        let game = self.show.seen();
        for team in &game.teams {
            for (place, player) in game.squad(team.id).enumerate() {
                let kept = player_box_of(player);
                if kept == PlayerBox::Pitch {
                    if let Some(sprite) = self.seats.borrow().get(&player.id) {
                        sprite.set_visible(false);
                    }
                    continue;
                }
                let at = self.pitch.bench_spot(team.id, place);
                let sprite = self.seat(player, at);
                sprite.set_position(at);
                sprite.set_dugout_pose(pose_in(kept), Start::Kept);
            }
        }
    }

    fn arrive_from(&self, player: PlayerId, leaving: Leaving) {
        let seats = Rc::clone(&self.seats);
        self.show.stage().spawn(async move {
            leaving.await;
            if let Some(sprite) = seats.borrow().get(&player) {
                sprite.set_visible(true);
            }
        });
    }
}
