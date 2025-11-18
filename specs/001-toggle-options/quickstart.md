# Toggle Options Feature - Developer Quickstart

**Date**: 2025-11-18  
**Purpose**: Quick reference for developers working on the toggle options feature

---

## Architecture Overview

**Frontend (Svelte 5 + SvelteKit)**:
- UI components using Svelte 5 runes (`$state`, `$derived`, `$effect`)
- TypeScript strict mode with explicit types
- SSR disabled (adapter-static with fallback to index.html)
- Communicates with backend via Tauri commands

**Backend (Rust + Tauri 2)**:
- All file I/O operations
- JSONC parsing with comment preservation
- Configuration merging (deep merge algorithm)
- Schema validation
- Project context detection

**Communication**: Tauri commands via `@tauri-apps/api/core`

---

## Key Technologies

| Technology | Purpose | Version |
|------------|---------|---------|
| Tauri | Desktop app framework | 2.x |
| Rust | Backend language | 1.75+ |
| Svelte | Frontend framework | 5.x |
| SvelteKit | Frontend meta-framework | 2.x |
| TypeScript | Frontend language | 5.6+ (strict) |
| jsonc-parser | JSONC parsing with CST | 0.23+ |
| reqwest | HTTP client for schema fetching | 0.12 |
| tokio | Async runtime | 1.x |
| serde | Serialization | 1.x |

---

## Project Structure

```
opencode-settings-ui/
├── src/                           # Frontend (Svelte 5)
│   ├── routes/
│   │   ├── +layout.ts            # Layout load function
│   │   ├── +page.svelte          # Main settings page
│   │   └── components/           # Svelte components
│   │       ├── ToggleSwitch.svelte
│   │       ├── ConfigOption.svelte
│   │       └── ErrorMessage.svelte
│   ├── lib/
│   │   ├── types.ts              # TypeScript type definitions
│   │   └── config-service.ts     # Tauri command wrappers
│   └── app.html
│
├── src-tauri/                     # Backend (Rust)
│   ├── src/
│   │   ├── lib.rs                # Main library entry
│   │   ├── main.rs               # Binary entry
│   │   ├── models/               # Data structures
│   │   │   ├── mod.rs
│   │   │   ├── config_option.rs
│   │   │   ├── config_file.rs
│   │   │   ├── context.rs
│   │   │   └── schema.rs
│   │   ├── config/               # Config operations
│   │   │   ├── mod.rs
│   │   │   ├── parser.rs         # JSONC parsing
│   │   │   ├── merger.rs         # Deep merge logic
│   │   │   ├── validator.rs      # Schema validation
│   │   │   └── loader.rs         # File loading
│   │   ├── commands/             # Tauri commands
│   │   │   ├── mod.rs
│   │   │   ├── load.rs
│   │   │   ├── save.rs
│   │   │   ├── validate.rs
│   │   │   └── context.rs
│   │   └── managers/             # Stateful managers
│   │       ├── mod.rs
│   │       ├── config_manager.rs
│   │       └── schema_manager.rs
│   ├── resources/
│   │   └── config-schema.json    # Fallback schema
│   ├── tests/
│   │   ├── config_parsing_tests.rs
│   │   ├── merge_tests.rs
│   │   └── integration_tests.rs
│   ├── build.rs                  # Build script (downloads schema)
│   └── Cargo.toml
│
└── specs/001-toggle-options/      # Feature documentation
    ├── spec.md                    # Requirements
    ├── plan.md                    # Implementation plan
    ├── research.md                # Technical decisions
    ├── data-model.md              # Data structures
    ├── contracts/
    │   └── tauri-commands.md      # API contracts
    └── quickstart.md              # This file
```

---

## Development Workflow

### Initial Setup

```bash
# Install dependencies
bun install

# Install Rust dependencies
cd src-tauri && cargo build
```

### Running the App

```bash
# Start Tauri app in development mode
bun run tauri dev

# Or start Vite dev server only (for frontend work)
bun run dev
```

### Making Changes

**Frontend Changes**:
- Edit files in `src/`
- Hot reload applies automatically
- Check types: `bun run check`

**Backend Changes**:
- Edit files in `src-tauri/src/`
- App rebuilds automatically
- Run tests: `cd src-tauri && cargo test`

### Type Checking

```bash
# Run svelte-check with TypeScript validation
bun run check

# Watch mode
bun run check:watch
```

### Testing

**Rust Unit Tests**:
```bash
cd src-tauri
cargo test
```

