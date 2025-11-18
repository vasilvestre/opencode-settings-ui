# Research Findings: Toggle Options

**Date**: 2025-11-18  
**Purpose**: Resolve technical unknowns from the implementation plan before proceeding to detailed design

---

## Decision 1: JSONC Parser Selection

### Chosen Solution
**`jsonc-parser` crate with CST (Concrete Syntax Tree) feature**

### Rationale
- **Perfect comment & formatting preservation**: The CST API preserves every comment, whitespace, and formatting detail
- **Direct value modification**: Can change boolean values without reparsing the entire file
- **Production-ready**: Used by the dprint formatter, proven at scale
- **Actively maintained**: Last updated November 2025
- **Intuitive API**: Simple to use for our exact use case (toggle boolean values while preserving everything else)

### Alternatives Considered
1. **json_comments**: Strips comments completely during preprocessing (unacceptable for our requirements)
2. **momoa**: Designed for static analysis, no editing API, Rust port is secondary
3. **fjson**: Formatting tool, not an editor; loses comments in round-trip
4. **Manual comment extraction/restoration**: Complex and error-prone when better solutions exist

### Implementation Approach
```rust
use jsonc_parser::{parse_to_cst, CstRootNode, ParseOptions};

// Parse with CST
let root = CstRootNode::parse(text, &ParseOptions::default())?;
let obj = root.object_value_or_set();

// Modify boolean value directly
obj.get("autoupdate")?.set_value(json!(true));

// Serialize with all comments preserved
let output = root.to_string();
```

### Dependencies Required
```toml
[dependencies]
jsonc-parser = { version = "0.23", features = ["cst"] }
serde_json = "1"
```

---

## Decision 2: OpenCode Schema Access

### Chosen Solution
**Bundled schema at build time with optional background update mechanism**

### Rationale
- **Offline-first**: App is fully functional without internet connection (critical for developer tools)
- **Instant startup**: No network wait on first launch—bundled schema provides immediate functionality
- **Graceful staleness**: Schema changes are infrequent and backward-compatible; using slightly older schema is better than blocking or failing
- **Predictable behavior**: Schema version matches app version, making debugging easier
- **Optional freshness**: Background updates provide fresh schema when available without blocking UX

### Alternatives Considered
1. **HTTP request on startup with disk caching**: Requires network on first launch, adds startup delay (2s)
2. **On-demand fetch per validation**: Cannot work offline, poor UX with repeated network delays

### Implementation Approach

**Build Script** (`src-tauri/build.rs`):
```rust
use std::fs;
use std::path::PathBuf;
use std::time::Duration;

fn main() {
    // Try to download schema, fallback to bundled if fails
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
            // Fallback to pre-bundled schema
            include_str!("resources/config-schema.json").to_string()
        });
    
    let out_dir = PathBuf::from(std::env::var("OUT_DIR").unwrap());
    fs::write(out_dir.join("config-schema.json"), schema)
        .expect("Failed to write schema");
    
    tauri_build::build()
}
```

**Schema Manager**:
```rust
const BUNDLED_SCHEMA: &str = include_str!(concat!(env!("OUT_DIR"), "/config-schema.json"));

pub struct SchemaManager {
    current: Arc<RwLock<Value>>,
    cache_path: PathBuf,
}

impl SchemaManager {
    pub fn new() -> Self {
        // Load initial schema (cached or bundled)
        let cache_dir = dirs::cache_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("opencode-settings-ui");
        fs::create_dir_all(&cache_dir).ok();
        
        let initial = Self::load_initial_schema(&cache_dir.join("config-schema.json"));
        
        Self {
            current: Arc::new(RwLock::new(initial)),
            cache_path: cache_dir.join("config-schema.json"),
        }
    }
    
    pub async fn update_schema_background(&self) {
        // Non-blocking background update on app startup
        // Falls back silently if network unavailable
    }
}
```

