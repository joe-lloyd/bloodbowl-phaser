use alloc::{
    boxed::Box,
    collections::VecDeque,
    format,
    rc::Rc,
    string::{String, ToString},
    sync::Arc,
    vec::Vec,
};
use core::mem;

use crate::{
    dice::Dice,
    events::Event,
    ids::{PlayerId, TeamId},
    json::Record,
    reel::{Reel, Said, Shot},
    skill::SkillBook,
    square::Square,
    state::{
        blocks::BlockState,
        inducements::{Inducements, MatchInducements, Pregame},
        kick::Kick,
        moves::{BlockPair, ChainSquare, DriveEnd, NextHalf, ThrowIn},
        notes::Notes,
        player::Player,
        questions::{Answer, Pending},
        setup::Setup,
        team::Team,
        turn::{
            Active, BallId, BallSlot, DriveEffects, LeaderRerolls, MatchResult, MatchStats,
            PlayerMatchStats, Turn, TurnManagerState,
        },
        usage::TurnUsage,
        words::{BlockFace, LostBall, Phase, SubPhase, Weather},
    },
    table::Table,
    variants::Format,
    wire::Names,
};

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Halt {
    Unanswered,
    Fault(String),
}

pub type Flow<T = ()> = Result<T, Halt>;

pub type Task = Box<dyn FnOnce(&mut Match) -> Flow>;

pub fn fault<T>(message: impl Into<String>) -> Flow<T> {
    Err(Halt::Fault(message.into()))
}

pub(crate) fn invalid_roll<T>(reason: &str, roll: i32) -> Flow<T> {
    fault(String::from(reason) + " " + &roll.to_string())
}

#[derive(Default)]
pub struct Work {
    pub(crate) queue: VecDeque<Task>,
    pub(crate) when_idle: VecDeque<Task>,
    pub(crate) rest_of_caller: Option<Task>,
    pub(crate) is_running: bool,
    pub(crate) is_from_rest: bool,
}

