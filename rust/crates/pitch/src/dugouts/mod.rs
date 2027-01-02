mod carry;
mod detour;
mod dugout;
mod exits;
mod medic;
mod routes;
mod sideline;

pub(crate) use routes::{SidelineExit, pitch_entry_route, pitch_exit_route};
pub use sideline::Dugouts;

#[cfg(test)]
mod tests;
