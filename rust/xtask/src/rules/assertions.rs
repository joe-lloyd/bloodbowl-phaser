use proc_macro2::{TokenStream, TokenTree};
use syn::{
    Attribute, ItemFn, Macro,
    visit::{self, Visit},
};

use super::report::Report;
use crate::{finding::Finding, source::SourceFile};

struct Assertions<'a>(Report<'a>);

#[derive(Default)]
struct Asserts(bool);

fn is_assertion(name: &str) -> bool {
    name.starts_with("assert") || name.starts_with("prop_assert")
}

fn has_assertion(tokens: TokenStream) -> bool {
    tokens.into_iter().any(|tree| match tree {
        TokenTree::Ident(ident) => is_assertion(&ident.to_string()),
        TokenTree::Group(group) => has_assertion(group.stream()),
        TokenTree::Punct(_) | TokenTree::Literal(_) => false,
    })
}

fn last_name(path: &syn::Path) -> String {
    path.segments
        .last()
        .map_or_default(|segment| segment.ident.to_string())
}

fn has_attribute(attributes: &[Attribute], name: &str) -> bool {
    attributes
        .iter()
        .any(|attribute| last_name(attribute.path()) == name)
}

impl<'ast> Visit<'ast> for Asserts {
    fn visit_macro(&mut self, call: &'ast Macro) {
        self.0 |= is_assertion(&last_name(&call.path)) || has_assertion(call.tokens.clone());
    }
}

impl Assertions<'_> {
    fn report(&mut self, line: usize) {
        let message =
            "This test cannot fail on a wrong result. Assert the literal value the user sees.";
        self.0.add(line, "expect-assert", message.to_owned());
    }
}

impl<'ast> Visit<'ast> for Assertions<'_> {
    fn visit_item_fn(&mut self, function: &'ast ItemFn) {
        let is_test = has_attribute(&function.attrs, "test")
            && !has_attribute(&function.attrs, "should_panic");
        let mut asserts = Asserts::default();
        asserts.visit_block(&function.block);
        if is_test && !asserts.0 {
            self.report(function.sig.ident.span().start().line);
        }
        visit::visit_item_fn(self, function);
    }

    fn visit_macro(&mut self, call: &'ast Macro) {
        if last_name(&call.path) == "proptest" && !has_assertion(call.tokens.clone()) {
            let line = call
                .path
                .segments
                .first()
                .map_or(1, |segment| segment.ident.span().start().line);
            self.report(line);
        }
    }
}

pub(crate) fn findings(file: &SourceFile) -> Vec<Finding> {
    let mut assertions = Assertions(Report::new(file));
    assertions.visit_file(&file.syntax);
    assertions.0.found
}
