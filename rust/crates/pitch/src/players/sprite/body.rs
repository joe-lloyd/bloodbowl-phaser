use crate::stage::{Node, TextureId};

pub(super) enum Body {
    Token(Node),
    Picture(Node, TextureId),
}