### Dependencies Required
```toml
[build-dependencies]
reqwest = { version = "0.12", features = ["blocking"] }

[dependencies]
reqwest = { version = "0.12", features = ["json"] }
tokio = { version = "1", features = ["rt-multi-thread"] }
dirs = "5"
```

### Schema Characteristics
- Size: ~120KB
- Format: JSON Schema (draft 2020-12)
- Contains: ~120 configuration options with descriptions, defaults, and validation rules

---

## Decision 3: Project Context Detection

### Chosen Solution
**Hybrid approach: UI selection with CLI/environment variable support**

### Rationale
Desktop applications launched from GUI don't have reliable "current working directory" context like CLI tools. The most reliable approach is explicit user selection, with optional CLI/env var override for power users.

**Key insight**: Unlike CLI tools, desktop apps can't depend on `current_dir()` because:
- macOS: Often `/` or `/Users/username`
- Windows: Varies by launcher
- Linux: Depends on desktop environment

### Implementation Strategy

**Priority order**:
1. Command-line argument (if provided)
2. Environment variable `OPENCODE_SETTINGS_PROJECT`
3. Previously saved preference (stored in app state)
4. Default to global configuration

**Context Detection**:
```rust
pub enum ConfigContext {
    Global,
    Project(PathBuf),
}

impl ConfigContext {
    pub fn detect() -> Result<Self, Error> {
        // Priority 1: CLI argument
        if let Some(path) = parse_cli_project_arg() {
            return Ok(ConfigContext::Project(path));
        }
        
        // Priority 2: Environment variable
        if let Ok(path) = env::var("OPENCODE_SETTINGS_PROJECT") {
            return Ok(ConfigContext::Project(PathBuf::from(path)));
        }
        
        // Priority 3: Previously saved preference
        if let Some(path) = load_saved_project_path()? {
            if path.exists() {
                return Ok(ConfigContext::Project(path));
            }
        }
        
        // Default: Global configuration
        Ok(ConfigContext::Global)
    }
    
    pub fn config_path(&self) -> PathBuf {
        match self {
            ConfigContext::Global => {
                dirs::config_dir()
                    .expect("No config directory")
                    .join("opencode")
                    .join("opencode.json")
            }
            ConfigContext::Project(path) => {
                // Find git root or use provided path
                find_git_root(path)
                    .unwrap_or_else(|| path.clone())
                    .join("opencode.json")
            }
        }
    }
}

fn find_git_root(start: &Path) -> Option<PathBuf> {
    let mut current = start;
    loop {
        if current.join(".git").exists() {
            return Some(current.to_path_buf());
        }
        // Also check for opencode.json as fallback
        if current.join("opencode.json").exists() {
            return Some(current.to_path_buf());
        }
        current = current.parent()?;
    }
}
```

### UI/UX Design

**On first launch**:
- Show modal: "Configure OpenCode settings for..."
- Two buttons: "This Computer (Global)" | "A Project"
- If project selected, show native file picker

**Main UI**:
- Status bar showing current mode: "Global" or "Project: my-app"
- Settings icon → dropdown to switch modes
- Display target file path: `~/.config/opencode/opencode.json` or `~/projects/my-app/opencode.json`

### Alternatives Considered
1. **Check `current_exe()` parent directories**: Executable location has no relationship to project context
2. **Use `current_dir()` only**: Unreliable for desktop apps launched from GUI

---

## Decision 4: Configuration Merging Strategy

### Chosen Solution
**Deep merge in Rust backend using custom merge function**

### OpenCode Merge Semantics

**Precedence order (lowest to highest)**:
```
Global → Project → Custom File (OPENCODE_CONFIG) → Environment Variables
```

**Merge characteristics**:
- **Deep merge**: Nested objects are recursively merged
- **By-property override**: Only conflicting keys are overwritten; non-conflicting properties preserved
- **Arrays**: REPLACE entirely (not concatenated)
- **Null values**: Explicit override (allows "unsetting" global values)

