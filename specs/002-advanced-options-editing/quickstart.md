# Quickstart Guide: Advanced Options Editing

**Feature**: 002-advanced-options-editing  
**Date**: 2025-11-18  
**Audience**: Developers implementing or extending this feature

## Quick Links

- **Spec**: [spec.md](spec.md) - Feature requirements and user scenarios
- **Plan**: [plan.md](plan.md) - Technical approach and architecture
- **Research**: [research.md](research.md) - Technology decisions and rationale
- **Data Model**: [data-model.md](data-model.md) - Data structures and relationships
- **Contracts**: [contracts/tauri-commands.md](contracts/tauri-commands.md) - API definitions

---

## Overview

This feature extends the OpenCode settings UI from boolean-only editing (001-toggle-options) to support all configuration value types:
- **String options**: Text inputs with enum dropdowns (e.g., `model`, `theme`, `mode`)
- **Number options**: Numeric inputs with min/max validation
- **Object options**: Expandable nested editors (e.g., `formatter`, `mcp.servers`)
- **Array options**: Item add/remove/reorder interfaces (e.g., `formatter.arguments`)

**Architecture**:
- **Frontend (Svelte 5)**: Type-specific UI components using runes (`$state`, `$derived`, `$effect`)
- **Backend (Rust)**: Reuses existing JSONC parsing/validation from 001-toggle-options, adds new Tauri commands
- **Communication**: Tauri commands via `@tauri-apps/api/core`

---

## Project Structure

```
src/                                  # Frontend (Svelte 5)
├── routes/
│   ├── +page.svelte                 # Main settings page (UPDATED)
│   ├── +layout.ts
│   └── components/
│       ├── ToggleSwitch.svelte      # Boolean (existing)
│       ├── StringOption.svelte      # String inputs + enum dropdowns (NEW)
│       ├── NumberOption.svelte      # Numeric inputs with validation (NEW)
│       ├── ObjectOption.svelte      # Nested object editor (NEW)
│       ├── ArrayOption.svelte       # Array item management (NEW)
│       ├── FormatterEditor.svelte   # Specialized formatter form (NEW)
│       ├── McpServerEditor.svelte   # MCP server CRUD UI (NEW)
│       └── ValidationError.svelte   # Inline validation feedback (NEW)
├── lib/
│   ├── types.ts                     # TypeScript types (EXTENDED)
│   ├── config-api.ts                # Frontend API wrappers (EXTENDED)
│   └── schema.ts                    # Schema utilities (NEW)
└── app.html

src-tauri/                           # Backend (Rust)
├── src/
│   ├── lib.rs
│   ├── main.rs
│   ├── config/
│   │   ├── mod.rs                   # Config module (existing, REUSED)
│   │   ├── loader.rs                # JSONC parsing (existing, REUSED)
│   │   ├── merger.rs                # Config merging (existing, REUSED)
│   │   ├── resolver.rs              # Context detection (existing, REUSED)
│   │   └── tests.rs                 # Config tests (EXTENDED)
│   ├── schema.rs                    # Schema fetch/cache (existing, REUSED)
│   └── commands/                    # NEW MODULE
│       ├── mod.rs
│       ├── get_all_options.rs       # Get options of all types
│       ├── update_option.rs         # Update any option type
│       ├── validate_option.rs       # Type-specific validation
│       ├── array_commands.rs        # Array add/remove/reorder
│       └── mcp_commands.rs          # MCP server CRUD
└── tests/
    ├── string_editing_tests.rs      # String/enum validation (NEW)
    ├── number_editing_tests.rs      # Number constraint tests (NEW)
    ├── object_editing_tests.rs      # Nested object operations (NEW)
    ├── array_editing_tests.rs       # Array manipulation tests (NEW)
    └── integration_tests.rs         # Multi-type scenarios (EXTENDED)
```

---

## Key Concepts

### Value Type Discrimination

All configuration options are represented as `ConfigOption` with a `valueType` discriminator:

```typescript
type ConfigValueType = 'boolean' | 'string' | 'number' | 'object' | 'array' | 'null';

interface ConfigOption {
  path: string;              // e.g., "model", "mcp.servers.myserver"
  label: string;             // Human-readable
  value: ConfigValue;        // Actual value (any JSON type)
  valueType: ConfigValueType; // Type discriminator
  // ... more fields
}
```

The frontend uses `valueType` to render the appropriate component:
- `boolean` → `ToggleSwitch.svelte`
- `string` → `StringOption.svelte`
- `number` → `NumberOption.svelte`
- `object` → `ObjectOption.svelte`
- `array` → `ArrayOption.svelte`

### Schema-Driven UI

Validation constraints are extracted from the OpenCode schema at startup:

```rust
pub struct ValidationConstraints {
    pub enum_values: Option<Vec<String>>,  // For enum dropdowns
    pub pattern: Option<String>,           // For regex validation
    pub min_value: Option<f64>,            // For number inputs
    pub max_value: Option<f64>,
    // ... more constraints
}
```

