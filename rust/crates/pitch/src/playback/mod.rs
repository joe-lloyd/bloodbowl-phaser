mod audience;
pub(crate) use audience::when_finished;
mod clock;
mod dice;
mod exits;
mod gate;
mod moments;
mod player;
mod race;

pub use audience::{Audience, Drawing};
pub use clock::Clock;
pub use dice::DiceWatch;
pub use player::{Pace, Playback, Sprites};
pub use race::{Winner, race};

#[cfg(test)]
mod tests;
