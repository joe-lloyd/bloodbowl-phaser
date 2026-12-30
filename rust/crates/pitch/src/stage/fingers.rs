use alloc::{collections::BTreeMap, vec::Vec};

use super::{
    cameras::{Cameras, SCREEN, WORLD},
    geometry::{Matrix, Point, Rect},
    nodes::{Body, HitArea, Node, Nodes},
};

const MAIN_BUTTON: u16 = 1;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Press {
    Down,
    Move,
    Up,
    Wheel(Point),
    Leave,
}

#[derive(Clone, Copy, Debug)]
pub struct PointerInput {
    pub id: u32,
    pub press: Press,
    pub at: Point,
    pub buttons: u16,
    pub is_touch: bool,
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Pointer {
    pub id: u32,
    pub at: Point,
    pub previous: Point,
    pub world: Point,
    pub buttons: u16,
    pub is_down: bool,
    pub is_touch: bool,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum ContactKind {
    Over,
    Out,
    Down,
    Move,
    Up,
    Wheel(Point),
    Leave,
    DragStart,
    Drag(Point),
    DragEnd,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Contact {
    pub kind: ContactKind,
    pub node: Option<Node>,
    pub pointer: Pointer,
}

#[derive(Clone, Copy)]
pub(super) struct Field<'a> {
    pub(super) nodes: &'a Nodes,
    pub(super) cameras: &'a Cameras,
}

struct Above {
    matrix: Matrix,
    scroll_factor: f64,
}

struct Aim {
    at: Point,
    scroll: Point,
}

#[derive(Clone, Copy)]
struct Drag {
    node: Node,
    grip: Point,
}

#[derive(Default)]
struct Finger {
    pointer: Pointer,
    over: Option<Node>,
    drag: Option<Drag>,
}

#[derive(Default)]
pub(super) struct Fingers(BTreeMap<u32, Finger>);

fn is_in_diamond(rect: Rect, at: Point) -> bool {
    let across = (at.x - rect.x) / rect.width - 0.5;
    let down = (at.y - rect.y) / rect.height - 0.5;
    across.abs() + down.abs() <= 0.5
}

fn is_hit(body: &Body, at: Point) -> bool {
    let anchor = body.anchor();
    match body.hit_area {
        None => false,
        Some(HitArea::Whole) => {
            Rect::new(Point::new(-anchor.x, -anchor.y), body.size()).contains(at)
        }
        Some(HitArea::Rect(rect)) => rect.contains(at),
        Some(HitArea::Diamond(rect)) => is_in_diamond(rect, at),
    }
}

impl Field<'_> {
    pub(super) fn hit(&self, at: Point) -> Option<Node> {
        [SCREEN, WORLD].into_iter().find_map(|index| {
            let eye = self.cameras.get(index).filter(|eye| eye.is_visible)?;
            let aim = Aim {
                at: eye.world_point(at),
                scroll: eye.scroll,
            };
            let top = Above {
                matrix: Matrix::IDENTITY,
                scroll_factor: 1.0,
            };
            self.topmost(eye.root, &aim, &top)
        })
    }

    fn topmost(&self, node: Node, aim: &Aim, above: &Above) -> Option<Node> {
        let body = self.nodes.get(node).filter(|body| body.is_drawn())?;
        let inside = Above {
            matrix: above.matrix.times(&body.matrix()),
            scroll_factor: above.scroll_factor * body.scroll_factor,
        };
        let mut children = body.children.iter().rev();
        let child = children.find_map(|child| self.topmost(*child, aim, &inside));
        child.or_else(|| {
            let moved = inside.scroll_factor - 1.0;
            let at = Point::new(
                aim.at.x + aim.scroll.x * moved,
                aim.at.y + aim.scroll.y * moved,
            );
            is_hit(body, inside.matrix.undo(at)).then_some(node)
        })
    }

    fn world_point(&self, at: Point) -> Point {
        self.cameras
            .get(WORLD)
            .map_or(at, |eye| eye.world_point(at))
    }

    fn beside(&self, node: Node, at: Point) -> Point {
        let mut chain = Vec::new();
        let mut above = self.nodes.get(node).and_then(|body| body.parent);
        while let Some(body) = above.and_then(|node| self.nodes.get(node)) {
            chain.push(body.matrix());
            above = body.parent;
        }
        chain.iter().rev().fold(at, |at, matrix| matrix.undo(at))
    }

    fn grip(&self, node: Node, at: Point) -> Option<Drag> {
        let body = self.nodes.get(node).filter(|body| body.is_draggable)?;
        let held = self.beside(node, at);
        Some(Drag {
            node,
            grip: Point::new(held.x - body.at.x, held.y - body.at.y),
        })
    }

    fn is_alive(&self, node: Node) -> bool {
        self.nodes.get(node).is_some()
    }
}

impl Finger {
    fn take(&mut self, input: &PointerInput, field: Field<'_>) {
        let was_down = self.pointer.is_down;
        self.pointer = Pointer {
            id: input.id,
            at: input.at,
            previous: self.pointer.at,
            world: field.world_point(input.at),
            buttons: input.buttons,
            is_down: match input.press {
                Press::Down => true,
                Press::Up => input.buttons != 0,
                Press::Move | Press::Wheel(_) | Press::Leave => was_down,
            },
            is_touch: input.is_touch,
        };
    }