Frontend uses these constraints to:
- Render enum dropdowns vs. text inputs (if `enum_values` exists)
- Show min/max labels on number inputs
- Validate input in real-time

### JSONC Preservation

All edits preserve comments and formatting using `jsonc-parser` CST (Concrete Syntax Tree) from 001-toggle-options:

```rust
// Read with CST
let content = fs::read_to_string(&path)?;
let mut root = jsonc_parser::parse_to_value(&content, &Default::default())?;

// Modify value at path
let node = root.get_mut("mcp")?.get_mut("servers")?.get_mut("myserver")?;
*node = json!(new_value);

// Write back - comments preserved!
fs::write(&path, root.to_string())?;
```

---

## Development Workflow

### Setup

1. **Install dependencies**:
   ```bash
   bun install
   cd src-tauri && cargo build
   ```

2. **Start dev server**:
   ```bash
   bun run tauri dev
   ```

3. **Type checking** (in separate terminal):
   ```bash
   bun run check:watch
   ```

### Making Changes

#### Adding a New Option Type UI Component

1. **Create component** (e.g., `src/lib/components/DateOption.svelte`):
   ```svelte
   <script lang="ts">
     import type { ConfigOption } from '$lib/types';
     
     let { option }: { option: ConfigOption } = $props();
     let localValue = $state(option.value as string);
     
     // ... component logic
   </script>
   ```

2. **Update main page** (`src/routes/+page.svelte`):
   ```svelte
   {#if option.valueType === 'date'}
     <DateOption {option} />
   {/if}
   ```

3. **Add type to data model** (`src-tauri/src/lib.rs`):
   ```rust
   pub enum ValueType {
       // ... existing types
       Date,
   }
   ```

#### Adding a New Tauri Command

1. **Define command** (e.g., `src-tauri/src/commands/custom_command.rs`):
   ```rust
   use tauri::State;
   use crate::AppState;
   
   #[tauri::command]
   pub async fn my_command(
       param: String,
       state: State<'_, AppState>
   ) -> Result<String, String> {
       // Implementation
       Ok("success".to_string())
   }
   ```

2. **Register in `main.rs`**:
   ```rust
   fn main() {
       tauri::Builder::default()
           .invoke_handler(tauri::generate_handler![
               // ... existing commands
               my_command,
           ])
           .run(tauri::generate_context!())
           .expect("error while running tauri application");
   }
   ```

3. **Call from frontend**:
   ```typescript
   import { invoke } from '@tauri-apps/api/core';
   
   const result = await invoke<string>('my_command', { param: 'test' });
   ```

---

## Testing

### Run Rust Tests

```bash
cd src-tauri
cargo test
```

**Key test files**:
- `src/config/tests.rs` - JSONC parsing, merging, validation
- `tests/string_editing_tests.rs` - String option editing
- `tests/number_editing_tests.rs` - Number validation
- `tests/array_editing_tests.rs` - Array operations
- `tests/integration_tests.rs` - Full command flows

### Run Frontend Type Checking

```bash
bun run check
```

### Manual Testing Scenarios

**Priority 1 (P1): String Options**
1. Open app, locate `model` option (string type)
2. Edit value in text input, verify real-time update
3. Save changes, close app, reopen, verify persistence
4. Test enum option (e.g., `theme`), verify dropdown appears
5. Select from dropdown, save, verify correct value in opencode.json

**Priority 2 (P2): Formatter & MCP**
1. Navigate to `formatter` section
2. Expand formatter object, edit nested properties
3. Save, verify JSONC comments preserved
4. Test MCP server:
   - Click "Add MCP Server"
   - Fill form (server ID, command, args, env)
   - Save, verify entry in `mcp.servers`
   - Edit existing server, change command
   - Delete server, verify removal

**Priority 3 (P3): Numbers & Arrays**
1. Find number option, enter valid number, verify acceptance
2. Enter invalid number (out of range), verify validation error
3. Test array editing:
   - Add item to `formatter.arguments`
   - Remove item
   - Reorder items using up/down arrows
   - Save, verify order preserved

---

## Common Tasks

### Debugging Tauri Commands

**Enable Rust logging**:
```rust
// In src-tauri/src/main.rs
env_logger::init();

// In command
log::debug!("Command called with path: {}", option_path);
```

**View logs**: Terminal where `bun run tauri dev` is running

### Inspecting State

**Frontend (Svelte DevTools)**:
- Install Svelte DevTools browser extension
- Inspect `$state` variables in components

**Backend (Rust)**:
```rust
#[tauri::command]
pub async fn debug_state(state: State<'_, AppState>) -> Result<String, String> {
    let pending = state.pending_changes.lock().await;
    Ok(format!("{:?}", *pending))
}
```

### Hot Reload Behavior

- **Frontend changes**: Instant hot reload (Vite HMR)
- **Rust changes**: Requires rebuild (automatic with `tauri dev`)
- **Type changes**: Run `bun run check` to verify

---

## Architecture Decisions

### Why Hybrid Validation? (Research Decision 4)

