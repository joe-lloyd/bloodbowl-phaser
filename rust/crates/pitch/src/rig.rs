use alloc::{boxed::Box, format, rc::Rc, string::String, sync::Arc, vec, vec::Vec};
use core::cell::RefCell;

use domain::{
    engine::Engine,
    events::Event,
    game::{Library, Match, Rulebook},
    ids::{PlayerId, TeamId},
    json::Json,
    service::CALLS,
    skill::Skills,
    square::Square,
    state::{
        player::{Card, Condensed, Player, Stats},
        team::{Team, TeamCard},
        words::{Phase, Status},
    },
    variants::Format,
};

use crate::{
    art::Art,
    figures::{Build, Clip, Facing, Figure, Figures, LookOption, Pose, Positions},
    ground::Pitch,
    headless::NoLetters,
    players::Players,
    show::{Arrival, Files, Missing, Setting, Show},
    stage::{Filter, FrameInfo, Page, Point, Rect, Size, Stage, TextureInfo},
    tasks::Moment,
};

const EXTRA_CLIPS: [(Clip, u32); 5] = [
    (Clip::Dodge, 6),
    (Clip::Swing, 5),
    (Clip::Spill, 8),
    (Clip::Barge, 6),
    (Clip::Stagger, 6),
];

struct Shelf(Stage);

impl Files for Shelf {
    fn json(&self, _path: &str) -> Arrival<Json> {
        Box::pin(async { Ok(Json::Record([].into())) })
    }

    fn bytes(&self, _path: &str) -> Arrival<Rc<[u8]>> {
        Box::pin(async { Err(Missing) })
    }

    fn picture(&self, _path: &str, filter: Filter) -> Arrival<Page> {
        let page = self.0.new_page((8, 8), filter);
        Box::pin(async move { Ok(page) })
    }

