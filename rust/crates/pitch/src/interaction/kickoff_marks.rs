use alloc::{format, rc::Rc, string::String, vec::Vec};

use domain::{
    events::Event,
    game::Match,
    ids::{PlayerId, TeamId},
    kickoff::{
        kick_record::{kickoff_choice_of, kickoff_turn_of},
        kickoff_events::is_pickable_kickoff_player,
    },
    rules::pitch_squares::is_standable_square,
    square::Square,
    state::{
        kick::{KickoffEvent, KickoffPlay},
        player::Player,
    },
};

use super::controller::Interaction;
use crate::show::on;

const PICKABLE: u32 = 0x0038_bdf8;
const PICKED: u32 = 0x00ff_d700;
const STEP: u32 = 0x0022_c55e;

fn coach_of(game: &Match) -> Option<TeamId> {
    let choosing = kickoff_choice_of(game).map(|choice| choice.team);
    choosing.or_else(|| kickoff_turn_of(game).and(game.turn.team))
}

fn event_of(game: &Match) -> Option<KickoffEvent> {
    let choosing = kickoff_choice_of(game).map(|choice| choice.event);
    choosing.or_else(|| kickoff_turn_of(game).map(|turn| turn.event))
}

fn pickable(game: &Match) -> Vec<PlayerId> {
    let Some(choice) = kickoff_choice_of(game) else {
        return Vec::new();
    };
    let opponents: Vec<&Player> = game.opponents_of(choice.team).collect();
    game.squad(choice.team)
        .filter(|player| is_pickable_kickoff_player(choice.event, player, &opponents))
        .map(|player| player.id)
        .collect()
}

fn waiting(game: &Match) -> Vec<PlayerId> {
    if let Some(choice) = kickoff_choice_of(game) {
        return choice.selected.clone();
    }
    let moving = kickoff_turn_of(game).map_or(&[][..], |turn| &turn.players);
    let is_waiting = |player: &PlayerId| !game.turn.activated.contains(player);
    moving.iter().copied().filter(is_waiting).collect()
}

fn steps_from(game: &Match, mover: Option<PlayerId>) -> Vec<Square> {
    let is_one_square =
        kickoff_turn_of(game).is_some_and(|turn| matches!(turn.play, KickoffPlay::OneSquare(_)));
    let from = mover.filter(|_| is_one_square);
    let from = from.and_then(|mover| game.find(mover)?.at);
    let is_free =
        |to: &Square| is_standable_square(&game.format, *to) && game.player_at(*to).is_none();
    from.into_iter()
        .flat_map(Square::around)
        .filter(is_free)
        .collect()
}

pub(super) fn pick_refusal(game: &Match, player: PlayerId) -> Option<String> {
    let choice = kickoff_choice_of(game)?;
    let (event, limit) = (choice.event, choice.selection_limit);
    let is_full = i32::try_from(choice.selected.len()).is_ok_and(|count| count >= limit);
    Some(if is_full {
        format!("{event}: {limit} picked already. Choose a picked player again to drop them.")
    } else {
        format!("{event}: {} cannot be picked.", game.find(player)?.name())
    })
}

impl Interaction {
    pub(super) fn listen_to_kickoff(self: &Rc<Self>) {
        let show = &self.show;
        let this = Rc::clone(self);
        on!(
            show,
            Markers,
            Event::KickoffEventStepStarted(_)
                | Event::KickoffEventStepResolved(_)
                | Event::KickoffTurnStarted(_)
                | Event::KickoffTurnEnded(_)
                | Event::PlayerMoved(_)
                | Event::PlayerPlaced(_)
                | Event::PlayerRemoved(_)
                | Event::PlayerSelected(_)
                | Event::PlayerActivated(_)
                | Event::SyncBoard(_)
                | Event::GameStateRestored(_) => this.mark_kickoff()
        );
    }

    fn clear_kickoff_marks(&self) {
        let selected = self.selected.get();
        for player in self.kickoff_rings.take() {
            if Some(player) != selected {
                self.scene.unhighlight_player(player);
            }
        }
        if self.has_kickoff_squares.replace(false) {
            self.pitch.clear_highlights();
        }
    }

    fn ring_all(&self, players: Vec<PlayerId>, color: u32) {
        let selected = self.selected.get();
        for player in players {
            if Some(player) != selected {
                self.scene.highlight_player(player, color);
                self.kickoff_rings.borrow_mut().push(player);
            }
        }
    }

    pub(super) fn mark_kickoff(&self) {
        self.clear_kickoff_marks();
        let game = self.board();
        let is_mine = coach_of(&game).is_some_and(|team| self.show.viewer().coaches(team));
        if !is_mine || !self.may_act() {
            return;
        }
        self.ring_all(pickable(&game), PICKABLE);
        self.ring_all(waiting(&game), PICKED);
        for square in steps_from(&game, self.selected.get()) {
            self.pitch.highlight_square(square, STEP);
            self.has_kickoff_squares.set(true);
        }
    }

