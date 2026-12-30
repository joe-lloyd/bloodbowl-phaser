use domain::{square::Square, variants::Format};

use super::{BRAWL_MS, ELF, GANG, GOBLIN, ORC, Side, Spot};

fn edge((x, y): (i8, i8), (a, b): (i8, i8)) -> Side {
    Side::of(
        Format::of(None, None).layout,
        Square::new(x, y),
        Square::new(a, b),
    )
}

#[test]
fn the_elf_shoves_toward_midfield_and_the_goblin_kicks_back_toward_the_pitch() {
    for (side, expected) in [
        (
            edge((4, 0), (5, -1)),
            ["block/e/7", "punch/w/3", "kick/s/3"],
        ),
        (
            edge((15, 10), (15, 11)),
            ["block/w/7", "punch/e/3", "kick/n/3"],
        ),
        (
            edge((0, 2), (-1, 3)),
            ["block/s/7", "punch/n/3", "kick/e/3"],
        ),
        (
            edge((19, 9), (20, 9)),
            ["block/n/7", "punch/s/3", "kick/w/3"],
        ),
    ] {
        let frames = GANG.map(|thug| thug.pose(side, thug.hits).unwrap().frame);
        assert_eq!(frames, expected);
    }
}

#[test]
fn each_hit_lands_at_full_reach_before_the_gang_runs_home() {
    let side = edge((4, 0), (4, -1));
    assert!(GOBLIN.pose(side, 1179.0).is_none());
    for (thug, when, spot) in [
        (&ELF, 680.0, Spot::new(-0.55, 0.15)),
        (&ORC, 1240.0, Spot::new(1.45, 0.15)),
        (&GOBLIN, 2020.0, Spot::new(0.25, 0.02)),
    ] {
        let hit = thug.pose(side, when).unwrap();
        let target = side.at(spot);
        assert!((hit.at.x - target.x).abs() < 1e-8);
        assert!((hit.at.y - target.y).abs() < 1e-8);
        let home = thug.pose(side, BRAWL_MS).unwrap();
        assert!(home.alpha.abs() <= f64::EPSILON);
        assert!(home.frame.starts_with("run/n/"));
    }
}
