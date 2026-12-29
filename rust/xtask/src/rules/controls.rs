use syn::{
    ExprMethodCall, ItemUse, Path,
    spanned::Spanned as _,
    visit::{self, Visit},
};

use super::report::Report;
use crate::{contract::Contract, finding::Finding, source::SourceFile};

const UI: &str = "ui";
const METHODS: [&str; 15] = [
    "button",
    "checkbox",
    "drag_angle",
    "hyperlink",
    "hyperlink_to",
    "link",
    "menu_button",
    "radio",
    "radio_value",
    "selectable_label",
    "selectable_value",
    "small_button",
    "text_edit_multiline",
    "text_edit_singleline",
    "toggle_value",
];
const WIDGETS: [&str; 9] = [
    "Button",
    "Checkbox",
    "ComboBox",
    "DragValue",
    "Hyperlink",
    "Link",
    "RadioButton",
    "Slider",
    "TextEdit",
];

struct Controls<'a>(Report<'a>);

impl Controls<'_> {
    fn add(&mut self, line: usize, name: &str) {
        let message = format!("{name} is a raw control. Put it in crates/{UI} and call that.");
        self.0.add(line, "raw-controls", message);
    }

    fn widget_in(&mut self, names: &[&str], line: usize) {
        let widget = names.iter().find(|name| WIDGETS.contains(*name));
        if let Some(name) = widget.filter(|_| names.contains(&"egui")) {
            self.add(line, name);
        }
    }
}

impl<'ast> Visit<'ast> for Controls<'_> {
    fn visit_expr_method_call(&mut self, call: &'ast ExprMethodCall) {
        let name = call.method.to_string();
        if METHODS.contains(&name.as_str()) {
            self.add(call.method.span().start().line, &name);
        }
        visit::visit_expr_method_call(self, call);
    }

    fn visit_item_use(&mut self, item: &'ast ItemUse) {
        let text = self.0.file.text.get(item.span().byte_range());
        let names: Vec<&str> = text
            .unwrap_or_default()
            .split(|letter: char| !letter.is_alphanumeric())
            .collect();
        self.widget_in(&names, item.span().start().line);
    }

    fn visit_path(&mut self, path: &'ast Path) {
        let names: Vec<String> = path
            .segments
            .iter()
            .map(|segment| segment.ident.to_string())
            .collect();
        let names: Vec<&str> = names.iter().map(String::as_str).collect();
        self.widget_in(&names, path.span().start().line);
        visit::visit_path(self, path);
    }
}

pub(crate) fn findings(file: &SourceFile, contract: &Contract) -> Vec<Finding> {
    let is_outside_ui = file
        .crate_folder(&contract.source)
        .is_some_and(|folder| folder != UI);
    let mut controls = Controls(Report::new(file));
    if is_outside_ui && file.text.contains("egui") {
        controls.visit_file(&file.syntax);
    }
    controls.0.found
}
