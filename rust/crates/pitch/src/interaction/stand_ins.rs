use alloc::rc::Rc;

use domain::{
    commands::{
        ChoosePushDirection, Command, KickBall, KickoffMovePlayer, KickoffPlacePlayer,
        KickoffSelectPlayer, PlacePlayer, SelectKicker, Touchback,
    },
    events::{DecisionResolved, Event},
    game::Match,
    ids::{PlayerId, TeamId},
    kickoff::kick_record::kickoff_turn_of,
    rules::pitch_squares::is_standable_square,
    square::Square,
    state::{
        player::Player,
        questions::Pending,
        words::{Phase, Status},
    },
};

use super::{
    controller::Interaction,
    kickoff_marks::pick_refusal,
    state::{Click, SELECTED},
};
use crate::{
    iso::pixel_to_grid,
    show::{Outcome, on},
    stage::Point,
};

const PUSHES: u32 = 0x00ff_ff00;
const PUSH: &str = "push-direction";

fn only_answer(game: &Match) -> Option<Command> {
    match game.pending.as_ref()? {
        Pending::PushDirection(push) => {
            let [at] = push.options.as_slice() else {
                return None;
            };
            Some(Command::ChoosePushDirection(ChoosePushDirection {
                x: at.column(),
                y: at.row(),
            }))
        }
        Pending::Touchback(award) => {
            let mut standing = game.players.iter().filter(|player| {
                player.team == award.team && player.at.is_some() && player.is(Status::Active)
            });
            let player = standing.next()?.id;
            standing
                .next()
                .is_none()
                .then_some(Command::Touchback(Touchback { player }))
        }
        Pending::Reroll(_)
        | Pending::Reaction(_)
        | Pending::Bite(_)
        | Pending::Interception(_)
        | Pending::Apothecary(_)
        | Pending::Inducement(_)
        | Pending::FoulAssists(_)
        | Pending::ReserveMove(_)
        | Pending::CrossAssist(_)
        | Pending::KickoffEvent(_)
        | Pending::BlockDice(_)
        | Pending::FollowUp(_) => None,
    }
}

impl Interaction {
    fn take_only_answer(self: &Rc<Self>) {
        let this = Rc::clone(self);
        self.spawn(async move {
            this.show.playback().caught_up().await;
            let game = this.show.live();
            let Some(answer) = only_answer(&game).filter(|_| this.may_act()) else {
                return;
            };
            this.show.playback().clock().wait(1000.0).await;
            if this.may_act() && game.pending == this.show.live().pending {
                this.show.command(&answer);
            }
        });
    }

    pub(super) fn listen_to_pushes(self: &Rc<Self>) {
        let show = &self.show;
        let this = Rc::clone(self);
        on!(show, Gameplay, Event::SelectPushDirection(asked) => {
            this.take_only_answer();
            this.pitch.clear_highlights();
            for square in &asked.valid_directions {
                this.pitch.highlight_crowd_square(*square, PUSHES);
            }
        });
        let this = Rc::clone(self);
        on!(show, Gameplay, Event::TouchbackAwarded(_) => this.take_only_answer());
        let this = Rc::clone(self);
        on!(show, Gameplay, Event::DecisionResolved(DecisionResolved { kind, .. }) => {
            if kind == PUSH {
                this.pitch.clear_highlights();
            }
        });
    }

    pub(super) fn answer_pending(self: &Rc<Self>, pending: &Pending, click: Click) {
        let square = click.square;
        let (x, y) = (square.column(), square.row());
        let answer = match (pending, click.player) {
            (Pending::PushDirection(push), _) if push.options.contains(&square) => {
                Some(Command::ChoosePushDirection(ChoosePushDirection { x, y }))
            }
            (Pending::Touchback(_), Some(player)) => Some(Command::Touchback(Touchback { player })),
            (Pending::KickoffEvent(asked), Some(player)) => {
                let is_theirs = |player: &Player| player.team != asked.chooser;
                if self.show.live().find(player).is_some_and(is_theirs) {
                    return;
                }
                let this = Rc::clone(self);
                let landing = asked.landing;
                self.spawn(async move { this.choose_kickoff_player(player, landing).await });
                None
            }
            (Pending::KickoffEvent(asked), None) => asked
                .selected
                .first()
                .map(|&player| Command::KickoffPlacePlayer(KickoffPlacePlayer { player, x, y })),
            (_, _) => None,
        };
        if let Some(answer) = answer {
            self.show.command(&answer);
        }
    }