**Example**:
```rust
// Global config
{ "theme": "opencode", "autoupdate": true }

// Project config  
{ "model": "anthropic/claude-sonnet-4-5" }

// Merged result
{ "theme": "opencode", "autoupdate": true, "model": "anthropic/claude-sonnet-4-5" }
```

### Implementation Location: Rust Backend

**Rationale**:
1. **Single source of truth**: Merging is core business logic, should happen once
2. **Type safety**: Rust's strong typing ensures config validity
3. **Performance**: Merge once at load, not on every UI update
4. **Security**: Sensitive config values stay in Rust
5. **Tauri best practices**: File I/O and environment variables are Rust responsibilities

### Implementation Approach

```rust
use serde_json::Value;

fn deep_merge(base: &mut Value, overlay: &Value) {
    if let (Some(base_obj), Some(overlay_obj)) = (base.as_object_mut(), overlay.as_object()) {
        for (key, value) in overlay_obj {
            if value.is_null() {
                // Explicit null overrides (allows unsetting)
                base_obj.insert(key.clone(), Value::Null);
            } else if let Some(base_value) = base_obj.get_mut(key) {
                if base_value.is_object() && value.is_object() {
                    // Recursively merge nested objects
                    deep_merge(base_value, value);
                } else {
                    // Replace primitives and arrays
                    *base_value = value.clone();
                }
            } else {
                // Insert new key
                base_obj.insert(key.clone(), value.clone());
            }
        }
    } else {
        // If not both objects, replace entirely
        *base = overlay.clone();
    }
}

#[tauri::command]
fn load_merged_config() -> Result<Value, String> {
    let mut config = Value::Object(serde_json::Map::new());
    
    // 1. Load global config
    if let Some(global) = load_global_config() {
        deep_merge(&mut config, &global);
    }
    
    // 2. Load project config
    if let Some(project) = load_project_config() {
        deep_merge(&mut config, &project);
    }
    
    // 3. Apply custom config from OPENCODE_CONFIG
    if let Some(custom) = load_custom_config() {
        deep_merge(&mut config, &custom);
    }
    
    Ok(config)
}
```

### Key Implications for UI

1. **Array handling**: Arrays are replaced, not appended. UI must read existing array and append manually if needed.
2. **Source tracking**: Display which config source a value comes from (global vs project).
3. **Null handling**: Provide "reset to default" by setting value to `null`.
4. **Diff view**: Consider showing config overrides visually.

### Alternatives Considered
1. **Frontend merging**: Would violate Tauri architecture boundaries and duplicate logic
2. **Shallow merge**: Wouldn't handle nested config structures correctly

---

## Summary of Technology Stack

### Rust Dependencies
```toml
[dependencies]
tauri = { version = "2", features = [] }
serde = { version = "1", features = ["derive"] }
serde_json = "1"
jsonc-parser = { version = "0.23", features = ["cst"] }
reqwest = { version = "0.12", features = ["json"] }
tokio = { version = "1", features = ["rt-multi-thread"] }
dirs = "5"

[build-dependencies]
tauri-build = { version = "2", features = [] }
reqwest = { version = "0.12", features = ["blocking"] }
```

### Architecture Summary

- **JSONC Parsing**: `jsonc-parser` with CST for format preservation
- **Schema Management**: Bundled at build time with background updates
- **Context Detection**: UI selection with CLI/env var fallback
- **Config Merging**: Deep merge in Rust backend
- **Communication**: Tauri commands (`#[tauri::command]`) between Rust and TypeScript

---

## Next Steps

All technical unknowns have been resolved. Ready to proceed to Phase 1 (Design & Contracts):

1. ✅ JSONC parser selected (`jsonc-parser`)
2. ✅ Schema access strategy defined (bundled + update)
3. ✅ Project context detection designed (UI + CLI/env)
4. ✅ Config merging algorithm specified (deep merge in Rust)

Next: Generate `data-model.md`, `contracts/`, and `quickstart.md`.
