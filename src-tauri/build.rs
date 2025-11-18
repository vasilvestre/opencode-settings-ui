use std::fs;
use std::path::PathBuf;
use std::time::Duration;

fn main() {
    // Try to download the latest schema from opencode.ai
    // If download fails, fall back to the bundled schema in resources/
    let schema = reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(30))
        .build()
        .ok()
        .and_then(|client| {
            client
                .get("https://opencode.ai/config.json")
                .send()
                .ok()?
                .text()
                .ok()
        })
        .unwrap_or_else(|| {
            println!("cargo:warning=Failed to download schema from opencode.ai, using bundled fallback");
            // Use the bundled fallback schema
            include_str!("resources/config-schema.json").to_string()
        });

    // Write schema to OUT_DIR for inclusion in the binary
    let out_dir = PathBuf::from(std::env::var("OUT_DIR").unwrap());
    fs::write(out_dir.join("config-schema.json"), schema)
        .expect("Failed to write schema file");

    tauri_build::build()
}