impl Clone for Work {
    fn clone(&self) -> Self {
        Self::default()
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct FreshDice {
    pub(crate) after_answer: usize,
    pub(crate) seed: i64,
}

pub trait Replies {
    fn reply(&self, m: &Match) -> Option<Answer>;
}

#[derive(Clone, Default)]
pub struct Answers {
    given: VecDeque<Answer>,
    taken: usize,
    fresh_dice: Vec<FreshDice>,
    live: Option<Rc<dyn Replies>>,
}

impl Answers {
    #[must_use]
    pub(crate) fn new(given: impl IntoIterator<Item = Answer>, fresh_dice: &[FreshDice]) -> Self {
        Self {
            given: given.into_iter().collect(),
            taken: 0,
            fresh_dice: fresh_dice.to_vec(),
            live: None,
        }
    }

    pub(crate) fn go_live(&mut self, replies: &Rc<dyn Replies>) {
        self.live = Some(Rc::clone(replies));
    }

    pub(crate) const fn are_untouched(&self) -> bool {
        self.taken == 0
    }

    pub(crate) fn live(&self) -> Option<Rc<dyn Replies>> {
        self.live.clone()
    }

    pub(crate) const fn count_live(&mut self) {
        self.taken = self.taken.saturating_add(1);
    }

    pub(crate) fn take(&mut self) -> Option<(Answer, Option<i64>)> {
        let answer = self.given.pop_front()?;
        let fresh = self
            .fresh_dice
            .iter()
            .find(|fresh| fresh.after_answer == self.taken);
        let seed = fresh.map(|fresh| fresh.seed);
        self.taken = self.taken.saturating_add(1);
        Some((answer, seed))
    }
}

macro_rules! calls {
    ($($name:ident($($argument:ident: $type:ty),*) $(-> $out:ty)?;)+) => {
        #[derive(Clone, Copy)]
        pub struct Calls {
            pub observe: fn(&mut Match, &Event) -> Flow,
            $(pub $name: fn(&mut Match $(, $type)*) -> calls!(@out $($out)?)),+
        }

        impl Match {
            $(pub fn $name(&mut self $(, $argument: $type)*) -> calls!(@out $($out)?) {
                (self.calls.$name)(self $(, $argument)*)
            })+
        }
    };
    (@out) => { Flow };
    (@out $out:ty) => { $out };
}

calls! {
    trigger_turnover(reason: &str);
    finish_activation(player: PlayerId);
    finish_block_activation(player: PlayerId);
    finish_stab_activation(player: PlayerId);
    commit_action(player: PlayerId);
    end_turn();
    start_turn(team: TeamId);
    start_setup(team: Option<TeamId>);
    start_kickoff();
    place_ball(ball: BallId, at: Square);
    throw_in_ball(from: Square, flight: ThrowIn);
    check_for_touchdown(player: PlayerId) -> Flow<bool>;
    add_touchdown(scorer: PlayerId);
    kickoff_bounce_touchback(to: Square) -> Flow<bool>;
    change_phase(phase: Phase, sub_phase: Option<SubPhase>);
    half_over();
    end_drive(reason: DriveEnd, next: NextHalf);
    reset_drive_state();
    roll_ko_recovery();
    follow_up_push(attacker: PlayerId, target: Square);
    charge_blitz_block_square(attacker: PlayerId) -> Flow<bool>;
    force_block(blocker: PlayerId, target: PlayerId);
    ball_and_chain_collision(square: ChainSquare, target: PlayerId);
    resolve_block(pair: BlockPair, face: BlockFace);
    seat_set_up();
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub struct Marks {
    pub ball_and_chain: Option<ChainSquare>,
    pub crowd_rolled_for: Option<PlayerId>,
}

#[derive(Clone, Debug, Default)]
pub struct Library {
    pub book: Arc<SkillBook>,
    pub rosters: Record,
}

pub struct Rulebook {
    pub calls: &'static Calls,
    pub library: Arc<Library>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Voice {
    Telling,
    Showing,
    Silent,
}

#[derive(Clone)]
#[expect(
    clippy::struct_excessive_bools,
    reason = "each one is a separate fact in the saved match"
)]
pub struct Match {
    pub calls: &'static Calls,
    pub library: Arc<Library>,
    pub format: Format,
    pub is_format_named: bool,

    pub teams: Vec<Team>,
    pub players: Vec<Player>,

    pub phase: Phase,
    pub sub_phase: Option<SubPhase>,
    pub active_team: Option<TeamId>,
    pub turn: Turn,
    pub score: Table<TeamId, i32>,
    pub points: Option<Table<TeamId, i32>>,
    pub is_knockout: bool,
    pub pays_winnings: bool,
    pub is_competition: bool,
    pub weather: Weather,
    pub forecast: Option<Weather>,
    pub balls: Vec<BallSlot>,
    pub active: Option<Active>,
    pub stalling: Option<Vec<PlayerId>>,
    pub serious_knockouts: Option<Vec<PlayerId>>,
    pub drive_effects: Option<DriveEffects>,
    pub lost_ball: Option<LostBall>,
    pub bribes: Option<Table<TeamId, i32>>,
    pub weather_ready: Option<Vec<TeamId>>,
    pub team_rerolls_used: Option<Table<TeamId, i32>>,
    pub leader_rerolls: Option<LeaderRerolls>,
    pub veteran_rerolls_used: Option<Vec<PlayerId>>,
    pub bribery_rerolls_used: Option<Vec<TeamId>>,
    pub turn_usage: Option<TurnUsage>,
    pub raised_dead: Option<Table<TeamId, PlayerId>>,
    pub fan_factors: Option<Table<TeamId, i32>>,
    pub setup: Option<Setup>,
    pub inducements: Option<Inducements>,
    pub pregame: Option<Pregame>,
    pub match_inducements: Option<MatchInducements>,
    pub result: Option<MatchResult>,
    pub kick: Option<Kick>,
    pub first_kicking_team: Option<TeamId>,

    pub turns: TurnManagerState,
    pub stats: MatchStats,
    pub dice: Dice,
    pub marks: Marks,
    pub blocks: BlockState,
    pub notes: Notes,

    pub pending: Option<Pending>,
    pub held_follow_up: Option<Pending>,

    pub presentations: i32,
    pub voice: Voice,
    pub log: Vec<Event>,
    pub reel: Reel<Self>,
    pub faults: Vec<String>,
    pub resumed_at: usize,
    pub answers: Answers,
    pub work: Work,
}

macro_rules! with_optional_state {
    ($then:ident) => {
        $then! {
            points = "points", bribes = "bribes", weather_ready = "weatherReady", team_rerolls_used = "teamRerollsUsed",
            leader_rerolls = "leaderRerolls", veteran_rerolls_used = "veteranRerollsUsed",
            bribery_rerolls_used = "briberyRerollsUsed", drive_effects = "driveEffects", lost_ball = "lostBall",
            stalling = "stallingPlayerIds", serious_knockouts = "seriousKnockoutIds", turn_usage = "turnUsage",
            raised_dead = "raisedDead", fan_factors = "fanFactors", inducements = "inducements",
            pregame = "pregameInducements", match_inducements = "matchInducements", kick = "kick", result = "result"
        }
    };
}

pub(crate) use with_optional_state;

const FIRST_VERSION: i32 = 1;

fn no_stats(players: &[Player]) -> MatchStats {
    MatchStats {
        version: FIRST_VERSION,
        progression: false,
        applied: false,
        conceding_team: None,
        players: players
            .iter()
            .map(|player| PlayerMatchStats::empty(player.id, player.team))
            .collect(),
    }
}

impl Match {
    #[must_use]
    pub fn blank(
        rulebook: Rulebook,
        format: Format,
        (teams, players): (Vec<Team>, Vec<Player>),
    ) -> Self {
        Self {
            calls: rulebook.calls,
            library: rulebook.library,
            format,
            is_format_named: false,
            phase: Phase::SandboxIdle,
            sub_phase: None,
            active_team: None,
            turn: Turn::default(),
            score: teams.iter().map(|team| (team.id, 0)).collect(),
            points: None,
            is_knockout: false,
            pays_winnings: false,
            is_competition: false,
            weather: Weather::Nice,
            forecast: None,
            balls: Vec::from([BallSlot::default()]),
            active: None,
            stalling: None,
            serious_knockouts: None,
            drive_effects: None,
            lost_ball: None,
            bribes: None,
            weather_ready: None,
            team_rerolls_used: None,
            leader_rerolls: None,
            veteran_rerolls_used: None,
            bribery_rerolls_used: None,
            turn_usage: None,
            raised_dead: None,
            fan_factors: None,
            setup: None,
            inducements: None,
            pregame: None,
            match_inducements: None,
            result: None,
            kick: None,
            first_kicking_team: None,
            turns: TurnManagerState::default(),
            stats: no_stats(&players),
            dice: Dice::new(0),
            marks: Marks::default(),
            blocks: BlockState::default(),
            notes: Notes::default(),
            pending: None,
            held_follow_up: None,
            presentations: 0,
            voice: Voice::Telling,
            log: Vec::new(),
            reel: Reel::default(),
            faults: Vec::new(),
            resumed_at: 0,
            answers: Answers::default(),
            work: Work::default(),
            teams,
            players,
        }
    }

    pub(crate) fn freshen(&mut self, answers: Answers) {
        self.answers = answers;
        self.work = Work::default();
        self.reel = Reel::default();
        self.log.clear();
        self.resumed_at = 0;
    }

    #[must_use]
    pub fn names(&self) -> Names {
        Names {
            players: self
                .players
                .iter()
                .map(|player| Arc::clone(&player.card.key))
                .collect(),
            teams: self
                .teams
                .iter()
                .map(|team| Arc::clone(&team.card.key))
                .collect(),
            book: Arc::clone(&self.library.book),
        }
    }

    #[must_use]
    pub fn ball_square(&self, ball: BallId) -> Option<Square> {
        self.balls.get(usize::from(ball)).and_then(|slot| slot.at)
    }

    pub(crate) fn shoot(&mut self, said: Said) {
        if self.voice != Voice::Showing {
            return;
        }
        let log = mem::take(&mut self.log);
        let game = Rc::new(self.clone());
        self.log = log;
        self.reel.add(Shot { said, game });
    }

    pub fn next_presentation(&mut self, prefix: &str) -> String {
        self.presentations = self.presentations.saturating_add(1);
        let id = format!("{prefix}-{}", self.presentations);
        if self.voice == Voice::Showing {
            self.reel.presentation.clone_from(&id);
        }
        id
    }

    pub fn emit(&mut self, event: Event) -> Flow {
        (self.calls.observe)(self, &event)?;
        if self.voice == Voice::Showing {
            self.shoot(Said::Event(event.clone()));
        }
        if self.voice != Voice::Silent {
            self.log.push(event);
        }
        Ok(())
    }

    pub fn emit_status(&mut self, player: PlayerId) -> Flow {
        let seen = Box::new(self.player(player)?.clone());
        self.emit(Event::PlayerStatusChanged(seen))?;
        let Some(now) = self.players.get(player.place()) else {
            return Ok(());
        };
        let told = [self.log.last_mut(), self.reel.last_event()];
        for event in told.into_iter().flatten() {
            if let Event::PlayerStatusChanged(told) = event {
                (**told).clone_from(now);
            }
        }
        Ok(())
    }
}
