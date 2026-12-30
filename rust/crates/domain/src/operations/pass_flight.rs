use alloc::vec::Vec;

use crate::{
    events::{Event, PassApproach, PassAttempted},
    game::{Flow, Match},
    ids::PlayerId,
    json::Json,
    rules::pass_range::PassType,
    square::Square,
};

const PASS_SHOWN_MS: u32 = 6_000;
const NEAREST: f64 = 0.1;
const FURTHEST: f64 = 0.9;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct PassFlight {
    pub player: PlayerId,
    pub from: Square,
    pub to: Square,
    pub pass_type: PassType,
    pub accurate: bool,
    pub progress: Option<f64>,
}

impl PassFlight {
    fn projection(&self, square: Square) -> f64 {
        let (line, step) = (self.to.minus(self.from), square.minus(self.from));
        let along = step.column() * line.column() + step.row() * line.row();
        let length = (line.column() * line.column() + line.row() * line.row()).max(1);
        (f64::from(along) / f64::from(length)).clamp(NEAREST, FURTHEST)
    }

    fn shown_so_far(&self) -> Json {
        self.progress.map_or(Json::Whole(0), Json::Real)
    }

    pub fn approach(&mut self, m: &mut Match, square: Square) -> Flow {
        let until = self.projection(square);
        if self.progress.is_some_and(|progress| progress >= until) {
            return Ok(());
        }
        let approach = PassApproach::of(self.shown(m, (self.to, None)), Json::Real(until));
        self.progress = Some(until);
        m.wait_for_dice();
        m.emit(Event::PassApproach(approach))?;
        m.await_presentation(PASS_SHOWN_MS);
        Ok(())
    }

    fn shown(
        &self,
        m: &mut Match,
        (final_position, scatter_path): (Square, Option<Vec<Square>>),
    ) -> PassAttempted {
        PassAttempted {
            presentation_id: Some(m.next_presentation("pass")),
            progress: Some(self.shown_so_far()),
            player: self.player,
            from: self.from,
            to: self.to,
            pass_type: self.pass_type.word().into(),
            accurate: self.accurate,
            final_position,
            scatter_path,
        }
    }

    pub fn fly(
        &self,
        m: &mut Match,
        final_position: Square,
        scatter_path: Option<Vec<Square>>,
    ) -> Flow {
        let attempted = self.shown(m, (final_position, scatter_path));
        m.wait_for_dice();
        m.emit(Event::PassAttempted(attempted))?;
        m.await_presentation(PASS_SHOWN_MS);
        Ok(())
    }
}
