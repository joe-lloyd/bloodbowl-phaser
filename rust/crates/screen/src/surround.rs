use std::{cell::OnceCell, rc::Rc};

use js_sys::{Array, Reflect, WeakSet};
use pitch::{
    show::{Loupe, Panels, ScreenRect, Surround},
    stage::Size,
};
use wasm_bindgen::{JsCast as _, JsValue, closure::Closure};
use web_sys::{
    Document, DomRect, Element, Event, HtmlCanvasElement, HtmlElement, MutationObserver,
    MutationObserverInit, NodeList, ResizeObserver,
};

use crate::listener::Listener;

const PANELS: &str = "data-hud-panels";
const FRAME: &str = "data-hud-frame";
const RESERVED: &str = "reserved";
const HIDDEN: &str = "aria-hidden";
const TOP: &str = "top";
const RING_PX: f64 = 3.0;
const RING: &str = "position:absolute;pointer-events:none;box-sizing:border-box;\
    border:3px solid #e8c25a;border-radius:12px;box-shadow:0 6px 18px rgba(0,0,0,.55)";

type Heard = Closure<dyn FnMut()>;

struct Watch {
    sizes: ResizeObserver,
    curtains: MutationObserver,
    known: WeakSet,
    _heard: Heard,
    _moved: Listener,
}

struct Board {
    corner: (f64, f64),
    scale: (f64, f64),
    size: Size,
}

pub struct Hud {
    document: Document,
    canvas: HtmlCanvasElement,
    watch: Watch,
    ring: OnceCell<HtmlElement>,
}

fn elements(list: &NodeList) -> impl Iterator<Item = Element> {
    (0..list.length()).filter_map(|index| list.get(index)?.dyn_into().ok())
}

fn children(element: &Element) -> Vec<Element> {
    let list = element.children();
    (0..list.length())
        .filter_map(|index| list.item(index))
        .collect()
}

fn is_frame(event: &Event) -> bool {
    let target = event.target();
    let element = target.and_then(|target| target.dyn_into::<Element>().ok());
    let frame = element.map(|element| element.closest(&format!("[{FRAME}]")));
    matches!(frame, Some(Ok(Some(_))))
}

fn shown(element: &Element) -> Option<DomRect> {
    let shape = element.get_bounding_client_rect();
    (shape.width() > 0.0 && shape.height() > 0.0).then_some(shape)
}

impl Watch {
    fn new(document: &Document, on_change: Rc<dyn Fn()>) -> Result<Self, JsValue> {
        let changed = Rc::clone(&on_change);
        let heard: Heard = Closure::new(move || changed());
        let call = heard.as_ref().unchecked_ref();
        Ok(Self {
            sizes: ResizeObserver::new(call)?,
            curtains: MutationObserver::new(call)?,
            known: WeakSet::new(),
            _moved: Listener::new(document, "transitionend", move |event| {
                if is_frame(&event) {
                    on_change();
                }
            })?,
            _heard: heard,
        })
    }

    fn notice(&self, element: &Element) {
        if self.known.has(element) {
            return;
        }
        self.known.add(element);
        self.sizes.observe(element);
        if element.has_attribute(FRAME) {
            let options = MutationObserverInit::new();
            options.set_attributes(true);
            options.set_attribute_filter(&Array::of1(&HIDDEN.into()));
            let watched = self.curtains.observe_with_options(element, &options);
            debug_assert!(watched.is_ok(), "The browser watches an attribute");
        }
    }
}

impl Drop for Watch {
    fn drop(&mut self) {
        self.sizes.disconnect();
        self.curtains.disconnect();
    }
}

impl Board {
    fn rect(&self, shape: &DomRect) -> ScreenRect {
        let ((left, top), (across, down)) = (self.corner, self.scale);
        ScreenRect {
            left: (shape.left() - left) * across,
            top: (shape.top() - top) * down,
            right: (shape.right() - left) * across,
            bottom: (shape.bottom() - top) * down,
        }
    }

