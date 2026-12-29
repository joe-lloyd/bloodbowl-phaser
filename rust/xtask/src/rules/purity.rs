use syn::{
    Ident, ItemExternCrate, ItemUse, Macro, Path, UseTree,
    spanned::Spanned as _,
    visit::{self, Visit},
};

use super::report::Report;
use crate::{contract::Contract, finding::Finding, source::SourceFile};

const BOUNDARY: &str = "boundary";
const OUTSIDE_WORLD: [&[&str]; 5] = [
    &["std", "env"],
    &["std", "fs"],
    &["std", "io", "stdin"],
    &["std", "net"],
    &["std", "process", "Command"],
];

struct Purity<'a> {
    report: Report<'a>,
    is_boundary: bool,
}

impl Purity<'_> {
    fn add(&mut self, line: usize, message: &str) {
        self.report.add(line, "layers", message.to_owned());
    }

    fn check(&mut self, names: &[String], line: usize) {
        let is_whole_std = names.len() == 1 && names.first().is_some_and(|name| name == "std");
        let reaches_out = OUTSIDE_WORLD.iter().any(|banned| {
            names.len() >= banned.len()
                && names.iter().zip(*banned).all(|(name, other)| name == other)
        });
        if !self.is_boundary && (is_whole_std || reaches_out) {
            let path = names.join("::");
            self.add(
                line,
                &format!("{path} belongs in crates/{BOUNDARY}. Take the value as a parameter."),
            );
        }
    }

    fn walk(&mut self, tree: &UseTree, prefix: &[String]) {
        let with = |ident: &Ident| [prefix, &[ident.to_string()]].concat();
        match tree {
            UseTree::Path(path) => self.walk(&path.tree, &with(&path.ident)),
            UseTree::Name(name) if name.ident == "self" => {
                self.check(prefix, name.ident.span().start().line);
            }
            UseTree::Name(name) => self.check(&with(&name.ident), name.ident.span().start().line),
            UseTree::Rename(rename) if rename.ident == "self" => {
                self.check(prefix, rename.ident.span().start().line);
            }
            UseTree::Rename(rename) => {
                self.check(&with(&rename.ident), rename.ident.span().start().line);
            }
            UseTree::Glob(glob) => self.check(prefix, glob.star_token.span().start().line),
            UseTree::Group(group) => {
                for inner in &group.items {
                    self.walk(inner, prefix);
                }
            }
        }
    }
}

impl<'ast> Visit<'ast> for Purity<'_> {
    fn visit_item_use(&mut self, item: &'ast ItemUse) {
        self.walk(&item.tree, &[]);
    }

    fn visit_path(&mut self, path: &'ast Path) {
        let names: Vec<String> = path
            .segments
            .iter()
            .map(|segment| segment.ident.to_string())
            .collect();
        if names.len() > 1 {
            self.check(&names, path.span().start().line);
        }
        visit::visit_path(self, path);
    }

    fn visit_macro(&mut self, call: &'ast Macro) {
        let tokens = call.tokens.to_string().replace(' ', "");
        for banned in OUTSIDE_WORLD {
            if tokens.contains(&banned.join("::")) {
                let names: Vec<String> = banned.iter().map(ToString::to_string).collect();
                self.check(&names, call.path.span().start().line);
            }
        }
        visit::visit_macro(self, call);
    }

    fn visit_item_extern_crate(&mut self, item: &'ast ItemExternCrate) {
        if item.ident != "alloc" {
            self.add(
                item.ident.span().start().line,
                "Only alloc may be named with extern crate.",
            );
        }
    }
}

fn is_no_std(file: &SourceFile) -> bool {
    file.syntax
        .attrs
        .iter()
        .any(|attribute| attribute.path().is_ident("no_std"))
}

pub(crate) fn findings(file: &SourceFile, contract: &Contract) -> Vec<Finding> {
    let Some(folder) = file.crate_folder(&contract.source) else {
        return Vec::new();
    };
    let mut purity = Purity {
        report: Report::new(file),
        is_boundary: folder == BOUNDARY,
    };
    purity.visit_file(&file.syntax);
    let is_pure = contract
        .layers
        .get(folder)
        .is_some_and(crate::contract::Layer::is_pure);
    let is_root = file.path.ends_with("src/lib.rs");
    if is_pure && is_root && !is_no_std(file) {
        purity.add(1, "This layer forbids the clock, files and the network, so lib.rs must start with #![no_std].");
    }
    purity.report.found
}
