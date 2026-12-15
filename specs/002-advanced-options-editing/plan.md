# Implementation Plan: Advanced Options Editing

**Branch**: `002-advanced-options-editing` | **Date**: 2025-11-18 | **Spec**: [spec.md](spec.md)  
**Input**: Feature specification from `/specs/002-advanced-options-editing/spec.md`

**Note**: This template is filled in by the `/speckit.plan` command. See `.specify/templates/commands/plan.md` for the execution workflow.

## Summary

Extend the OpenCode settings UI beyond boolean toggles to support editing string, number, object, and array configuration options. Users will be able to edit common string options (model, theme, mode) via text inputs and enum dropdowns, configure complex objects (formatters, MCP servers) through structured forms with add/edit/remove operations, and edit numeric options with validation. The application builds on the existing 001-toggle-options foundation, reusing JSONC parsing, schema validation, and file management infrastructure while adding type-specific UI components and nested object editing capabilities.

## Technical Context

**Language/Version**: Rust 1.75+ (backend), TypeScript 5.6+ strict mode (frontend)  
**Primary Dependencies**: Tauri 2, Svelte 5, SvelteKit, serde_json (Rust), jsonc-parser v0.23+ with CST feature, reqwest v0.12, tokio v1, dirs v5  
**Storage**: File system (`~/.config/opencode/opencode.json`, `./opencode.json`)  
**Testing**: cargo test (Rust backend), no frontend test runner configured yet  
**Target Platform**: Desktop (Linux, macOS, Windows via Tauri)  
**Project Type**: Tauri SPA (SSR disabled, adapter-static)  
**Performance Goals**: UI response <300ms for validation, file operations <1s for files up to 200KB  
**Constraints**: Must preserve JSONC comments and formatting for all value types, must validate against remote schema with type-specific rules  
**Scale/Scope**: Single-user desktop application, configuration files typically <200KB with nested objects up to 5 levels deep

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Verify compliance with `.specify/memory/constitution.md` principles:

- [x] **Type Safety**: All TypeScript uses explicit types (no `any` without justification)?
- [x] **Tauri Boundaries**: File system ops in Rust backend, frontend uses `#[tauri::command]` only?
- [x] **Svelte 5 Patterns**: Components use runes (`$state`, `$derived`, `$effect`), not legacy syntax?
- [x] **Configuration Integrity**: Validates against official schema, preserves JSONC format?
- [x] **Error Handling**: Rust uses `Result<T, E>`, TypeScript has try/catch, errors are actionable?
- [x] **Code Style**: Follows naming conventions (camelCase/snake_case/PascalCase per language)?
- [x] **Testing Strategy**: Defines unit/integration tests for critical configuration paths?

**Post-Design Constitution Check** (2025-11-18):
- ✅ All principles satisfied in design
- ✅ Data model uses explicit types throughout (see `data-model.md` - ConfigOption, ValidationConstraints, etc.)
- ✅ All file operations remain in Rust via Tauri commands (see `contracts/tauri-commands.md` - 13 new commands)
- ✅ Svelte components specified with runes pattern (see `research.md` Decision 2 & 4, `quickstart.md` examples)
- ✅ JSONC preservation via `jsonc-parser` CST for all value types (see `research.md` Decision 3)
- ✅ Rust `Result<T, E>` pattern for all commands with actionable error messages (see `contracts/tauri-commands.md` Error Handling section)
- ✅ Testing strategy defined: unit tests for validation/JSONC preservation, integration tests for CRUD operations (see `data-model.md` Testing Considerations, `quickstart.md` Testing section)

**Violations requiring justification**: None. All constitution principles are fully satisfied by extending the existing 001-toggle-options architecture with type-specific components and validation logic.

## Project Structure

### Documentation (this feature)

```text
specs/002-advanced-options-editing/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 output (/speckit.plan command)
├── data-model.md        # Phase 1 output (/speckit.plan command)
├── quickstart.md        # Phase 1 output (/speckit.plan command)
├── contracts/           # Phase 1 output (/speckit.plan command)
│   └── tauri-commands.md
└── tasks.md             # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

```text
src/
├── routes/
│   ├── +layout.ts
│   ├── +page.svelte          # Main settings page (updated for multi-type options)
│   └── components/
│       ├── ToggleSwitch.svelte       # Existing (boolean)
│       ├── StringOption.svelte       # NEW: Text input + enum dropdown
│       ├── NumberOption.svelte       # NEW: Numeric input with validation
│       ├── ObjectOption.svelte       # NEW: Expandable nested object editor
│       ├── ArrayOption.svelte        # NEW: Array item add/remove/reorder
│       ├── FormatterEditor.svelte    # NEW: Specialized formatter form
│       ├── McpServerEditor.svelte    # NEW: MCP server add/edit/remove
│       └── ValidationError.svelte    # NEW: Inline validation feedback
├── lib/
│   ├── types.ts              # TypeScript types (extended for multi-type options)
│   ├── config-api.ts         # Frontend API for Tauri commands (extended)
│   └── schema.ts             # Schema utilities (enum/pattern/constraint extraction)
└── app.html