    fn edge(&self, edge: &Element) -> Option<ScreenRect> {
        if edge
            .get_attribute(HIDDEN)
            .is_some_and(|told| told == "true")
        {
            return None;
        }
        let rect = self.rect(&shown(edge)?);
        let is_top = edge.get_attribute(FRAME).is_some_and(|side| side == TOP);
        Some(ScreenRect {
            left: 0.0,
            top: if is_top { 0.0 } else { rect.top },
            right: self.size.width,
            bottom: if is_top {
                rect.bottom
            } else {
                self.size.height
            },
        })
    }
}

impl Hud {
    pub fn new(canvas: &HtmlCanvasElement, on_change: Rc<dyn Fn()>) -> Result<Self, JsValue> {
        let document = web_sys::window()
            .and_then(|window| window.document())
            .ok_or_else(|| JsValue::from_str("This is not a page"))?;
        Ok(Self {
            watch: Watch::new(&document, on_change)?,
            document,
            canvas: canvas.clone(),
            ring: OnceCell::new(),
        })
    }

    fn all(&self, attribute: &str) -> Vec<Element> {
        let list = self.document.query_selector_all(&format!("[{attribute}]"));
        list.map_or_default(|list| elements(&list).collect())
    }

    fn board(&self, size: Size) -> Option<Board> {
        let shape = shown(&self.canvas)?;
        Some(Board {
            corner: (shape.left(), shape.top()),
            scale: (size.width / shape.width(), size.height / shape.height()),
            size,
        })
    }

    fn ring(&self) -> Option<&HtmlElement> {
        if let Some(ring) = self.ring.get() {
            return Some(ring);
        }
        let ring = self.document.create_element("div").ok()?;
        ring.set_attribute("data-testid", "route-loupe").ok()?;
        ring.set_attribute("style", RING).ok()?;
        self.canvas.parent_element()?.append_child(&ring).ok()?;
        let ring: HtmlElement = ring.dyn_into().ok()?;
        Some(self.ring.get_or_init(|| ring))
    }
}

fn place_ring(ring: &HtmlElement, loupe: Option<Loupe>) -> Result<(), JsValue> {
    let style = ring.style();
    let Some(Loupe { corner, size }) = loupe else {
        return style.set_property("display", "none");
    };
    let length = format!("{}px", size + 2.0 * RING_PX);
    style.set_property("display", "block")?;
    style.set_property("width", &length)?;
    style.set_property("height", &length)?;
    style.set_property("left", &format!("{}px", corner.x - RING_PX))?;
    style.set_property("top", &format!("{}px", corner.y - RING_PX))
}

impl Surround for Hud {
    fn panels(&self, board: Size, panels: Panels) -> Option<Vec<ScreenRect>> {
        let (stacks, edges) = (self.all(PANELS), self.all(FRAME));
        for stack in stacks.iter().chain(&edges) {
            self.watch.notice(stack);
            for child in children(stack) {
                self.watch.notice(&child);
            }
        }
        let board = self.board(board)?;
        if stacks.is_empty() && edges.is_empty() {
            return None;
        }
        let is_whole = |stack: &Element| {
            panels == Panels::Reserved
                && stack
                    .get_attribute(PANELS)
                    .is_some_and(|told| told == RESERVED)
        };
        let blocks = stacks.iter().flat_map(|stack| {
            if is_whole(stack) {
                vec![stack.clone()]
            } else {
                children(stack)
            }
        });
        let blocks = blocks.filter_map(|block| Some(board.rect(&shown(&block)?)));
        let edges = edges.iter().filter_map(|edge| board.edge(edge));
        Some(blocks.chain(edges).collect())
    }

    fn buzz(&self, ms: u32) {
        let navigator = web_sys::window().map(|window| window.navigator());
        let can_buzz = |navigator: &web_sys::Navigator| {
            Reflect::has(navigator, &"vibrate".into()).unwrap_or(false)
        };
        if let Some(navigator) = navigator.filter(can_buzz) {
            navigator.vibrate_with_duration(ms);
        }
    }

    fn frame_loupe(&self, loupe: Option<Loupe>) {
        if loupe.is_none() && self.ring.get().is_none() {
            return;
        }
        let placed = self.ring().map(|ring| place_ring(ring, loupe));
        debug_assert!(placed.is_none_or(|placed| placed.is_ok()), "The ring moves");
    }
}

impl Drop for Hud {
    fn drop(&mut self) {
        if let Some(ring) = self.ring.get() {
            ring.remove();
        }
    }
}
