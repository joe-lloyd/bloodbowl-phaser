mod assertions;
mod comments;
mod controls;
mod cycles;
mod purity;
mod report;
mod shape;
mod statics;
mod swallowed;
mod unused;

use crate::{contract::Contract, finding::Finding, source::SourceFile};

type FileRule = fn(&SourceFile) -> Vec<Finding>;
type LayerRule = fn(&SourceFile, &Contract) -> Vec<Finding>;
type ProjectRule = fn(&[SourceFile]) -> Vec<Finding>;

const FILE_RULES: [FileRule; 5] = [
    assertions::findings,
    comments::findings,
    shape::findings,
    statics::findings,
    swallowed::findings,
];

const LAYER_RULES: [LayerRule; 2] = [controls::findings, purity::findings];

const PROJECT_RULES: [ProjectRule; 2] = [cycles::findings, unused::findings];

pub(crate) fn findings(files: &[SourceFile], contract: &Contract) -> Vec<Finding> {
    let in_files = files
        .iter()
        .flat_map(|file| FILE_RULES.iter().flat_map(move |rule| rule(file)));
    let in_layers = files.iter().flat_map(|file| {
        LAYER_RULES
            .iter()
            .flat_map(move |rule| rule(file, contract))
    });
    let in_project = PROJECT_RULES.iter().flat_map(|rule| rule(files));
    in_files.chain(in_layers).chain(in_project).collect()
}
