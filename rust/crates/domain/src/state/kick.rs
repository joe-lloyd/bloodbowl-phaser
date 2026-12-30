use alloc::{string::String, vec::Vec};

use crate::{
    ids::{PlayerId, TeamId},
    square::Square,
    state::words::{Action, KickStage},
    table::Table,
    wire::{record, tagged, wire_words},
    words::words,
};

words!(KickoffEvent {
    GetTheRef = "Get the Ref", TimeOut = "Time-Out", AlertDefence = "Alert Defence", HighKick = "High Kick",
    CheeringFans = "Cheering Fans", BrilliantCoaching = "Brilliant Coaching", ChangingWeather = "Changing Weather",
    QuickSnap = "Quick Snap", Charge = "Charge!", DodgySnack = "Dodgy Snack", PitchInvasion = "Pitch Invasion",
    LooseMasonry = "Loose Masonry", Riot = "Riot", StrayPony = "Stray Pony", PotionPeddler = "Potion Peddler",
    Blitz = "Blitz!", ThrowABomb = "Throw a Bomb", Guards = "Guards!", HighTide = "High Tide", Rousted = "Rousted",
    LostBall = "Lost Ball", Samba = "Samba!", Jellyfish = "Jellyfish!?", SeagullAttack = "Seagull Attack",
    MonsterWave = "Monster Wave", FallingRoofTiles = "Falling Roof Tiles", GutterRiot = "Riot!",
    QuickAttack = "Quick Attack", RogueWashingLine = "Rogue Washing Line", RoundOnUs = "This Round Is on Us!",
    LooseDogs = "Loose Dogs", BlackMarketDealer = "Black Market Dealer", FuriousNeighbour = "Furious Neighbour",
    GuardsAreComing = "The Guards Are Coming!", TentacledTerror = "Tentacled Terror", SuddenStink = "Sudden Stink",
    Bats = "Bats!", GetReadyLads = "Get Ready, Lads!", StickySludge = "Sticky Sludge", FreshSewage = "'Fresh' Sewage",
    SwarmOfRats = "Swarm of Rats",
});

wire_words!(KickoffEvent);

record!(KickoffOutcome { event: KickoffEvent = "event", meaning: String = "meaning", per_team: Table<TeamId, Vec<String>> = "perTeam" });

record!(KickResolution {
    roll: i32 = "roll",
    event: KickoffEvent = "event",
    meaning: String = "meaning",
    outcome: KickoffOutcome = "outcome"
});

record!(KickAim { player: Option<PlayerId> = "playerId" as blank, x: i32 = "targetX", y: i32 = "targetY" });

record!(KickoffChoice {
    event: KickoffEvent = "event", team: TeamId = "teamId", selection_limit: i32 = "selectionLimit",
    selected: Vec<PlayerId> = "selectedPlayerIds", landing: Option<Square> = "landingSquare" as maybe,
});

record!(ActionPlay { actions: Vec<Action> = "actions" });

record!(OneSquarePlay {});

tagged!(KickoffPlay by "kind" { Actions(ActionPlay) = "actions", OneSquare(OneSquarePlay) = "one-square" });

record!(Resume {
    active_team: Option<TeamId> = "activeTeamId", team: Option<TeamId> = "teamId" as blank,
    turn_number: i32 = "turnNumber",
});

record!(KickoffTurn {
    event: KickoffEvent = "event", players: Vec<PlayerId> = "playerIds", selection_limit: i32 = "selectionLimit",
    play: KickoffPlay = "play", resume: Resume = "resume",
});

tagged!(KickStep by "stage" { Choose(KickoffChoice) = "choose", Play(KickoffTurn) = "play" });

record!(Rehearsal { event: KickoffEvent = "event", selection_limit: Option<i32> = "selectionLimit" as maybe });

record!(Kick {
    kicking_team: TeamId = "kickingTeamId", stage: KickStage = "stage", aim: Option<KickAim> = "aim",
    touchback: bool = "touchback", touchback_team: Option<TeamId> = "touchbackTeamId", scatter: i32 = "scatter",
    resolution: Option<KickResolution> = "resolution", step: Option<KickStep> = "step",
    rehearsal: Option<Rehearsal> = "rehearsal",
});

impl Kick {
    #[must_use]
    pub const fn new(kicking_team: TeamId, stage: KickStage) -> Self {
        Self {
            kicking_team,
            stage,
            aim: None,
            touchback: false,
            touchback_team: None,
            scatter: 0,
            resolution: None,
            step: None,
            rehearsal: None,
        }
    }

    const fn steps(&self) -> (Option<&KickoffChoice>, Option<&KickoffTurn>) {
        match &self.step {
            Some(KickStep::Choose(choice)) => (Some(choice), None),
            Some(KickStep::Play(turn)) => (None, Some(turn)),
            None => (None, None),
        }
    }

    #[must_use]
    pub const fn choice(&self) -> Option<&KickoffChoice> {
        self.steps().0
    }

    #[must_use]
    pub const fn turn(&self) -> Option<&KickoffTurn> {
        self.steps().1
    }
}
