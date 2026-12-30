use alloc::{boxed::Box, rc::Rc, vec::Vec};
use core::cell::Cell;

use domain::{
    commands::{
        CancelAction, ChoosePushDirection, Command, EndActivation, KickoffPlacePlayer,
        KickoffSelectPlayer, SelectKicker, Touchback,
    },
    events::{ActionSelected, Event, PlayerSelected},
    game::Match,
    ids::{PlayerId, TeamId},
    managers::{block_manager::preview_block, movement_manager::get_available_movements},
    square::Square,
    state::{
        player::Player,
        questions::Pending,
        words::{Action, Phase, Status},
    },
    validators::jump_reach::MoveReach,
};

use super::deeds::{Deed, declare, foul, hand_off, kick, path_to, place, throw};
use crate::{
    ground::Pitch,
    players::Players,
    show::{Outcome, Show, on},
    stage::{Contact, ContactKind},
};

const REACH: u32 = 0x0044_ff44;
const PUSHES: u32 = 0x00ff_8844;
const ESCAPE: &str = "Escape";

pub struct Interaction {
    show: Show,
    pitch: Rc<Pitch>,
    players: Rc<Players>,
    selected: Cell<Option<PlayerId>>,
    mode: Cell<Option<Action>>,
}

struct Click {
    square: Square,
    player: Option<PlayerId>,
}

fn is_beside(game: &Match, one: PlayerId, other: PlayerId) -> bool {
    let at = |id| game.find(id).and_then(|player| player.at);
    at(one)
        .zip(at(other))
        .is_some_and(|(one, other)| one.is_beside(other))
}

impl Interaction {
    #[must_use]
    pub fn new(show: &Show, pitch: &Rc<Pitch>, players: &Rc<Players>) -> Rc<Self> {
        let hands = Rc::new(Self {
            show: show.clone(),
            pitch: Rc::clone(pitch),
            players: Rc::clone(players),
            selected: Cell::default(),
            mode: Cell::default(),
        });
        let this = Rc::clone(&hands);
        show.on_contact(move |contact| this.answer(contact));
        let this = Rc::clone(&hands);
        show.on_key(move |key| {
            if key == ESCAPE {
                this.deselect();
            }
        });
        hands.listen_to_page();
        hands.listen_to_board();
        hands
    }

    #[must_use]
    pub const fn mode(&self) -> Option<Action> {
        self.mode.get()
    }

    #[must_use]
    pub const fn selected_player(&self) -> Option<PlayerId> {
        self.selected.get()
    }

    #[must_use]
    pub const fn last_waypoint(&self) -> Option<Square> {
        None
    }

    fn listen_to_page(self: &Rc<Self>) {
        let show = &self.show;
        let this = Rc::clone(self);
        on!(show, Gameplay, Event::ActionSelected(chosen) => this.choose(chosen));
        let this = Rc::clone(self);
        on!(show, Gameplay, Event::CancelAction => {
            this.for_active(|player| Command::CancelAction(CancelAction { player }));
        });
        let this = Rc::clone(self);
        on!(show, Gameplay, Event::EndActivation => this.end_activation());
    }

    fn end_activation(&self) {
        self.for_active(|player| Command::EndActivation(EndActivation { player }));
    }

    fn listen_to_board(self: &Rc<Self>) {
        let show = &self.show;
        let this = Rc::clone(self);
        on!(show, Gameplay, Event::SelectPushDirection(asked) => {
            this.pitch.clear_highlights();
            this.highlight(&asked.valid_directions, PUSHES);
        });
        let this = Rc::clone(self);
        on!(
            show,
            Gameplay,
            Event::PhaseChanged(_) | Event::TurnStarted(_) | Event::PlayerActivated(_) => {
                this.deselect();
            }
        );
        let this = Rc::clone(self);
        on!(show, Gameplay, Event::DecisionResolved(_) => this.pitch.clear_highlights());
    }

    fn highlight(&self, squares: &[Square], color: u32) {
        for square in squares {
            self.pitch.highlight_square(*square, color);
        }
    }

    fn for_active(&self, command: impl Fn(PlayerId) -> Command) {
        let game = self.show.live();
        let active = game.active.as_ref().map(|active| active.player);
        if let Some(player) = active.or(self.selected.get()) {
            self.show.command(&command(player));
        }
        self.deselect();
    }

    fn answer(self: &Rc<Self>, contact: &Contact) {
        if contact.kind != ContactKind::Down || !self.show.playback().is_caught_up() {
            return;
        }
        let touched = contact.node.and_then(|node| self.players.player_of(node));
        let is_first = contact.node.is_none() || touched.is_some();
        let square = self.pitch.world_to_grid(contact.pointer.world);
        let game = self.show.live();
        let standing = game.player_at(square).map(|player| player.id);
        let is_twice =
            contact.node.is_none() && self.show.stage().hit_test(contact.pointer.at).is_some();
        if is_first && !is_twice {
            self.click(
                &game,
                &Click {
                    square,
                    player: touched.or(standing),
                },
            );
        }
    }

    fn click(self: &Rc<Self>, game: &Match, click: &Click) {
        if let Some(pending) = &game.pending {
            return self.reply(pending, click);
        }
        match game.phase {
            Phase::Setup => self.set_up(game, click),
            Phase::Kickoff => self.kick_off(game, click),
            Phase::Play => self.play(game, click),
            Phase::SandboxIdle | Phase::Touchdown | Phase::Halftime | Phase::GameOver => {}
        }
    }

