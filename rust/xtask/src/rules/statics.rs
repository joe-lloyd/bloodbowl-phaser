use proc_macro2::TokenTree;
use syn::{
    ItemStatic, Visibility,
    visit::{self, Visit},
};

use super::report::Report;
use crate::{finding::Finding, source::SourceFile};

const SHARED_STATE: [&str; 7] = [
    "Cell", "LazyLock", "Mutex", "OnceCell", "OnceLock", "RefCell", "RwLock",
];

struct Statics<'a>(Report<'a>);

fn names_shared_state(tree: &TokenTree) -> bool {
    match tree {
        TokenTree::Ident(ident) => {
            let name = ident.to_string();
            name.starts_with("Atomic") || SHARED_STATE.contains(&name.as_str())
        }
        TokenTree::Group(group) => group
            .stream()
            .into_iter()
            .any(|inner| names_shared_state(&inner)),
        TokenTree::Punct(_) | TokenTree::Literal(_) => false,
    }
}

impl<'ast> Visit<'ast> for Statics<'_> {
    fn visit_item_static(&mut self, item: &'ast ItemStatic) {
        let text = &self.0.file.text;
        let kind = syn::spanned::Spanned::span(item.ty.as_ref()).byte_range();
        let tokens = text
            .get(kind)
            .and_then(|kind| kind.parse::<proc_macro2::TokenStream>().ok());
        let is_shared =
            tokens.is_some_and(|tokens| tokens.into_iter().any(|tree| names_shared_state(&tree)));
        if is_shared && !matches!(item.vis, Visibility::Inherited) {
            self.0.add(
                item.ident.span().start().line,
                "no-mutable-exports",
                format!(
                    "{} is state that other modules can change. Pass it as a value.",
                    item.ident
                ),
            );
        }
        visit::visit_item_static(self, item);
    }
}

pub(crate) fn findings(file: &SourceFile) -> Vec<Finding> {
    let mut statics = Statics(Report::new(file));
    statics.visit_file(&file.syntax);
    statics.0.found
}
