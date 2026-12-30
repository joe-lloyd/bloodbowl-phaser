use alloc::{vec, vec::Vec};

use crate::{
    rules::pitch_squares::is_standable_square,
    square::Square,
    state::{player::Player, words::Status},
    variants::Format,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ReachableSquare {
    pub square: Square,
    pub cost: i32,
}

pub(crate) struct Grid<T> {
    cols: usize,
    cells: Vec<T>,
}

impl<T: Copy> Grid<T> {
    pub(crate) fn new(format: &Format, fill: T) -> Self {
        let size = |length: i8| usize::try_from(length).unwrap_or(0);
        let cols = size(format.layout.cols);
        Self {
            cols,
            cells: vec![fill; cols.saturating_mul(size(format.layout.rows))],
        }
    }

    fn place(&self, square: Square) -> Option<usize> {
        let column = usize::try_from(square.x)
            .ok()
            .filter(|column| *column < self.cols)?;
        Some(usize::try_from(square.y).ok()? * self.cols + column)
    }

    pub(crate) fn get(&self, square: Square) -> Option<T> {
        self.place(square)
            .and_then(|place| self.cells.get(place))
            .copied()
    }

    pub(crate) fn get_mut(&mut self, square: Square) -> Option<&mut T> {
        self.place(square)
            .and_then(|place| self.cells.get_mut(place))
    }

    pub(crate) fn set(&mut self, square: Square, value: T) {
        if let Some(cell) = self.get_mut(square) {
            *cell = value;
        }
    }
}

pub fn movement_neighbors(format: &Format, square: Square) -> impl Iterator<Item = Square> {
    square
        .around()
        .filter(|&neighbor| is_standable_square(format, neighbor))
}

#[must_use]
pub fn occupied_square(square: Square, players: &[&Player]) -> bool {
    players.iter().any(|player| player.at == Some(square))
}

#[must_use]
pub fn movement_tackle_zones(square: Square, opponents: &[&Player]) -> i32 {
    let has_zone = |player: &Player| {
        player.is(Status::Active) && player.at.is_some_and(|at| at.is_beside(square))
    };
    opponents
        .iter()
        .map(|player| i32::from(has_zone(player)))
        .sum()
}