**Client-side** (immediate feedback):
- Number type checking: `isNaN()` → instant feedback
- String length: debounced 300ms → meets SC-003 (<300ms)

**Server-side** (on blur):
- Pattern regex validation (complex, CPU-intensive)
- Enum constraint checks (requires schema lookup)
- Range validation (needs schema min/max)

**Rationale**: Balances UX (immediate feedback) with performance (avoids excessive Tauri command calls)

### Why Not Drag-and-Drop for Arrays? (Research Decision 3)

- Explicitly out of scope per spec (line 168)
- Up/down arrows simpler to implement (no drag event handling)
- Better keyboard accessibility
- Can be added later as progressive enhancement

### Why Schema Metadata Caching? (Research Decision 1)

- Build once at startup (~50-100ms)
- O(1) lookups thereafter (<1ms)
- Avoids re-parsing schema on every validation
- Scales to hundreds of options without performance degradation

---

## Performance Considerations

### Targets (from Success Criteria)

- **SC-003**: Validation feedback within 300ms ✅ (debounced client-side + cached server-side)
- **SC-002**: Save operations <1s for 200KB files ✅ (JSONC parsing optimized)
- **SC-010**: Handle 200KB configs without degradation ✅ (CST replace, not full re-parse)

### Bottlenecks

1. **JSONC parsing**: ~10-50ms (acceptable, happens on load/save only)
2. **Schema fetch**: ~100-500ms on first load (cached thereafter)
3. **Validation**: <1ms per field (cached schema lookups)

### Optimization Strategies

- Schema metadata cache (HashMap, O(1) lookups)
- Debounced validation (300ms) to avoid excessive Tauri calls
- CST value replacement (no full file re-parse on save)
- Pending changes batching (multiple edits → single save)

---

## Troubleshooting

### Problem: "Module has no exported member 'ConfigOption'"

**Cause**: TypeScript types not yet generated or stale

**Solution**:
1. Stop `tauri dev`
2. Run `bun run check` to regenerate types
3. Restart `tauri dev`

### Problem: Validation errors don't appear

**Check**:
1. Console for Tauri command errors
2. Verify `validate_option_value` is called (network tab in DevTools)
3. Check `validationErrors` state in Svelte DevTools

**Common cause**: `optionPath` mismatch between frontend and backend

### Problem: JSONC comments lost on save

**Check**:
1. Verify using `jsonc-parser` (not `serde_json` directly)
2. Ensure CST is used: `parse_to_value()` → modify → `to_string()`
3. Check tests in `src-tauri/src/config/tests.rs` for comment preservation

### Problem: Array reorder doesn't work

**Check**:
1. Verify `fromIndex` and `toIndex` are valid (< array length)
2. Check console for Tauri command errors
3. Verify frontend calls `reorder_array_item` correctly

---

## Further Reading

- **Tauri Documentation**: https://tauri.app/v1/guides/
- **Svelte 5 Runes**: https://svelte-5-preview.vercel.app/docs/runes
- **OpenCode Config Schema**: https://opencode.ai/config.json
- **OpenCode Config Docs**: https://opencode.ai/docs/config/

---

## Quick Reference

### Commands Cheat Sheet

| Task | Command |
|------|---------|
| Start dev server | `bun run tauri dev` |
| Type check | `bun run check` |
| Build for production | `bun run tauri build` |
| Run Rust tests | `cd src-tauri && cargo test` |
| Run specific test | `cargo test test_name` |
| Watch type checking | `bun run check:watch` |

### File Path Conventions

| Path | Purpose |
|------|---------|
| `src/routes/+page.svelte` | Main settings UI |
| `src/lib/components/*.svelte` | Reusable UI components |
| `src/lib/types.ts` | TypeScript type definitions |
| `src/lib/config-api.ts` | Frontend API wrappers |
| `src-tauri/src/commands/*.rs` | Tauri command implementations |
| `src-tauri/src/config/*.rs` | Config parsing/merging logic |
| `specs/002-*/` | Feature documentation |

### Type Mapping

| Schema Type | Rust Type | TypeScript Type | Component |
|-------------|-----------|----------------|-----------|
| `boolean` | `bool` | `boolean` | `ToggleSwitch` |
| `string` | `String` | `string` | `StringOption` |
| `number` | `f64` | `number` | `NumberOption` |
| `object` | `Map<String, Value>` | `Record<string, unknown>` | `ObjectOption` |
| `array` | `Vec<Value>` | `unknown[]` | `ArrayOption` |

---

## Next Steps

1. ✅ Read spec.md to understand user requirements
2. ✅ Review research.md for architecture decisions
3. ✅ Study data-model.md for data structures
4. ✅ Read contracts/tauri-commands.md for API contracts
5. ⏭️ Run `/speckit.tasks` to generate implementation task breakdown
6. ⏭️ Begin TDD implementation (Red-Green-Refactor)

---

**Ready to code!** 🚀

For questions or clarifications, refer to the spec and plan documents or consult the 001-toggle-options feature implementation for examples.
