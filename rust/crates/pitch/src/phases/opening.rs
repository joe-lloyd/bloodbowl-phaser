use alloc::{format, rc::Rc, string::String};
use core::cell::Cell;

use domain::{
    commands::{Command, ConfirmSetup, RemovePlayer, SetupConcession, StartSetup},
    events::{
        ActiveTeam, Announce, AnnouncementKind, CameraShowTeam, Event, SetupAction,
        ShowSetupControls, StartCoinFlip, StartWeather,
    },
    ids::TeamId,
    managers::setup_manager::get_setup_status,
    service::match_start::can_coin_flip,
    state::words::SubPhase,
};

use crate::{
    show::{Company, Rank, Show, on},
    tasks::Moment,
};

const CAMERA_INTRO_MS: f64 = 1250.0;
const BANNER_MS: f64 = 2300.0;

pub(super) struct Opening {
    show: Show,
    is_intro: Cell<bool>,
}

impl Opening {
    pub(super) fn new(show: &Show) -> Rc<Self> {
        let opening = Rc::new(Self {
            show: show.clone(),
            is_intro: Cell::default(),
        });
        opening.listen();
        opening
    }

    fn listen(self: &Rc<Self>) {
        let show = &self.show;
        let this = Rc::clone(self);
        on!(show, Board, Event::RequestCoinFlipState => {
            let game = this.show.seen();
            if game.sub_phase == Some(SubPhase::CoinFlip) && can_coin_flip(&game) {
                this.start_coin_flip();
            }
        });
        let this = Rc::clone(self);
        on!(show, Handlers, Event::CoinFlipComplete(flip) => {
            let kicking_team = flip.kicking_team;
            this.show.command(&Command::StartSetup(StartSetup { kicking_team }));
        });
        let this = Rc::clone(self);
        on!(show, Handlers, Event::SetupAction(asked) => this.act(asked));
        let this = Rc::clone(self);
        on!(
            show,
            Handlers,
            Event::PlayerPlaced(_) | Event::PlayerRemoved(_) | Event::PlayersSwapped(_) => {
                this.tell_completeness();
            }
        );
    }

    fn tell_completeness(&self) {
        let game = self.show.seen();
        let status = game
            .active_team
            .and_then(|team| get_setup_status(&game, team));
        if let Some(status) = status {
            self.show.tell(&Event::SetupComplete(status.can_confirm));
        }
    }

    fn act(&self, asked: &SetupAction) {
        let game = self.show.seen();
        let Some(team) = game.active_team else {
            return;
        };
        let concede = |concede: bool| Command::SetupConcession(SetupConcession { team, concede });
        match asked.action.as_str() {
            "confirm" => {
                self.show
                    .command(&Command::ConfirmSetup(ConfirmSetup { team }));
            }
            "continue" => {
                self.show.command(&concede(false));
            }
            "concede" => {
                self.show.command(&concede(true));
            }
            "clear" => {
                for player in game.squad(team).filter(|player| player.at.is_some()) {
                    let player = player.id;
                    self.show
                        .command(&Command::RemovePlayer(RemovePlayer { player }));
                }
            }
            _ => {}
        }
    }

    pub(super) fn enter(self: &Rc<Self>, sub_phase: Option<SubPhase>) {
        if self.show.viewer().company == Company::Online || self.is_intro.get() {
            return;
        }
        if sub_phase == Some(SubPhase::Intro) {
            let this = Rc::clone(self);
            self.show
                .playback()
                .spawn(async move { this.run_intro().await });
        }
        if sub_phase == Some(SubPhase::Weather) {
            self.show.begin_match();
            self.start_coin_flip();
        }
        if sub_phase == Some(SubPhase::CoinFlip) {
            self.start_coin_flip();
        }
    }

    async fn run_intro(&self) {
        self.is_intro.set(true);
        self.pause(CAMERA_INTRO_MS).await;
        if let Some((home, away)) = self.home_and_away() {
            self.introduce(home, "Home").await;
            self.introduce(away, "Away").await;
        }
        self.weather_read().await;
        self.finish_pregame_choices().await;
        self.is_intro.set(false);
        self.show.begin_match();
        self.start_coin_flip();
    }

    async fn finish_pregame_choices(&self) {
        while self.show.live().pending.is_some() {
            let answered = Moment::new();
            let done = answered.clone();
            let listener = self.show.listen_while(Rank::Handlers, move |event| {
                if matches!(event, Event::DecisionResolved(_)) {
                    done.fire();
                }
            });
            answered.await;
            drop(listener);
            self.show.playback().caught_up().await;
        }
    }

    fn pause(&self, ms: f64) -> Moment {
        self.show.playback().clock().wait(ms)
    }

    async fn introduce(&self, team: TeamId, side: &str) {
        let game = self.show.seen();
        let introduced = game.teams.get(team.place());
        if let Some(introduced) = introduced {
            self.show
                .tell(&Event::CameraShowTeam(CameraShowTeam { team }));
            self.show.tell(&Event::Announce(Announce {
                kind: AnnouncementKind::TeamIntro,
                headline: String::from(introduced.name()),
                subtitle: Some(format!("{side} · {}", introduced.card.roster)),
            }));
        }
        self.pause(BANNER_MS).await;
    }

    fn home_and_away(&self) -> Option<(TeamId, TeamId)> {
        let game = self.show.seen();
        let [home, away] = game.teams.as_slice() else {
            return None;
        };
        Some((home.id, away.id))
    }

    fn tell_weather(show: &Show, (team1, team2): (TeamId, TeamId)) {
        show.tell(&Event::StartWeather(StartWeather { team1, team2 }));
    }

    async fn weather_read(&self) {
        let Some(teams) = self.home_and_away() else {
            return;
        };
        let (show, read) = (self.show.clone(), Moment::new());
        let asked = self.show.listen_while(Rank::Handlers, move |event| {
            if *event == Event::RequestWeatherState {
                Self::tell_weather(&show, teams);
            }
        });
        let complete = read.clone();
        let finished = self.show.listen_while(Rank::Handlers, move |event| {
            if *event == Event::WeatherComplete {
                complete.fire();
            }
        });
        Self::tell_weather(&self.show, teams);
        read.await;
        drop((asked, finished));
    }

    fn start_coin_flip(&self) {
        if let Some((team1, team2)) = self.home_and_away() {
            self.show
                .tell(&Event::StartCoinFlip(StartCoinFlip { team1, team2 }));
        }
    }

    pub(super) fn show_placement(&self, sub_phase: Option<SubPhase>) {
        let game = self.show.seen();
        let active = game
            .active_team
            .and_then(|team| game.teams.get(team.place()));
        let (Some(team), Some(sub_phase)) = (active, sub_phase) else {
            return;
        };
        if !self.show.viewer().coaches(team.id) {
            self.show.tell(&Event::HideSetupControls);
            self.show.tell(&Event::SyncBoard(None));
            return;
        }
        self.show.tell(&Event::ShowSetupControls(ShowSetupControls {
            sub_phase,
            active_team: ActiveTeam {
                id: team.id,
                name: String::from(team.name()),
            },
            status: get_setup_status(&game, team.id),
        }));
    }
}