src-tauri/
├── src/
│   ├── lib.rs
│   ├── main.rs
│   ├── config/
│   │   ├── mod.rs            # Config module (existing)
│   │   ├── loader.rs         # JSONC parsing (existing, reused)
│   │   ├── merger.rs         # Config merging logic (existing, reused)
│   │   ├── resolver.rs       # Context detection (existing, reused)
│   │   └── tests.rs          # Config tests (extended for new types)
│   ├── schema.rs             # Schema fetch/cache (existing, reused)
│   └── commands/             # Tauri commands (NEW commands added)
│       ├── get_all_options.rs        # NEW: Get options of all types
│       ├── update_option.rs          # NEW: Update any option type
│       ├── add_array_item.rs         # NEW: Add item to array
│       ├── remove_array_item.rs      # NEW: Remove item from array
│       ├── add_mcp_server.rs         # NEW: Add MCP server config
│       ├── update_mcp_server.rs      # NEW: Update MCP server
│       ├── remove_mcp_server.rs      # NEW: Remove MCP server
│       └── validate_option.rs        # NEW: Type-specific validation
└── tests/
    ├── string_editing_tests.rs       # NEW: String/enum validation
    ├── number_editing_tests.rs       # NEW: Number constraint tests
    ├── object_editing_tests.rs       # NEW: Nested object operations
    ├── array_editing_tests.rs        # NEW: Array manipulation tests
    └── integration_tests.rs          # EXTENDED: Multi-type scenarios
```

**Structure Decision**: This feature extends the existing Tauri SPA architecture from 001-toggle-options. The frontend adds type-specific Svelte 5 components (StringOption, NumberOption, ObjectOption, ArrayOption) and specialized forms (FormatterEditor, McpServerEditor). The Rust backend reuses existing JSONC parsing, schema validation, and config merging infrastructure while adding new Tauri commands for type-specific operations. All new components follow Svelte 5 runes patterns, and all file operations remain in Rust per Tauri boundaries.

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

No violations identified. All principles are satisfied by extending the proven 001-toggle-options architecture.

## Phase 0: Research & Technology Decisions

### Research Tasks Required

1. **Schema Type Inspection**
   - **Question**: How to extract enum values, patterns, min/max constraints from JSON Schema for runtime validation?
   - **Options to evaluate**:
     - Parse schema properties directly in Rust
     - Use JSON Schema validation library (e.g., `jsonschema` crate)
     - Cache extracted metadata per option type
   - **Criteria**: Correctness, performance, ease of maintenance
   - **Note**: This builds on existing schema fetch/cache from 001-toggle-options

2. **Nested Object Editing UX Pattern**
   - **Question**: What's the best UI pattern for editing nested objects like `agent.build.model` or formatter configs?
   - **Options to evaluate**:
     - Expandable/collapsible sections with breadcrumb navigation
     - Modal forms for complex objects
     - Inline editing with dotted-path labels
     - Tree view with recursive component rendering
   - **Criteria**: Usability for 3-5 nesting levels, visual clarity, implementation complexity

3. **Array Item Management**
   - **Question**: How to handle array editing (add/remove/reorder) with type preservation?
   - **Options to evaluate**:
     - List with add/delete buttons (no reorder)
     - Drag-and-drop reordering (out of scope per spec)
     - Up/down arrow buttons for reordering
     - Index-based operations vs. item-based operations
   - **Criteria**: User experience, JSONC format preservation, implementation simplicity

4. **Type-Specific Validation Timing**
   - **Question**: When to run validation: on every keystroke, on blur, on save attempt?
   - **Options to evaluate**:
     - Debounced validation on input (300ms)
     - Validation on blur (field loses focus)
     - Validation only on save attempt
     - Hybrid approach (basic checks on blur, full validation on save)
   - **Criteria**: User experience (SC-003: <300ms feedback), backend load, error messaging clarity

### Research Output Location

Results will be documented in `specs/002-advanced-options-editing/research.md` with the following structure:

```markdown
# Research Findings: Advanced Options Editing

## Decision 1: Schema Type Inspection
- **Chosen**: [approach]
- **Rationale**: [why chosen]
- **Alternatives considered**: [what else evaluated]

## Decision 2: Nested Object Editing UX Pattern
[same structure]