**Rust Integration Tests**:
```bash
cd src-tauri
cargo test --test integration_tests
```

**Manual Testing Checklist**:
- [ ] Load config with comments → verify comments preserved after save
- [ ] Toggle boolean options → verify immediate UI update
- [ ] Save changes → verify file written correctly
- [ ] Switch between global/project context → verify correct file targeted
- [ ] Invalid JSONC syntax → verify error messages displayed
- [ ] Missing config file → verify graceful handling

---

## Key Files to Know

### Frontend

**`src/lib/types.ts`**: TypeScript type definitions matching Rust types
```typescript
export interface ConfigOption {
  name: string;
  value: unknown;
  dataType: 'boolean' | 'string' | 'number' | 'object' | 'array';
  description: string;
  defaultValue?: unknown;
  source: 'global' | 'project' | 'custom' | 'merged';
  schemaPath: string;
}
```

**`src/lib/config-service.ts`**: Wrapper functions for Tauri commands
```typescript
import { invoke } from '@tauri-apps/api/core';

export async function getBooleanOptions(): Promise<ConfigOption[]> {
  return await invoke('get_boolean_options');
}

export async function toggleOption(name: string, value: boolean): Promise<void> {
  await invoke('toggle_option', { optionName: name, newValue: value });
}
```

**`src/routes/+page.svelte`**: Main settings page using Svelte 5 runes
```svelte
<script lang="ts">
  import { onMount } from 'svelte';
  import { getBooleanOptions, toggleOption, saveConfiguration } from '$lib/config-service';
  import type { ConfigOption } from '$lib/types';
  
  let options = $state<ConfigOption[]>([]);
  let pendingChanges = $state<Map<string, boolean>>(new Map());
  
  onMount(async () => {
    options = await getBooleanOptions();
  });
  
  async function handleToggle(optionName: string, newValue: boolean) {
    await toggleOption(optionName, newValue);
    pendingChanges.set(optionName, newValue);
  }
  
  async function handleSave() {
    const result = await saveConfiguration();
    if (result.success) {
      pendingChanges.clear();
    }
  }
</script>
```

### Backend

**`src-tauri/src/lib.rs`**: Main entry point with command registration
```rust
mod models;
mod config;
mod commands;
mod managers;

use managers::{ConfigManager, SchemaManager};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(ConfigManager::new())
        .manage(SchemaManager::new())
        .invoke_handler(tauri::generate_handler![
            commands::load_merged_configuration,
            commands::get_boolean_options,
            commands::toggle_option,
            commands::save_configuration,
            // ... other commands
        ])
        .setup(|app| {
            // Trigger background schema update on startup
            let schema_manager = app.state::<SchemaManager>();
            tauri::async_runtime::spawn(async move {
                schema_manager.update_schema_background().await;
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

**`src-tauri/src/config/parser.rs`**: JSONC parsing with comment preservation
```rust
use jsonc_parser::{parse_to_cst, CstRootNode, ParseOptions};
use serde_json::Value;

pub fn parse_jsonc(content: &str) -> Result<CstRootNode, String> {
    CstRootNode::parse(content, &ParseOptions::default())
        .map_err(|e| format!("JSONC parse error: {}", e))
}

pub fn update_boolean_value(root: &mut CstRootNode, key: &str, value: bool) -> Result<(), String> {
    let obj = root.object_value_or_set();
    let property = obj.get(key).ok_or(format!("Key not found: {}", key))?;
    property.set_value(serde_json::json!(value));
    Ok(())
}
```

**`src-tauri/src/config/merger.rs`**: Deep merge implementation
```rust
use serde_json::Value;

pub fn deep_merge(base: &mut Value, overlay: &Value) {
    if let (Some(base_obj), Some(overlay_obj)) = (base.as_object_mut(), overlay.as_object()) {
        for (key, value) in overlay_obj {
            if value.is_null() {
                base_obj.insert(key.clone(), Value::Null);
            } else if let Some(base_value) = base_obj.get_mut(key) {
                if base_value.is_object() && value.is_object() {
                    deep_merge(base_value, value);
                } else {
                    *base_value = value.clone();
                }
            } else {
                base_obj.insert(key.clone(), value.clone());
            }
        }
    } else {
        *base = overlay.clone();
    }
}
```

---

## Common Tasks

### Adding a New Tauri Command

1. **Define Rust function**:
```rust
// src-tauri/src/commands/my_command.rs
#[tauri::command]
pub async fn my_command(param: String) -> Result<String, String> {
    Ok(format!("Processed: {}", param))
}
```

2. **Register in handler**:
```rust
// src-tauri/src/lib.rs
.invoke_handler(tauri::generate_handler![
    // ... existing commands
    commands::my_command,
])
```

3. **Call from frontend**:
```typescript
// src/lib/config-service.ts
export async function myCommand(param: string): Promise<string> {
  return await invoke('my_command', { param });
}
```

### Adding a New Svelte Component

1. **Create component**:
```svelte
<!-- src/routes/components/MyComponent.svelte -->
<script lang="ts">
  interface Props {
    title: string;
    onAction: () => void;
  }
  
  let { title, onAction }: Props = $props();
