use syn::{
    Expr, ExprCall, ItemMod, Local, Pat,
    visit::{self, Visit},
};

use super::{report::Report, unused::is_only_for_checks};
use crate::{finding::Finding, source::SourceFile};

const KEPT_ALIVE: &str = "_guard";

struct Swallowed<'a>(Report<'a>);

#[expect(
    clippy::wildcard_enum_match_arm,
    reason = "syn can add patterns in any release"
)]
fn hidden_name(pattern: &Pat) -> Option<&syn::Ident> {
    match pattern {
        Pat::Ident(name) if name.ident.to_string().starts_with('_') => Some(&name.ident),
        Pat::Type(typed) => hidden_name(&typed.pat),
        _ => None,
    }
}

fn is_drop(function: &Expr) -> bool {
    matches!(function, Expr::Path(path) if path.path.segments.last().is_some_and(|name| name.ident == "drop"))
}

impl<'ast> Visit<'ast> for Swallowed<'_> {
    fn visit_local(&mut self, binding: &'ast Local) {
        if let Some(name) = hidden_name(&binding.pat).filter(|name| *name != KEPT_ALIVE) {
            let message = format!(
                "{name} hides a result nobody looks at. Handle it. Only a value that must stay alive may be named {KEPT_ALIVE}."
            );
            self.0
                .add(name.span().start().line, "no-swallowed-result", message);
        }
        visit::visit_local(self, binding);
    }

    fn visit_expr_call(&mut self, call: &'ast ExprCall) {
        let makes_value = call
            .args
            .iter()
            .any(|value| matches!(value, Expr::Call(_) | Expr::MethodCall(_) | Expr::Await(_)));
        if makes_value && is_drop(&call.func) {
            let line = call.paren_token.span.open().start().line;
            let message = "drop() throws this result away. Handle it.";
            self.0.add(line, "no-swallowed-result", message.to_owned());
        }
        visit::visit_expr_call(self, call);
    }

    fn visit_item_mod(&mut self, item: &'ast ItemMod) {
        if !is_only_for_checks(&item.attrs) {
            visit::visit_item_mod(self, item);
        }
    }
}

pub(crate) fn findings(file: &SourceFile) -> Vec<Finding> {
    let mut swallowed = Swallowed(Report::new(file));
    swallowed.visit_file(&file.syntax);
    swallowed.0.found
}