    pub(super) fn notify_kickoff(&self, game: &Match, text: &str) {
        if let Some(event) = event_of(game) {
            self.notify(format!("{event}: {text}"));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{PICKABLE, PICKED};
    use crate::{
        interaction::{Interaction, InteractionScene, Ports},
        iso::grid_to_pixel,
        playback::{Drawing, Pace},
        rig::{Art2d, Rig, Spot, player},
        show::{Company, Rank, Viewer},
    };
    use alloc::{boxed::Box, rc::Rc, string::String, vec, vec::Vec};
    use core::cell::RefCell;
    use domain::{
        commands::{Command, Nothing},
        events::Event,
        game::Voice,
        ids::{PlayerId, TeamId},
        kickoff::{kick_record::kickoff_choice_of, kickoff_event_manager::kickoff_pending},
        square::Square,
        state::{
            kick::{Kick, KickStep, KickoffChoice, KickoffEvent},
            words::{KickStage, Phase},
        },
    };

    const SPOTS: [Spot; 5] = [
        (0, (4, 4)),
        (0, (4, 5)),
        (0, (11, 4)),
        (1, (12, 4)),
        (1, (14, 8)),
    ];

    #[derive(Default)]
    struct Rings(RefCell<Vec<(PlayerId, u32)>>);

    impl InteractionScene for Rings {
        fn highlight_player(&self, player: PlayerId, color: u32) {
            self.unhighlight_player(player);
            self.0.borrow_mut().push((player, color));
        }

        fn unhighlight_player(&self, player: PlayerId) {
            self.0.borrow_mut().retain(|(lit, _)| *lit != player);
        }

        fn player_settled(&self, _player: PlayerId) -> Drawing {
            Box::pin(async {})
        }
    }

    struct Table {
        rig: Rig,
        rings: Rc<Rings>,
        interaction: Rc<Interaction>,
        notes: Rc<RefCell<Vec<String>>>,
    }

    fn alert_defence(rig: &Rig) {
        rig.change(|game| {
            game.voice = Voice::Showing;
            game.phase = Phase::Kickoff;
            let mut kick = Kick::new(TeamId::FIRST, KickStage::Coach);
            kick.step = Some(KickStep::Choose(KickoffChoice {
                event: KickoffEvent::AlertDefence,
                team: TeamId::FIRST,
                selection_limit: 1,
                selected: vec![],
                landing: None,
            }));
            game.kick = Some(kick);
            game.pending = kickoff_pending(game);
        });
    }

    impl Table {
        fn new() -> Self {
            let rig = Rig::new(&SPOTS, Art2d::Whole);
            alert_defence(&rig);
            let rings = Rc::new(Rings::default());
            let ports = Ports {
                pitch: Rc::<crate::ground::Pitch>::clone(&rig.pitch),
                scene: Rc::<Rings>::clone(&rings),
            };
            let interaction = Interaction::on(&rig.show, ports);
            rig.show.playback().set_pace(Pace::Skipped);
            let notes = Rc::<RefCell<Vec<String>>>::default();
            let diary = Rc::clone(&notes);
            rig.show.listen(Rank::Handlers, move |event| {
                if let Event::Notification(text) = event {
                    diary.borrow_mut().push(text.clone());
                }
            });
            let table = Self {
                rig,
                rings,
                interaction,
                notes,
            };
            table.interaction.mark_kickoff();
            table
        }

        fn wait(&self) {
            for _ in 0..400 {
                self.rig.show.step(20.0);
            }
        }

        fn press(&self, (x, y): (i8, i8)) {
            let at = grid_to_pixel(Square::new(x, y));
            self.interaction.handle_pointer_down(at);
            self.wait();
        }

        fn lit(&self) -> Vec<(PlayerId, u32)> {
            let mut lit = self.rings.0.borrow().clone();
            lit.sort_by_key(|(player, _)| player.place());
            lit
        }
    }

    #[test]
    fn open_players_are_ringed_and_a_picked_one_turns_gold() {
        let table = Table::new();
        let open = [(player(0), PICKABLE), (player(1), PICKABLE)];
        assert_eq!(table.lit(), open);
        table.press((4, 4));
        assert_eq!(table.lit(), [(player(0), PICKED), (player(1), PICKABLE)]);
        table.press((4, 4));
        assert_eq!(table.lit(), open);
    }

    #[test]
    fn a_player_who_cannot_be_picked_says_why() {
        let table = Table::new();
        table.press((11, 4));
        table.press((4, 4));
        table.press((4, 5));
        table.press((14, 8));
        assert_eq!(
            table.notes.take(),
            [
                "Alert Defence: player-2 cannot be picked.",
                "Alert Defence: 1 picked already. Choose a picked player again to drop them.",
            ]
        );
    }

    #[test]
    fn a_picked_player_sees_the_squares_to_step_to() {
        let table = Table::new();
        table.press((4, 4));
        table.rig.show.command(&Command::KickoffConfirm(Nothing {}));
        table.wait();
        assert_eq!(table.lit(), [(player(0), PICKED)]);
        table.press((4, 4));
        let free = table.rig.pitch.visible_highlights();
        assert_eq!(free.len(), 7);
        assert!(!free.contains(&Square::new(4, 5)));
        table.press((9, 9));
        let refusal = "Alert Defence: choose one adjacent empty pitch square.";
        assert_eq!(table.notes.take(), [refusal]);
        table.press((5, 5));
        let game = table.rig.show.live();
        assert_eq!(game.find(player(0)).unwrap().at, Some(Square::new(5, 5)));
        assert_eq!(table.rig.pitch.visible_highlights(), []);
        assert_eq!(table.lit(), []);
    }

    #[test]
    fn the_other_coach_sees_no_rings() {
        let table = Table::new();
        table.rig.show.set_viewer(Viewer {
            company: Company::Online,
            team: Some(TeamId::SECOND),
        });
        table.interaction.mark_kickoff();
        assert!(kickoff_choice_of(&table.rig.show.live()).is_some());
        assert_eq!(table.lit(), []);
    }
}
