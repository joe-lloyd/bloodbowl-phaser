use super::{
    Solid,
    space::{Rotation, Vector},
    tumble,
};

fn check_throw(sides: &[u8], seed: u32) -> Result<(), &'static str> {
    let path = tumble(sides, seed).ok_or("dice did not settle")?;
    let (frames, faces) = path.split_at(path.len() - sides.len());
    let stride = 8 * sides.len();
    assert_eq!(frames.len() % stride, 0);
    assert!((31..=360).contains(&(frames.len() / stride)));
    check_motion(frames);
    let last = frames.rchunks_exact(stride).next().ok_or("no frames")?;
    for ((&side, &up), sample) in sides.iter().zip(faces).zip(last.as_chunks::<8>().0) {
        let &[_, _, _, qx, qy, qz, qw, _] = sample;
        let rotation = Rotation::new(Vector(qx, qy, qz), qw);
        let shape = Solid::new(side).ok_or("bad die")?;
        assert_eq!(shape.face(rotation).map(f64::from), Some(up));
    }
    Ok(())
}

fn check_motion(frames: &[f64]) {
    let mut heard = false;
    for sample in frames.as_chunks::<8>().0 {
        let &[x, y, z, qx, qy, qz, qw, strength] = sample;
        assert!(x.abs() <= 4.0 && y > 0.0 && z.abs() <= 2.2);
        assert!((qx * qx + qy * qy + qz * qz + qw * qw - 1.0).abs() < 1e-8);
        assert!((0.0..=1.0).contains(&strength));
        heard |= strength > 0.0;
    }
    assert!(heard);
}

#[test]
fn every_kind_and_a_mixed_tray_land_on_a_readable_face() {
    for sides in [
        &[6][..],
        &[8],
        &[16],
        &[6, 6, 6],
        &[6, 8, 16],
        &[6; 14],
        &[16; 12],
    ] {
        for seed in 0..24 {
            assert_eq!(check_throw(sides, seed), Ok(()));
        }
    }
}

#[test]
fn invalid_dice_are_rejected_and_visual_seeds_are_repeatable() {
    assert_eq!(tumble(&[], 3), None);
    assert_eq!(tumble(&[3], 3), None);
    let first = tumble(&[6, 8], 9);
    assert!(first.is_some());
    assert_eq!(first, tumble(&[6, 8], 9));
}