## Decision 3: Array Item Management
[same structure]

## Decision 4: Type-Specific Validation Timing
[same structure]
```

## Phase 1: Design & Contracts

*Executed after Phase 0 research completes*

### Data Model

Extract from spec entities + research findings → `data-model.md`:

**ConfigOption** (Extended from 001-toggle-options):
- `path: string` - Full path (e.g., "model", "agent.build.model", "mcp.servers.myserver")
- `label: string` - Human-readable name
- `value: ConfigValue` - Enum: Boolean(bool), String(String), Number(f64), Object(Map), Array(Vec), Null
- `value_type: ValueType` - Enum: Boolean, String, Number, Object, Array, Null
- `description: string` - From schema
- `source: ConfigSource` - Enum: Global, Project, Custom, Merged, Default
- `validation: ValidationConstraints` - Type-specific constraints

**ValidationConstraints**:
- `required: bool` - Whether field is required
- `enum_values: Option<Vec<String>>` - For enum-constrained strings
- `pattern: Option<String>` - Regex pattern for strings
- `min_value: Option<f64>` - Minimum for numbers
- `max_value: Option<f64>` - Maximum for numbers
- `min_length: Option<usize>` - Minimum array/string length
- `max_length: Option<usize>` - Maximum array/string length

**McpServerConfig** (NEW entity):
- `server_id: string` - Unique identifier for server
- `command: string` - Executable command
- `arguments: Vec<String>` - Command arguments
- `env: HashMap<String, String>` - Environment variables
- `metadata: Option<serde_json::Value>` - Additional server-specific config

**FormatterConfig** (NEW entity):
- `enabled: bool` - Whether formatter is enabled
- `command: Option<String>` - Formatter executable path
- `arguments: Option<Vec<String>>` - Formatter arguments
- `extensions: Option<Vec<String>>` - File extensions to format
- `custom_properties: Option<serde_json::Value>` - Formatter-specific options

**ArrayItem**:
- `index: usize` - Position in array
- `value: ConfigValue` - Item value (can be string, number, or object)
- `item_type: ValueType` - Type of items in this array

### API Contracts

All contracts use Tauri command pattern (`#[tauri::command]` in Rust, invoked via `@tauri-apps/api/core`).

**File**: `contracts/tauri-commands.md`

```rust
// Get all configuration options (all types, not just booleans)
#[tauri::command]
async fn get_all_options() -> Result<Vec<ConfigOption>, String>

// Update a configuration option of any type
#[tauri::command]
async fn update_option(
    option_path: String,
    new_value: serde_json::Value
) -> Result<(), String>

// Validate a specific option value before saving
#[tauri::command]
async fn validate_option_value(
    option_path: String,
    value: serde_json::Value
) -> Result<ValidationResult, String>

// Get validation constraints for an option
#[tauri::command]
async fn get_validation_constraints(
    option_path: String
) -> Result<ValidationConstraints, String>

// Array operations
#[tauri::command]
async fn add_array_item(
    array_path: String,
    item: serde_json::Value,
    position: Option<usize>  // None = append
) -> Result<(), String>

#[tauri::command]
async fn remove_array_item(
    array_path: String,
    index: usize
) -> Result<(), String>

#[tauri::command]
async fn reorder_array_item(
    array_path: String,
    from_index: usize,
    to_index: usize
) -> Result<(), String>

// MCP server operations
#[tauri::command]
async fn add_mcp_server(
    server_id: String,
    config: McpServerConfig
) -> Result<(), String>

#[tauri::command]
async fn update_mcp_server(
    server_id: String,
    config: McpServerConfig
) -> Result<(), String>

#[tauri::command]
async fn remove_mcp_server(
    server_id: String
) -> Result<(), String>

#[tauri::command]
async fn get_mcp_servers() -> Result<HashMap<String, McpServerConfig>, String>

// Reused from 001-toggle-options
#[tauri::command]
async fn load_configuration() -> Result<MergedConfiguration, String>

#[tauri::command]
async fn save_configuration() -> Result<SaveResult, String>

#[tauri::command]
async fn get_project_context() -> Result<ProjectContext, String>
```

**TypeScript Types** (extended in `src/lib/types.ts`):

