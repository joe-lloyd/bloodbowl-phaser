use core::cell::RefCell;

use alloc::vec::Vec;

use crate::stage::{Node, Stage};

domain::words!(Layer {
    Highlight = "highlight",
    BiteTarget = "bite_target",
    SetupZone = "setup_zone",
    TackleZone = "tackle_zone",
    RangeOverlay = "range_overlay",
    SprintRisk = "sprint_risk",
    DodgeRisk = "dodge_risk",
    PathDot = "path_dot",
    PathLine = "path_line",
    PathRollLabel = "path_roll_label",
    AssistRing = "assist_ring",
    HoverCursor = "hover_cursor",
    PassZone = "pass_zone",
    PassLine = "pass_line",
    PassIntercept = "pass_intercept",
    PassRangeLabel = "pass_range_label",
    InterceptRollLabel = "intercept_roll_label",
    HandoffTarget = "handoff_target",
});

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

    pub(super) fn names(&self) -> Vec<&'static str> {
        self.0
            .borrow()
            .iter()
            .map(|(layer, _)| layer.word())
            .collect()
    }

    pub(super) fn nodes(&self, layer: Layer) -> Vec<Node> {
        let layers = self.0.borrow();
        let same = layers.iter().filter(|(known, _)| *known == layer);
        same.map(|(_, node)| *node).collect()
    }
}