    fn drag(&mut self, input: &PointerInput, field: Field<'_>) -> Option<(ContactKind, Node)> {
        let hit = field.hit(input.at);
        match input.press {
            Press::Down if self.drag.is_none() && input.buttons & MAIN_BUTTON != 0 => {
                self.drag = field.grip(hit?, self.pointer.world);
                self.drag.map(|drag| (ContactKind::DragStart, drag.node))
            }
            Press::Move => self.drag.map(|Drag { node, grip }| {
                let held = field.beside(node, self.pointer.world);
                let to = Point::new(held.x - grip.x, held.y - grip.y);
                (ContactKind::Drag(to), node)
            }),
            Press::Up => self
                .drag
                .take()
                .map(|drag| (ContactKind::DragEnd, drag.node)),
            Press::Down | Press::Wheel(_) | Press::Leave => None,
        }
    }

    fn change_over(&mut self, hit: Option<Node>) -> [Option<(ContactKind, Node)>; 2] {
        let is_dragged = self.drag.is_some_and(|drag| Some(drag.node) == self.over);
        if hit == self.over || is_dragged {
            return [None, None];
        }
        let out = self.over.take().map(|node| (ContactKind::Out, node));
        self.over = hit;
        [out, hit.map(|node| (ContactKind::Over, node))]
    }
}

const fn kind_of(press: Press) -> ContactKind {
    match press {
        Press::Down => ContactKind::Down,
        Press::Move => ContactKind::Move,
        Press::Up => ContactKind::Up,
        Press::Wheel(turn) => ContactKind::Wheel(turn),
        Press::Leave => ContactKind::Leave,
    }
}

impl Fingers {
    pub(super) fn press(&mut self, input: &PointerInput, field: Field<'_>) -> Vec<Contact> {
        let finger = self.0.entry(input.id).or_default();
        finger.take(input, field);
        let hit = field.hit(input.at).filter(|_| input.press != Press::Leave);
        let dragged = finger.drag(input, field);
        let over = match input.press {
            Press::Down | Press::Move => finger.change_over(hit),
            Press::Up => finger.change_over(hit.filter(|_| !input.is_touch)),
            Press::Wheel(_) | Press::Leave => [None, None],
        };
        let kind = kind_of(input.press);
        let pointer = finger.pointer;
        let contact = |(kind, node): (ContactKind, Node)| Contact {
            kind,
            node: Some(node),
            pointer,
        };
        dragged
            .into_iter()
            .chain(hit.map(|node| (kind, node)))
            .filter(|(_, node)| field.is_alive(*node))
            .map(contact)
            .chain([Contact {
                kind,
                node: None,
                pointer,
            }])
            .chain(
                over.into_iter()
                    .flatten()
                    .filter(|(_, node)| field.is_alive(*node))
                    .map(contact),
            )
            .collect()
    }
}
