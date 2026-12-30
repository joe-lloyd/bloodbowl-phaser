use syn::{
    Expr, ExprForLoop, ExprIf, ExprLoop, ExprMatch, ExprWhile, FnArg, ImplItemFn, Item, ItemFn,
    ItemImpl, Signature, Stmt, TraitItemFn, Type,
    visit::{self, Visit},
};

use super::report::Report;
use crate::{finding::Finding, source::SourceFile};

const MAX_DEPTH: usize = 3;
const MAX_LINES: usize = 800;
const MAX_PARAMETERS: usize = 3;
const MAX_STATEMENTS: usize = 20;

#[derive(Default)]
struct Statements(usize);

impl<'ast> Visit<'ast> for Statements {
    fn visit_stmt(&mut self, statement: &'ast Stmt) {
        if matches!(statement, Stmt::Item(_)) {
            return;
        }
        self.0 = self.0.saturating_add(1);
        visit::visit_stmt(self, statement);
    }

    fn visit_item(&mut self, _item: &'ast Item) {}
}

#[derive(Default)]
struct Depth {
    now: usize,
    deepest: usize,
}

impl Depth {
    fn inside(&mut self, visit: impl FnOnce(&mut Self)) {
        self.now = self.now.saturating_add(1);
        self.deepest = self.deepest.max(self.now);
        visit(self);
        self.now = self.now.saturating_sub(1);
    }
}

impl<'ast> Visit<'ast> for Depth {
    fn visit_expr_if(&mut self, branch: &'ast ExprIf) {
        self.visit_expr(&branch.cond);
        self.inside(|depth| depth.visit_block(&branch.then_branch));
        match branch.else_branch.as_ref().map(|(_, other)| other.as_ref()) {
            Some(Expr::Block(last)) => self.inside(|depth| depth.visit_block(&last.block)),
            Some(other) => self.visit_expr(other),
            None => {}
        }
    }

    fn visit_expr_match(&mut self, choice: &'ast ExprMatch) {
        self.inside(|depth| visit::visit_expr_match(depth, choice));
    }

    fn visit_expr_for_loop(&mut self, repeat: &'ast ExprForLoop) {
        self.inside(|depth| visit::visit_expr_for_loop(depth, repeat));
    }

    fn visit_expr_while(&mut self, repeat: &'ast ExprWhile) {
        self.inside(|depth| visit::visit_expr_while(depth, repeat));
    }

    fn visit_expr_loop(&mut self, repeat: &'ast ExprLoop) {
        self.inside(|depth| visit::visit_expr_loop(depth, repeat));
    }

    fn visit_item(&mut self, _item: &'ast Item) {}
}

struct Shape<'a>(Report<'a>);

impl Shape<'_> {
    fn report(&mut self, signature: &Signature, rule: &'static str, message: String) {
        self.0
            .add(signature.ident.span().start().line, rule, message);
    }

    fn body(&mut self, signature: &Signature, block: &syn::Block) {
        let mut statements = Statements::default();
        statements.visit_block(block);
        let count = statements.0;
        if count > MAX_STATEMENTS {
            let message = format!(
                "{} has {count} statements. The limit is {MAX_STATEMENTS}.",
                signature.ident
            );
            self.report(signature, "max-statements", message);
        }
        let mut depth = Depth::default();
        depth.visit_block(block);
        if depth.deepest > MAX_DEPTH {
            let message = format!(
                "{} nests {} deep. The limit is {MAX_DEPTH}.",
                signature.ident, depth.deepest
            );
            self.report(signature, "max-depth", message);
        }
    }

    fn parameters(&mut self, signature: &Signature) {
        let types: Vec<&Type> = signature
            .inputs
            .iter()
            .filter_map(|input| match input {
                FnArg::Typed(typed) => Some(typed.ty.as_ref()),
                FnArg::Receiver(_) => None,
            })
            .collect();
        if types.len() > MAX_PARAMETERS {
            let message = format!(
                "{} takes {} parameters. The limit is {MAX_PARAMETERS}.",
                signature.ident,
                types.len()
            );
            self.report(signature, "max-params", message);
        }
        if types.len() > 1 && types.into_iter().any(is_bool) {
            let message = format!(
                "{} takes a bool next to other parameters. Split the function, or take an enum that names each case.",
                signature.ident
            );
            self.report(signature, "no-flag-parameters", message);
        }
    }
}

fn is_bool(kind: &Type) -> bool {
    matches!(kind, Type::Path(path) if path.path.is_ident("bool"))
}

impl<'ast> Visit<'ast> for Shape<'_> {
    fn visit_item_fn(&mut self, function: &'ast ItemFn) {
        self.parameters(&function.sig);
        self.body(&function.sig, &function.block);
        visit::visit_item_fn(self, function);
    }

    fn visit_item_impl(&mut self, block: &'ast ItemImpl) {
        if block.trait_.is_none() {
            for item in &block.items {
                if let syn::ImplItem::Fn(method) = item {
                    self.parameters(&method.sig);
                }
            }
        }
        visit::visit_item_impl(self, block);
    }

    fn visit_impl_item_fn(&mut self, method: &'ast ImplItemFn) {
        self.body(&method.sig, &method.block);
        visit::visit_impl_item_fn(self, method);
    }

    fn visit_trait_item_fn(&mut self, method: &'ast TraitItemFn) {
        self.parameters(&method.sig);
        if let Some(block) = &method.default {
            self.body(&method.sig, block);
        }
        visit::visit_trait_item_fn(self, method);
    }
}

pub(crate) fn findings(file: &SourceFile) -> Vec<Finding> {
    let mut shape = Shape(Report::new(file));
    shape.visit_file(&file.syntax);
    let lines = file.text.lines().count();
    if lines > MAX_LINES {
        let message = format!("The file has {lines} lines. Split it before {MAX_LINES}.");
        shape.0.add(MAX_LINES, "max-lines", message);
    }
    shape.0.found
}
