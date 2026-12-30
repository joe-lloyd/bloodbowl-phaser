use core::cell::RefCell;

use alloc::vec::Vec;

use crate::stage::{Node, Stage};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Layer {
    Highlight,
    BiteTarget,
    SetupZone,
    TackleZone,
    RangeOverlay,
    SprintRisk,
    DodgeRisk,
    PathDot,
    PathLine,
    PathRollLabel,
    AssistRing,
    HoverCursor,
    PassZone,
    PassLine,
    PassIntercept,
    PassRangeLabel,
    InterceptRollLabel,
    HandoffTarget,
}

#[derive(Default)]
pub(super) struct Layers(RefCell<Vec<(Layer, Node)>>);

impl Layers {
    pub(super) fn add(&self, layer: Layer, node: Node) {
        self.0.borrow_mut().push((layer, node));
    }

    pub(super) fn clear(&self, stage: &Stage, layer: Layer) {
        let gone: Vec<(Layer, Node)> = self
            .0
            .borrow_mut()
            .extract_if(.., |(known, _)| *known == layer)
            .collect();
        for (_, node) in gone {
            stage.kill_tweens_of(node);
            stage.destroy(node);
        }
    }

    pub(super) fn nodes(&self, layer: Layer) -> Vec<Node> {
        let layers = self.0.borrow();
        let same = layers.iter().filter(|(known, _)| *known == layer);
        same.map(|(_, node)| *node).collect()
    }
}