    fn pixels(&self, _page: Page, _rgba: &[u8]) -> Moment {
        Moment::new()
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Art2d {
    Whole,
    WithoutExtras,
    CarryRun,
}

pub(crate) type Spot = (usize, (i8, i8));

pub(crate) struct Rig {
    pub(crate) show: Show,
    pub(crate) pitch: Rc<Pitch>,
    pub(crate) players: Rc<Players>,
    told: Rc<RefCell<Vec<String>>>,
}

fn person(place: usize, team: usize, square: (i8, i8)) -> Player {
    let key = format!("player-{place}");
    Player {
        id: PlayerId::at(place).unwrap(),
        card: Arc::new(Card {
            key: key.as_str().into(),
            name: key.as_str().into(),
            position: "Lineman".into(),
            number: 1,
            keywords: vec![],
            base: Stats::default(),
            primary: None,
            secondary: None,
            kind: None,
            cost: 0,
            captain: false,
            veteran: false,
        }),
        rest: Arc::default(),
        now: Condensed {
            team: TeamId::at(team).unwrap(),
            stats: Stats::default(),
            skills: Skills::default(),
            status: Status::Active,
            conditions: None,
            injuries: vec![],
            has_acted: false,
            plague_ridden_used: None,
            at: Some(Square::new(square.0, square.1)),
            pit: None,
        },
    }
}

fn squad(place: usize, players: &[Player]) -> Team {
    let id = TeamId::at(place).unwrap();
    let mine = players.iter().filter(|player| player.team == id);
    let key = format!("team-{place}");
    Team {
        id,
        card: Arc::new(TeamCard {
            key: key.as_str().into(),
            name: key.as_str().into(),
            roster: "Human".into(),
            rerolls: 0,
            apothecary: false,
            coaches: 0,
            cheerleaders: 0,
            dedicated_fans: 0,
            advancement_mode: None,
            league: None,
            favoured_of: None,
            draft_ruleset: None,
            club: None,
        }),
        rest: Arc::default(),
        players: mine.map(|player| player.id).collect(),
    }
}

fn game(spots: &[Spot]) -> Match {
    let players: Vec<Player> = spots
        .iter()
        .enumerate()
        .map(|(place, (team, square))| person(place, *team, *square))
        .collect();
    let teams = vec![squad(0, &players), squad(1, &players)];
    let rulebook = Rulebook {
        calls: &CALLS,
        library: Arc::new(Library::default()),
    };
    let mut game = Match::blank(rulebook, Format::of(None, None), (teams, players));
    game.phase = Phase::Play;
    game
}

fn load(model: &str) -> Option<Figure> {
    let build = |name: &str| Build {
        name: name.into(),
        layers: vec!["base".into()],
        landings: [].into(),
    };
    (model == "human_lineman").then(|| Figure {
        builds: vec![build("m")],
        options: vec![LookOption {
            name: "body".into(),
            values: vec!["m".into()],
        }],
        grips: [((Clip::Run, Facing::E), vec![Point::new(12.0, -30.0); 20])].into(),
        ..Figure::default()
    })
}

fn with_carry(model: &str) -> Option<Figure> {
    let mut figure = load(model)?;
    figure.counts.insert(Clip::RunBall, 20);
    figure.grips.insert(
        (Clip::RunBall, Facing::E),
        vec![Point::new(-8.0, -15.0); 20],
    );
    Some(figure)
}

fn sheet(stage: &Stage, extras: Art2d) -> TextureInfo {
    let page = stage.new_page((8, 8), Filter::Linear);
    let frame = |name: String| FrameInfo {
        size: Size::new(192.0, 192.0),
        offset: Point::new(60.0, 70.0),
        ..FrameInfo::whole(&name, Rect::new(Point::default(), Size::new(8.0, 8.0)))
    };
    let mut names = Figure::default().match_frame_names();
    if extras == Art2d::CarryRun {
        names.push(Pose::new(Clip::RunBall, Facing::E, 7).name());
    }
    for (clip, count) in EXTRA_CLIPS {
        for facing in Facing::ALL {
            let poses = (0..count).map(|index| Pose::new(clip, facing, index).name());
            names.extend(poses.filter(|_| extras == Art2d::Whole));
        }
    }
    TextureInfo {
        pages: vec![page],
        frames: names.into_iter().map(frame).collect(),
    }
}

impl Rig {
    pub(crate) fn new(spots: &[Spot], extras: Art2d) -> Self {
        let stage = Stage::new(Rc::new(NoLetters), Size::new(1000.0, 800.0));
        let show = Show::new(Setting {
            stage: stage.clone(),
            engine: Engine::new(game(spots)),
            files: Rc::new(Shelf(stage)),
            seed: 1,
        });
        let loader = if extras == Art2d::CarryRun {
            with_carry
        } else {
            load
        };
        show.set_figures(Figures::new(Positions::new(), loader));
        let art = Art::new(&show);
        let pitch = Pitch::new(&show);
        let players = Players::new(&show, &art, &pitch);
        for sprite in players.sprites() {
            let texture = sheet(show.stage(), extras);
            show.stage().add_texture(sprite.texture_key(), texture);
        }
        show.step(0.0);
        let told = Rc::<RefCell<Vec<String>>>::default();
        let diary = Rc::clone(&told);
        show.set_page(move |event| {
            let words = if let Event::PresentationAcknowledged(shown) = event {
                format!("shown {}", shown.id)
            } else if let Event::PitchCue(cue) = event {
                format!("cue {cue}")
            } else {
                String::from(event.name())
            };
            diary.borrow_mut().push(words);
        });
        show.playback().start();
        Self {
            show,
            pitch,
            players,
            told,
        }
    }

    pub(crate) fn change(&self, edit: impl FnOnce(&mut Match)) {
        let mut game = Match::clone(&self.show.live());
        edit(&mut game);
        self.show.resync(Engine::new(game));
    }

    pub(crate) fn put(&self, place: usize, (square, status): ((i8, i8), Status)) {
        self.change(|game| {
            let player = &mut game.players[place];
            player.at = Some(Square::new(square.0, square.1));
            player.status = status;
        });
    }

    pub(crate) fn watch(
        &self,
        (steps, tick): (usize, f64),
        see: impl Fn() -> String,
    ) -> Vec<String> {
        (0..steps)
            .map(|_| {
                self.show.step(tick);
                see()
            })
            .collect()
    }

    pub(crate) fn told(&self) -> Vec<String> {
        self.told.take()
    }
}

pub(crate) fn player(place: usize) -> PlayerId {
    PlayerId::at(place).unwrap()
}