    async fn choose_kickoff_player(&self, player: PlayerId, landing: Option<Square>) {
        let select = Command::KickoffSelectPlayer(KickoffSelectPlayer { player });
        if self.run(&select).await.is_err() {
            if let Some(refusal) = pick_refusal(&self.show.live(), player) {
                self.notify(refusal);
            }
            return;
        }
        let game = self.show.live();
        if let Some(at) = landing
            && let Some(Pending::KickoffEvent(asked)) = &game.pending
            && asked.selected.contains(&player)
        {
            self.show
                .command(&Command::KickoffPlacePlayer(KickoffPlacePlayer {
                    player,
                    x: at.column(),
                    y: at.row(),
                }));
        }
        self.leave_chosen();
        self.mark_kickoff();
    }

    fn kickoff_step(&self, game: &Match, click: Click, players: &[PlayerId]) {
        if let Some(player) = click
            .player
            .filter(|id| players.contains(id) && !game.turn.activated.contains(id))
        {
            return self.choose_one(game, player);
        }
        let Some(player) = self.selected.get() else {
            return self.notify_kickoff(game, "choose one of the picked players first.");
        };
        let command = Command::KickoffMovePlayer(KickoffMovePlayer {
            player,
            x: click.square.column(),
            y: click.square.row(),
        });
        if matches!(self.show.command(&command), Outcome::Refused(_)) {
            self.notify_kickoff(game, "choose one adjacent empty pitch square.");
        } else {
            self.leave_chosen();
        }
    }

    fn own(
        &self,
        game: &Match,
        (player, team): (Option<PlayerId>, Option<TeamId>),
    ) -> Option<PlayerId> {
        let player = game.find(player?)?;
        let is_mine = Some(player.team) == team && self.show.viewer().coaches(player.team);
        is_mine.then_some(player.id)
    }

    fn choose_one(&self, game: &Match, player: PlayerId) {
        self.leave_chosen();
        self.selected.set(Some(player));
        self.scene.highlight_player(player, SELECTED);
        self.tell_selected(game.find(player));
    }

    pub(crate) fn leave_chosen(&self) {
        if let Some(selected) = self.selected.take() {
            self.scene.unhighlight_player(selected);
            self.tell_selected(None);
        }
    }

    pub fn set_up_at(&self, at: Point, touched: Option<PlayerId>) {
        let game = self.show.live();
        if !self.show.playback().is_caught_up() || game.phase != Phase::Setup {
            return;
        }
        let square = pixel_to_grid(at);
        let there = game.player_at(square).map(|player| player.id);
        if let Some(player) = self.own(&game, (touched.or(there), game.active_team)) {
            return self.choose_one(&game, player);
        }
        if let Some(player) = self.selected.get() {
            self.show.command(&Command::PlacePlayer(PlacePlayer {
                player,
                x: square.column(),
                y: square.row(),
            }));
            self.leave_chosen();
        }
    }

    pub(super) fn click_kickoff(&self, game: &Match, click: Click) {
        if let Some(turn) = kickoff_turn_of(game) {
            return self.kickoff_step(game, click, &turn.players);
        }
        let kicking = super::ownership::kicking_team(game);
        if let Some(player) = self.own(game, (click.player, kicking)) {
            self.show
                .command(&Command::SelectKicker(SelectKicker { player }));
            self.choose_one(game, player);
            return self.notify("Kicker Selected! Now choose target.");
        }
        let frame = kicking.and_then(|team| game.frame(team).ok());
        if let Some(player) = self.selected.get() {
            if frame.is_some_and(|side| side.in_own_half(click.square))
                || !is_standable_square(&game.format, click.square)
            {
                return self.notify("Kick to opponent's half!");
            }
            self.kick(player, click.square);
        } else {
            self.notify("Select a Kicker first!");
        }
    }

    fn kick(&self, player: PlayerId, at: Square) {
        let command = Command::KickBall(KickBall {
            player,
            x: at.column(),
            y: at.row(),
        });
        if self.show.command(&command) != Outcome::Later {
            self.leave_chosen();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{Command, Pending, Status, TeamId, Touchback, only_answer};
    use crate::rig::{Art2d, Rig, player};
    use domain::state::questions::TouchbackPending;

    #[test]
    fn touchback_requires_one_standing_receiver_on_the_pitch() {
        let rig = Rig::new(&[(0, (2, 4)), (0, (3, 5)), (1, (10, 4))], Art2d::Whole);
        rig.change(|game| {
            game.pending = Some(Pending::Touchback(TouchbackPending {
                team: TeamId::FIRST,
            }));
        });
        assert!(only_answer(&rig.show.live()).is_none());
        rig.change(|game| game.players[1].status = Status::Prone);
        let answer = Command::Touchback(Touchback { player: player(0) });
        assert_eq!(only_answer(&rig.show.live()), Some(answer));
        rig.change(|game| game.players[0].at = None);
        assert!(only_answer(&rig.show.live()).is_none());
    }
}
