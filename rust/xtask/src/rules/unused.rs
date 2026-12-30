use std::{collections::BTreeMap, path::PathBuf};

use proc_macro2::{TokenStream, TokenTree};
use syn::{
    Attribute, Ident, ImplItemFn, Item, ItemImpl, ItemMod, ItemUse, Macro, Visibility,
    visit::{self, Visit},
};

use crate::{finding::Finding, source::SourceFile};

struct Export {
    path: PathBuf,
    line: usize,
}

#[derive(Default)]
struct Names {
    path: PathBuf,
    is_for_the_page: bool,
    exports: BTreeMap<String, Vec<Export>>,
    uses: BTreeMap<String, usize>,
}

pub(super) fn is_only_for_checks(attributes: &[Attribute]) -> bool {
    attributes.iter().any(|attribute| {
        attribute.path().is_ident("cfg")
            && attribute
                .parse_args::<syn::Path>()
                .is_ok_and(|name| name.is_ident("test") || name.is_ident("kani"))
    })
}

#[expect(
    clippy::wildcard_enum_match_arm,
    reason = "syn can add items in any release"
)]
fn exported(item: &Item) -> Option<(&Visibility, &Ident)> {
    match item {
        Item::Const(item) => Some((&item.vis, &item.ident)),
        Item::Enum(item) => Some((&item.vis, &item.ident)),
        Item::Fn(item) => Some((&item.vis, &item.sig.ident)),
        Item::Static(item) => Some((&item.vis, &item.ident)),
        Item::Struct(item) => Some((&item.vis, &item.ident)),
        Item::Trait(item) => Some((&item.vis, &item.ident)),
        Item::Type(item) => Some((&item.vis, &item.ident)),
        _ => None,
    }
}

impl Names {
    fn used(&mut self, name: String) {
        let count = self.uses.entry(name).or_default();
        *count = count.saturating_add(1);
    }

    fn export(&mut self, visibility: &Visibility, ident: &Ident) {
        if matches!(visibility, Visibility::Public(_)) {
            self.exports
                .entry(ident.to_string())
                .or_default()
                .push(Export {
                    path: self.path.clone(),
                    line: ident.span().start().line,
                });
        }
    }

    fn tokens(&mut self, tokens: TokenStream) {
        for tree in tokens {
            match tree {
                TokenTree::Ident(ident) => self.used(ident.to_string()),
                TokenTree::Group(group) => self.tokens(group.stream()),
                TokenTree::Punct(_) | TokenTree::Literal(_) => {}
            }
        }
    }
}

impl<'ast> Visit<'ast> for Names {
    fn visit_item(&mut self, item: &'ast Item) {
        if let Some((visibility, ident)) = exported(item) {
            self.export(visibility, ident);
        }
        visit::visit_item(self, item);
    }

    fn visit_item_mod(&mut self, item: &'ast ItemMod) {
        if !is_only_for_checks(&item.attrs) {
            visit::visit_item_mod(self, item);
        }
    }

    fn visit_item_use(&mut self, _item: &'ast ItemUse) {}

    fn visit_item_impl(&mut self, block: &'ast ItemImpl) {
        self.is_for_the_page = block
            .attrs
            .iter()
            .any(|attribute| attribute.path().is_ident("wasm_bindgen"));
        for item in &block.items {
            self.visit_impl_item(item);
        }
        self.is_for_the_page = false;
    }

    fn visit_impl_item_fn(&mut self, method: &'ast ImplItemFn) {
        if !self.is_for_the_page {
            self.export(&method.vis, &method.sig.ident);
        }
        visit::visit_impl_item_fn(self, method);
    }

    fn visit_ident(&mut self, ident: &'ast Ident) {
        self.used(ident.to_string());
    }

    fn visit_macro(&mut self, call: &'ast Macro) {
        self.tokens(call.tokens.clone());
        visit::visit_macro(self, call);
    }
}

pub(crate) fn findings(files: &[SourceFile]) -> Vec<Finding> {
    let mut names = Names::default();
    for file in files {
        names.path.clone_from(&file.path);
        names.visit_file(&file.syntax);
    }
    let Names { exports, uses, .. } = names;
    exports
        .into_iter()
        .filter(|(name, places)| uses.get(name).is_none_or(|count| *count <= places.len()))
        .flat_map(|(name, places)| {
            places.into_iter().map(move |place| Finding {
                path: place.path,
                line: place.line,
                rule: "no-unused-pub",
                message: format!("Nothing outside the tests uses {name}. Delete it."),
            })
        })
        .collect()
}
