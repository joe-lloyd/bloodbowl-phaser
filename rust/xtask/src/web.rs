use std::{fs, path::Path};

use crate::tools::{BINDGEN, run};

const OUTPUT: &str = "../public/rust";
const TARGET: &str = "wasm32-unknown-unknown";
const STAGING: &str = "target/browser";
const BINARYEN: &str = "--package=binaryen@123.0.0";

fn optimizer() -> String {
    let shell = if cfg!(windows) { "cmd.exe /d /c " } else { "" };
    if Path::new("../pnpm-lock.yaml").is_file() {
        format!("{shell}pnpm {BINARYEN} dlx wasm-opt")
    } else {
        format!("{shell}npm exec --yes --ignore-scripts {BINARYEN} -- wasm-opt")
    }
}

fn prepare(module: &str) -> Result<(), String> {
    let source = format!("target/{TARGET}/release/{module}.wasm");
    let bind = format!("wasm-bindgen --target web --no-typescript --out-dir {STAGING} {source}");
    run(&bind, Some(BINDGEN))?;
    let file = format!("{STAGING}/{module}_bg.wasm");
    let options = "--enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext --enable-mutable-globals --enable-reference-types --enable-multivalue";
    let optimize = optimizer();
    run(&format!("{optimize} -O3 {options} {file} -o {file}"), None)
}

fn publish(name: &str) -> Result<(), String> {
    let source = Path::new(STAGING).join(name);
    let target = Path::new(OUTPUT).join(name);
    fs::copy(source, target).map_err(|error| format!("{name}: {error}"))?;
    Ok(())
}

pub(crate) fn build() -> Result<(), String> {
    let build = format!(
        "cargo build --locked --release --target-dir target --target {TARGET} -p web -p painter"
    );
    run(&build, None)?;
    for module in ["web", "painter"] {
        prepare(module)?;
    }
    fs::create_dir_all(OUTPUT).map_err(|error| error.to_string())?;
    for name in ["web.js", "web_bg.wasm", "painter.js", "painter_bg.wasm"] {
        publish(name)?;
    }
    fs::copy(
        "crates/painter/worker.js",
        Path::new(OUTPUT).join("painter-worker.js"),
    )
    .map_err(|error| error.to_string())?;
    Ok(())
}