    fn reply(&self, pending: &Pending, click: &Click) {
        let square = click.square;
        let (x, y) = (square.column(), square.row());
        let answer = match (pending, click.player) {
            (Pending::PushDirection(push), _) if push.options.contains(&square) => {
                Some(Command::ChoosePushDirection(ChoosePushDirection { x, y }))
            }
            (Pending::Touchback(_), Some(player)) => Some(Command::Touchback(Touchback { player })),
            (Pending::KickoffEvent(asked), Some(player)) if !asked.selected.contains(&player) => {
                Some(Command::KickoffSelectPlayer(KickoffSelectPlayer { player }))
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

    fn own(&self, game: &Match, click: &Click, team: Option<TeamId>) -> Option<PlayerId> {
        let player = game.find(click.player?)?;
        let is_mine = Some(player.team) == team && self.show.viewer().coaches(player.team);
        is_mine.then_some(player.id)
    }

    fn set_up(&self, game: &Match, click: &Click) {
        if let Some(player) = self.own(game, click, game.active_team) {
            return self.select(player);
        }
        if let Some(player) = self.selected.get() {
            let deed = Deed {
                player,
                at: click.square,
            };
            self.show.command(&place(deed));
            self.deselect();
        }
    }

    fn kick_off(&self, game: &Match, click: &Click) {
        let kicking = game.team_ids().find(|team| Some(*team) != game.active_team);
        if let Some(player) = self.own(game, click, kicking) {
            self.show
                .command(&Command::SelectKicker(SelectKicker { player }));
            return self.select(player);
        }
        if let Some(player) = self.selected.get() {
            let deed = Deed {
                player,
                at: click.square,
            };
            if self.show.command(&kick(deed)) != Outcome::Later {
                self.deselect();
            }
        }
    }

    fn play(self: &Rc<Self>, game: &Match, click: &Click) {
        let Some(actor) = self.selected.get() else {
            if let Some(player) = self.own(game, click, game.active_team) {
                self.select(player);
            }
            return;
        };
        match click.player.and_then(|player| game.find(player)) {
            Some(target) => self.aim_at(game, actor, target),
            None => self.go_to(
                game,
                Deed {
                    player: actor,
                    at: click.square,
                },
            ),
        }
    }

    fn aim_at(&self, game: &Match, actor: PlayerId, target: &Player) {
        let is_mate = Some(target.team) == game.active_team;
        let (Some(at), mode) = (target.at, self.mode.get()) else {
            return;
        };
        let deed = Deed { player: actor, at };
        match mode {
            Some(Action::Pass) if is_mate => {
                self.show.command(&throw(deed));
            }
            Some(Action::Handoff) if is_mate => {
                self.show.command(&hand_off(actor, target.id));
            }
            Some(Action::Foul) if !is_mate => {
                self.show.command(&foul(deed));
            }
            _ if is_mate => self.select(target.id),
            _ if target.is(Status::Active) && is_beside(game, actor, target.id) => {
                self.block(game, actor, target.id);
            }
            _ => {}
        }
    }

    fn block(&self, game: &Match, actor: PlayerId, target: PlayerId) {
        self.declare_first(game, actor, Action::Block);
        self.show.rehearse(|m| preview_block(m, actor, target));
    }

    fn declare_first(&self, game: &Match, actor: PlayerId, action: Action) {
        let is_declared = game
            .active
            .as_ref()
            .is_some_and(|active| active.player == actor && active.action.is_some());
        if !is_declared {
            self.show.command(&declare(actor, action));
        }
    }

    fn go_to(&self, game: &Match, deed: Deed) {
        if self.mode.get() == Some(Action::Pass) {
            self.show.command(&throw(deed));
            return;
        }
        match path_to(game, deed) {
            Some(walk) => {
                self.declare_first(game, deed.player, Action::Move);
                self.show.command(&walk);
                self.show_reach(deed.player);
            }
            None => self.deselect(),
        }
    }

    fn choose(&self, chosen: &ActionSelected) {
        if chosen.action == Action::Forgoe {
            return self.end_activation();
        }
        self.show
            .command(&Command::DeclareAction(domain::commands::DeclareAction {
                player: chosen.player,
                action: chosen.action,
                block_replacement: chosen.block_replacement,
                razzle_dazzle: chosen.razzle_dazzle,
                against: chosen.against,
                team_mate_mode: chosen.team_mate_mode,
            }));
        self.select(chosen.player);
        self.mode.set(Some(chosen.action));
    }

    fn select(&self, player: PlayerId) {
        self.selected.set(Some(player));
        self.mode.set(None);
        self.players.highlight(Some(player));
        self.show_reach(player);
        let chosen = self.show.live().find(player).cloned();
        self.show.tell(&Event::PlayerSelected(PlayerSelected {
            player: chosen.map(Box::new),
        }));
    }

    fn show_reach(&self, player: PlayerId) {
        self.pitch.clear_highlights();
        let game = self.show.live();
        if let Some(player) = game.find(player).filter(|_| game.phase == Phase::Play) {
            let reach = get_available_movements(&game, player, MoveReach::Walk);
            let squares: Vec<Square> = reach.into_iter().map(|reached| reached.square).collect();
            self.highlight(&squares, REACH);
        }
    }

    fn deselect(&self) {
        self.pitch.clear_highlights();
        self.mode.set(None);
        if self.selected.take().is_some() {
            self.players.highlight(None);
            self.show
                .tell(&Event::PlayerSelected(PlayerSelected { player: None }));
        }
    }
}
