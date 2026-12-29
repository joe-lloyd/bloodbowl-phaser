use std::{
    collections::{BTreeMap, BTreeSet},
    path::Path,
};

use syn::{
    Ident, ItemMod, ItemUse, UseTree, Visibility,
    visit::{self, Visit},
};

use crate::{finding::Finding, source::SourceFile};

const MAX_HOPS: usize = 32;

type Module = Vec<String>;

struct Import {
    from: Module,
    target: Module,
}

#[derive(Default)]
struct Crate {
    files: BTreeMap<Module, usize>,
    exports: BTreeMap<Module, Module>,
    imports: Vec<Import>,
}

struct Reader<'a> {
    module: Module,
    krate: &'a mut Crate,
}

fn module_of(path: &Path) -> Option<(String, Module)> {
    let names: Vec<&str> = path.iter().filter_map(|part| part.to_str()).collect();
    let source = names.iter().position(|name| *name == "src")?;
    let mut module: Module = names
        .get(source.saturating_add(1)..)?
        .iter()
        .map(|name| name.trim_end_matches(".rs").to_owned())
        .collect();
    if module
        .last()
        .is_some_and(|name| ["lib", "main", "mod"].contains(&name.as_str()))
    {
        module.pop();
    }
    Some((names.get(..source)?.join("/"), module))
}

fn absolute(module: &[String], path: &[String]) -> Module {
    let mut base = match path.first().map(String::as_str) {
        Some("crate") => Vec::new(),
        _ => module.to_vec(),
    };
    for name in path {
        match name.as_str() {
            "crate" | "self" => {}
            "super" => {
                base.pop();
            }
            other => base.push(other.to_owned()),
        }
    }
    base
}

fn exported<'a>(visibility: &Visibility, name: &'a Ident) -> Option<&'a Ident> {
    (!matches!(visibility, Visibility::Inherited)).then_some(name)
}

impl Reader<'_> {
    fn import(&mut self, path: &[String], exported_as: Option<&Ident>) {
        let target = absolute(&self.module, path);
        if let Some(name) = exported_as {
            let export = [self.module.as_slice(), &[name.to_string()]].concat();
            if export != target {
                self.krate.exports.insert(export, target);
            }
            return;
        }
        self.krate.imports.push(Import {
            from: self.module.clone(),
            target,
        });
    }

    fn walk(&mut self, tree: &UseTree, prefix: &[String], visibility: &Visibility) {
        let with = |ident: &Ident| [prefix, &[ident.to_string()]].concat();
        match tree {
            UseTree::Path(path) => self.walk(&path.tree, &with(&path.ident), visibility),
            UseTree::Name(name) => {
                self.import(&with(&name.ident), exported(visibility, &name.ident));
            }
            UseTree::Rename(rename) => {
                self.import(&with(&rename.ident), exported(visibility, &rename.rename));
            }
            UseTree::Glob(_) => self.import(prefix, None),
            UseTree::Group(group) => {
                for inner in &group.items {
                    self.walk(inner, prefix, visibility);
                }
            }
        }
    }
}

impl<'ast> Visit<'ast> for Reader<'_> {
    fn visit_item_use(&mut self, item: &'ast ItemUse) {
        self.walk(&item.tree, &[], &item.vis);
    }

    fn visit_path(&mut self, path: &'ast syn::Path) {
        if path.segments.len() > 1 {
            let names: Vec<String> = path
                .segments
                .iter()
                .map(|segment| segment.ident.to_string())
                .collect();
            self.import(&names, None);
        }
        visit::visit_path(self, path);
    }

    fn visit_item_mod(&mut self, item: &'ast ItemMod) {
        self.module.push(item.ident.to_string());
        visit::visit_item_mod(self, item);
        self.module.pop();
    }
}

impl Crate {
    fn file_of(&self, module: &[String]) -> Module {
        let mut module = module.to_vec();
        while !module.is_empty() && !self.files.contains_key(&module) {
            module.pop();
        }
        module
    }

    fn next_hop(&self, target: &[String]) -> Option<Module> {
        (1..=target.len()).find_map(|length| {
            let (head, tail) = target.split_at_checked(length)?;
            let is_module_on_the_way = !tail.is_empty() && self.files.contains_key(head);
            let export = self.exports.get(head).filter(|_| !is_module_on_the_way)?;
            Some([export.as_slice(), tail].concat())
        })
    }

    fn definition(&self, target: &[String]) -> Module {
        let mut target = target.to_vec();
        let mut hops = 0..MAX_HOPS;
        while let Some(next) = hops.next().and_then(|_| self.next_hop(&target)) {
            target = next;
        }
        self.file_of(&target)
    }

    fn edges(&self) -> BTreeMap<Module, BTreeSet<Module>> {
        let mut edges: BTreeMap<Module, BTreeSet<Module>> = BTreeMap::new();
        for import in &self.imports {
            let from = self.file_of(&import.from);
            let to = self.definition(&import.target);
            if from != to {
                edges.entry(from).or_default().insert(to);
            }
        }
        edges
    }
}

fn reaches(edges: &BTreeMap<Module, BTreeSet<Module>>, from: &Module, to: &Module) -> bool {
    let mut seen = BTreeSet::new();
    let mut queue = vec![from];
    while let Some(module) = queue.pop() {
        for next in edges.get(module).into_iter().flatten() {
            if next == to {
                return true;
            }
            if seen.insert(next) {
                queue.push(next);
            }
        }
    }
    false
}

pub(crate) fn findings(files: &[SourceFile]) -> Vec<Finding> {
    let mut crates: BTreeMap<String, Crate> = BTreeMap::new();
    for (index, file) in files.iter().enumerate() {
        if let Some((name, module)) = module_of(&file.path) {
            let krate = crates.entry(name).or_default();
            krate.files.insert(module.clone(), index);
            Reader { module, krate }.visit_file(&file.syntax);
        }
    }
    let mut found = Vec::new();
    for krate in crates.values() {
        let edges = krate.edges();
        for (module, index) in &krate.files {
            if let Some(file) = files
                .get(*index)
                .filter(|_| reaches(&edges, module, module))
            {
                found.push(Finding {
                    path: file.path.clone(),
                    line: 1,
                    rule: "no-cycles",
                    message: "This module imports itself through another module. Move the shared part into a third one.".to_owned(),
                });
            }
        }
    }
    found
}
