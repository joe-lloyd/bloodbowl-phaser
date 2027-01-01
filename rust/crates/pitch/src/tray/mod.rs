mod body;
mod shape;
mod space;

use alloc::vec::Vec;

use body::Body;
use domain::dice::Dice;
use shape::Solid;

const ATTEMPTS: u8 = 40;

fn step(bodies: &mut [Body<'_>]) -> bool {
    for body in &mut *bodies {
        body.advance();
    }
    let mut group = &mut *bodies;
    while let Some((body, others)) = group.split_first_mut() {
        for other in &mut *others {
            body.collide(other);
        }
        group = others;
    }
    let mut quiet = true;
    for body in bodies {
        for _ in 0..4 {
            body.confine();
        }
        quiet &= body.rest();
    }
    quiet
}

fn attempt(shapes: &[Solid], count: u8, dice: &mut Dice) -> Option<Vec<f64>> {
    let mut bodies: Vec<_> = (0..count)
        .zip(shapes)
        .map(|(index, shape)| Body::launch(shape, (index, count), dice))
        .collect();
    let mut frames = Vec::with_capacity(shapes.len() * 960);
    for frame in 0..360 {
        step(&mut bodies);
        let quiet = step(&mut bodies);
        for body in &mut bodies {
            body.record(&mut frames);
        }
        if frame > 30 && quiet {
            for body in &bodies {
                frames.push(f64::from(body.face()?));
            }
            return Some(frames);
        }
    }
    None
}

#[must_use]
pub fn tumble(sides: &[u8], seed: u32) -> Option<Vec<f64>> {
    let count = u8::try_from(sides.len())
        .ok()
        .filter(|n| (1..=14).contains(n))?;
    let shapes: Vec<_> = sides
        .iter()
        .copied()
        .map(Solid::new)
        .collect::<Option<_>>()?;
    let mut dice = Dice::new(i64::from(seed));
    (0..ATTEMPTS).find_map(|_| attempt(&shapes, count, &mut dice))
}

#[cfg(test)]
mod tests;
