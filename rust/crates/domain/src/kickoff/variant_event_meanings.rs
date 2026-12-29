use crate::state::kick::KickoffEvent;

pub(crate) const FAN_FACTOR_REROLL_MEANING: &str =
    "D6 + Fan Factor per coach; the higher total gains a team re-roll for this drive. A tie gives nothing.";

pub(crate) static VARIANT_EVENT_MEANING: [(KickoffEvent, &str); 30] = [
    (
        KickoffEvent::LooseMasonry,
        "A random Wide Zone is hit by falling bricks: every player in it is Knocked Down and makes an unmodified Armour roll.",
    ),
    (
        KickoffEvent::Riot,
        "D6 per coach; the lower (or both on a tie) has D3 random players on the pitch Placed Prone and Stunned.",
    ),
    (
        KickoffEvent::StrayPony,
        "Every player on a Line of Scrimmage Dodges into the square behind them, pushing anyone there straight back. A failed Dodge is Knocked Down with +2 Armour. ST 5 or more skips the roll.",
    ),
    (
        KickoffEvent::PotionPeddler,
        "Each team gains one Magic Potion.",
    ),
    (
        KickoffEvent::Blitz,
        "The kicking coach may give up to D3+1 Open players a free Move; one may Blitz and one may Throw Team-mate. Ends if anyone goes down.",
    ),
    (
        KickoffEvent::ThrowABomb,
        "D6 + Fan Factor per coach; the lower team has a random player on the pitch hit by an accurate bomb. A tie is a dud.",
    ),
    (
        KickoffEvent::Guards,
        "The lowest MA player on each team takes a ST 3 block with no skills, pushed towards their own End Zone. A player Knocked Down is arrested for the rest of the game.",
    ),
    (
        KickoffEvent::HighTide,
        "A random Wide Zone floods for the drive. Players in it wade into Centre Field, and a kick landing in it is a touchback.",
    ),
    (
        KickoffEvent::Rousted,
        "On turn 5 for the receivers both markers go back one; with no receiving turn yet this half both go forward one; otherwise a D6: 1-3 forward, 4-6 back.",
    ),
    (
        KickoffEvent::LostBall,
        "D6: 1-3 a conch shell (-1 pick-up, catch and intercept); 4-6 a beach ball (-1 pass, +1 pick-up, catch and intercept). Lasts the game or until rolled again.",
    ),
    (
        KickoffEvent::Samba,
        "D6 + Cheerleaders per coach; the higher total gains a team re-roll for this drive. A tie gives nothing.",
    ),
    (
        KickoffEvent::Jellyfish,
        "D6 per coach; the lower (or both on a tie) has a random player on the pitch make an Injury roll.",
    ),
    (
        KickoffEvent::SeagullAttack,
        "For this drive Quick and Short passes are at -1, Long passes and Long Bombs at -2.",
    ),
    (
        KickoffEvent::MonsterWave,
        "Every player on the pitch is washed D3 squares in one random direction. Anyone washed off the pitch goes to the Reserves.",
    ),
    (
        KickoffEvent::FallingRoofTiles,
        "Every player in a random Wide Zone makes an Armour roll; a break means an Injury roll.",
    ),
    (
        KickoffEvent::GutterRiot,
        "Roll a D6 for every player on the pitch; on a 6 they are Placed Prone and Stunned.",
    ),
    (
        KickoffEvent::QuickAttack,
        "One kicking player may Block before the first turn.",
    ),
    (
        KickoffEvent::RogueWashingLine,
        "Each team has a random player on the pitch who cannot act in its next turn.",
    ),
    (
        KickoffEvent::RoundOnUs,
        "For this drive a player who is KO'd rolls a D6 and goes to the Reserves on 4+.",
    ),
    (
        KickoffEvent::LooseDogs,
        "For this drive no team re-rolls on pick-ups or Blocks.",
    ),
    (
        KickoffEvent::BlackMarketDealer,
        "Each team gains a free Lesser Magic Potion.",
    ),
    (
        KickoffEvent::FuriousNeighbour,
        "D6 + Fan Factor per coach; the lower (or both on a tie) has a random player on the pitch KO'd.",
    ),
    (
        KickoffEvent::GuardsAreComing,
        "Each team picks a random player on the pitch and rolls a D6; on 1-2 they are arrested for the game.",
    ),
    (
        KickoffEvent::TentacledTerror,
        "D6 per coach; the lower (or both on a tie) has a random player on the pitch become a Casualty.",
    ),
    (
        KickoffEvent::SuddenStink,
        "Every player on a Line of Scrimmage is pushed one square towards their own End Zone, pushing anyone behind them in turn.",
    ),
    (
        KickoffEvent::Bats,
        "D6 per coach; the lower (or both on a tie) has a random player on the pitch Placed Prone and Stunned.",
    ),
    (
        KickoffEvent::GetReadyLads,
        "Each Open receiving player may move one square.",
    ),
    (
        KickoffEvent::StickySludge,
        "For this drive pick-ups are at +1, but a ball carrier cannot Pass.",
    ),
    (
        KickoffEvent::FreshSewage,
        "Every player within 2 squares of a sewer pit is Placed Prone.",
    ),
    (
        KickoffEvent::SwarmOfRats,
        "For this drive a player who ends an activation next to a wall rolls a D6 and Falls Over on a 1.",
    ),
];