</script>

<button onclick={onAction}>{title}</button>
```

2. **Use in page**:
```svelte
<!-- src/routes/+page.svelte -->
<script lang="ts">
  import MyComponent from './components/MyComponent.svelte';
  
  function handleAction() {
    console.log('Action triggered');
  }
</script>

<MyComponent title="Click me" onAction={handleAction} />
```

### Adding Tests

**Rust Unit Test**:
```rust
// src-tauri/src/config/merger.rs
#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn test_deep_merge_objects() {
        let mut base = json!({"a": 1, "b": {"c": 2}});
        let overlay = json!({"b": {"d": 3}, "e": 4});
        
        deep_merge(&mut base, &overlay);
        
        assert_eq!(base, json!({"a": 1, "b": {"c": 2, "d": 3}, "e": 4}));
    }
}
```

**Rust Integration Test**:
```rust
// src-tauri/tests/integration_tests.rs
#[tokio::test]
async fn test_load_and_save_config() {
    // Setup test environment
    // Call commands
    // Assert results
}
```

---

## Debugging

### Rust Backend

**Enable debug logging**:
```rust
// Add to Cargo.toml
[dependencies]
env_logger = "0.11"

// In lib.rs
env_logger::init();
log::debug!("Debug message");
```

**Run with logging**:
```bash
RUST_LOG=debug bun run tauri dev
```

### Frontend

**Check Tauri command calls**:
```typescript
try {
  const result = await invoke('command_name', { param: value });
  console.log('Success:', result);
} catch (error) {
  console.error('Command failed:', error);
}
```

**Svelte DevTools**: Install browser extension for component inspection

---

## Constitution Compliance Checklist

Before committing changes, verify:

- [ ] **Type Safety**: No `any` types without justification
- [ ] **Tauri Boundaries**: File ops in Rust, frontend uses commands only
- [ ] **Svelte 5 Patterns**: Uses runes, not legacy reactive syntax
- [ ] **Configuration Integrity**: Validates against schema, preserves JSONC
- [ ] **Error Handling**: Rust uses `Result`, TypeScript has try/catch
- [ ] **Code Style**: Follows naming conventions (see AGENTS.md)
- [ ] **Testing**: Critical paths have unit/integration tests

---

## Useful Commands Reference

```bash
# Development
bun run tauri dev          # Start Tauri app
bun run dev                # Start Vite only
bun run check              # Type check

# Building
bun run build              # Build frontend
bun run tauri build        # Build Tauri app

# Testing
cd src-tauri && cargo test                    # All Rust tests
cd src-tauri && cargo test --test my_test     # Specific test file
cd src-tauri && cargo test test_name          # Specific test

# Linting
cd src-tauri && cargo clippy                  # Rust linter
```

---

## Troubleshooting

### "Command not found" error from frontend

**Cause**: Command not registered in `invoke_handler`  
**Fix**: Add to `tauri::generate_handler![...]` in `lib.rs`

### Type mismatch between Rust and TypeScript

**Cause**: Mismatched type definitions  
**Fix**: Ensure TypeScript types in `types.ts` match Rust `#[derive(Serialize, Deserialize)]` structs

### JSONC comments lost after save

**Cause**: Not using CST API  
**Fix**: Use `jsonc-parser` with `parse_to_cst()` and modify via CST nodes

### Config not loading

**Cause**: File permissions or path issues  
**Fix**: Check logs for error messages, verify file exists and is readable

---

## Next Steps

1. Implement core Tauri commands (see `contracts/tauri-commands.md`)
2. Create Svelte components for toggle UI
3. Add unit tests for merge logic
4. Add integration tests for file operations
5. Manual testing with real opencode.json files

For detailed implementation tasks, run `/speckit.tasks` to generate the task breakdown.