```typescript
// Extended from 001-toggle-options
type ConfigValueType = 'boolean' | 'string' | 'number' | 'object' | 'array' | 'null';

type ConfigValue = 
  | boolean 
  | string 
  | number 
  | Record<string, unknown> 
  | unknown[] 
  | null;

interface ConfigOption {
  path: string;              // e.g., "model", "mcp.servers.myserver"
  label: string;             // Human-readable name
  value: ConfigValue;
  valueType: ConfigValueType;
  description: string;
  source: 'global' | 'project' | 'custom' | 'merged' | 'default';
  validation: ValidationConstraints;
}

interface ValidationConstraints {
  required: boolean;
  enumValues?: string[];     // For enum-constrained strings
  pattern?: string;          // Regex pattern for strings
  minValue?: number;         // Minimum for numbers
  maxValue?: number;         // Maximum for numbers
  minLength?: number;        // Minimum array/string length
  maxLength?: number;        // Maximum array/string length
}

interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
}

interface ValidationError {
  fieldPath: string;
  message: string;
  errorType: 'required' | 'pattern' | 'range' | 'type' | 'enum';
}

interface McpServerConfig {
  serverId: string;
  command: string;
  arguments: string[];
  env: Record<string, string>;
  metadata?: Record<string, unknown>;
}

interface FormatterConfig {
  enabled: boolean;
  command?: string;
  arguments?: string[];
  extensions?: string[];
  customProperties?: Record<string, unknown>;
}

interface ArrayItem {
  index: number;
  value: ConfigValue;
  itemType: ConfigValueType;
}
```

### Quickstart Guide

**File**: `quickstart.md`

```markdown
# Advanced Options Editing Feature - Developer Quickstart

## Architecture Overview

This feature extends 001-toggle-options to support editing all configuration option types:
- **String options**: Text inputs with enum dropdowns (e.g., model, theme, mode)
- **Number options**: Numeric inputs with min/max validation
- **Object options**: Expandable nested editors (e.g., formatters, MCP servers)
- **Array options**: Item add/remove/reorder interfaces

**Frontend (Svelte 5)**: Type-specific UI components using runes  
**Backend (Rust)**: Reuses existing JSONC parsing/validation, adds new commands  
**Communication**: Tauri commands via `@tauri-apps/api/core`

## Key Files

**Frontend**:
- `src/routes/+page.svelte` - Updated to render multi-type options
- `src/lib/components/StringOption.svelte` - Text input + enum dropdown
- `src/lib/components/NumberOption.svelte` - Numeric input with validation
- `src/lib/components/ObjectOption.svelte` - Nested object editor
- `src/lib/components/ArrayOption.svelte` - Array item management
- `src/lib/components/FormatterEditor.svelte` - Specialized formatter form
- `src/lib/components/McpServerEditor.svelte` - MCP server management UI
- `src/lib/schema.ts` - Schema utilities (enum/constraint extraction)

**Backend**:
- `src-tauri/src/commands/*` - New Tauri commands for multi-type operations
- `src-tauri/src/config/` - Reused from 001-toggle-options (no changes)
- `src-tauri/src/schema.rs` - Reused from 001-toggle-options (no changes)

## Development Workflow

1. Start Tauri dev: `bun run tauri dev`
2. Make changes to frontend or backend
3. Hot reload applies automatically
4. Run tests: `cd src-tauri && cargo test`
5. Type check: `bun run check`

## Testing Approach

**Rust Unit Tests**:
- Test type-specific option parsing (string, number, object, array)
- Test validation constraint extraction from schema
- Test array operations (add/remove/reorder) with format preservation
- Test nested object updates with JSONC preservation

**Integration Tests**:
- Test full command flow for each option type (load → modify → save)
- Test MCP server CRUD operations
- Test formatter config editing
- Test validation error scenarios for each type

**Manual Testing Scenarios**:
1. Edit string option with enum (e.g., `theme` or `mode`)
2. Edit string option with free text (e.g., `model`)
3. Edit number option with constraints
4. Add/edit/remove MCP server configuration
5. Edit formatter configuration with nested properties
6. Add/remove items from array options
7. Test deeply nested objects (e.g., `agent.build.model`)
8. Verify JSONC comment preservation for all types
```

### Agent Context Update

After completing Phase 1 design, run:
```bash
.specify/scripts/bash/update-agent-context.sh opencode
```

This will update `AGENTS.md` with:
- No new technologies (reuses 001-toggle-options stack)
- New feature: 002-advanced-options-editing

## Phase 2: Task Breakdown

*NOT executed by `/speckit.plan` command - requires separate `/speckit.tasks` command*

Task breakdown will be generated in `tasks.md` using TDD methodology after design is approved.

## Next Steps

After this plan is reviewed and approved:

1. ✅ Execute Phase 0 research (documented in `research.md`)
2. ✅ Execute Phase 1 design (documented in `data-model.md`, `contracts/`, `quickstart.md`)
3. ✅ Update agent context
4. ⏭️  Run `/speckit.tasks` to generate implementation task breakdown
5. ⏭️  Begin implementation following TDD approach

---

**Status**: ✅ Phase 0 & Phase 1 Complete - Ready for `/speckit.tasks`
