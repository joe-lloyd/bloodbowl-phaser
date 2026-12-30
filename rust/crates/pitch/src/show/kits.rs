use alloc::vec::Vec;

use domain::{game::Match, json::Json, state::team::Team};

const CLASH: f64 = 140.0;
const CHANGE_SHIRTS: [u32; 4] = [0x00ff_ffff, 0x001e_3a5f, 0x00d6_b25e, 0x0000_0000];

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Kit {
    pub primary: u32,
    pub secondary: u32,
}

fn channels(color: u32) -> [f64; 3] {
    let [_, red, green, blue] = color.to_be_bytes();
    [red, green, blue].map(f64::from)
}

fn are_apart(shirt: u32, from: u32) -> bool {
    let ([r1, g1, b1], [r2, g2, b2]) = (channels(shirt), channels(from));
    let red_mean = f64::midpoint(r1, r2);
    let red = (2.0 + red_mean / 256.0) * (r1 - r2) * (r1 - r2);
    let green = 4.0 * (g1 - g2) * (g1 - g2);
    let blue = (2.0 + (255.0 - red_mean) / 256.0) * (b1 - b2) * (b1 - b2);
    red + green + blue >= CLASH * CLASH
}

fn kit_against(kit: Kit, earlier: &[Kit]) -> Kit {
    if earlier
        .iter()
        .all(|other| are_apart(kit.primary, other.primary))
    {
        return kit;
    }
    let is_free = |shirt: &u32| {
        earlier
            .iter()
            .all(|other| are_apart(*shirt, other.primary) && are_apart(*shirt, other.secondary))
    };
    let shirt = [kit.secondary]
        .into_iter()
        .chain(CHANGE_SHIRTS)
        .find(is_free);
    shirt.map_or(kit, |shirt| Kit {
        primary: shirt,
        secondary: kit.primary,
    })
}

fn colors_of(team: &Team) -> Kit {
    let color = |key| {
        let colors = team.rest.get("colors")?;
        u32::try_from(colors.get(key).and_then(Json::whole)?).ok()
    };
    Kit {
        primary: color("primary").unwrap_or_default(),
        secondary: color("secondary").unwrap_or_default(),
    }
}

pub(super) fn match_kits(game: &Match) -> Vec<Kit> {
    let mut kits = Vec::new();
    for team in &game.teams {
        kits.push(kit_against(colors_of(team), &kits));
    }
    kits
}
