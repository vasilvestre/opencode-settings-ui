# Implementation Plan: Toggle Options

**Branch**: `001-toggle-options` | **Date**: 2025-11-18 | **Spec**: [spec.md](spec.md)  
**Input**: Feature specification from `/specs/001-toggle-options/spec.md`

**Note**: This template is filled in by the `/speckit.plan` command. See `.specify/templates/commands/plan.md` for the execution workflow.

## Summary

Enable users to toggle boolean configuration options in OpenCode settings through a desktop UI. The application will read `opencode.json` files (supporting JSONC format), display boolean options with toggle switches, validate changes against the OpenCode schema, and save modifications back to the appropriate configuration file (global or project-local) based on launch context.

## Technical Context

**Language/Version**: Rust 1.75+ (backend), TypeScript 5.6+ strict mode (frontend)  
**Primary Dependencies**: Tauri 2, Svelte 5, SvelteKit, serde_json (Rust), jsonc-parser v0.23+ with CST feature, reqwest v0.12, tokio v1, dirs v5  
**Storage**: File system (`~/.config/opencode/opencode.json`, `./opencode.json`)  
**Testing**: cargo test (Rust backend), no frontend test runner configured yet  
**Target Platform**: Desktop (Linux, macOS, Windows via Tauri)  
**Project Type**: Tauri SPA (SSR disabled, adapter-static)  
**Performance Goals**: UI response <200ms, file operations <1s for files up to 100KB  
**Constraints**: Must preserve JSONC comments and formatting, must validate against remote schema  
**Scale/Scope**: Single-user desktop application, configuration files typically <100KB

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
- ✅ Data model uses explicit types throughout (see `data-model.md`)
- ✅ All file operations in Rust via Tauri commands (see `contracts/tauri-commands.md`)
- ✅ Svelte components specified with runes pattern (see `quickstart.md`)
- ✅ JSONC preservation via `jsonc-parser` CST (see `research.md`)
- ✅ Rust `Result<T, E>` pattern for all commands (see `contracts/tauri-commands.md`)
- ✅ Testing strategy defined: unit tests for JSONC parsing/merging, integration tests for file ops (see `quickstart.md`)

**Violations requiring justification**: None. All constitution principles are fully satisfied by the design.

## Project Structure

### Documentation (this feature)

```text
specs/001-toggle-options/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 output (/speckit.plan command)
├── data-model.md        # Phase 1 output (/speckit.plan command)
├── quickstart.md        # Phase 1 output (/speckit.plan command)
├── contracts/           # Phase 1 output (/speckit.plan command)
└── tasks.md             # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

```text
src/
├── routes/
│   ├── +layout.ts
│   ├── +page.svelte          # Main settings page
│   └── components/
│       ├── ToggleSwitch.svelte
│       ├── ConfigOption.svelte
│       └── ErrorMessage.svelte
├── lib/
│   ├── types.ts              # TypeScript types for config options
│   └── config-service.ts     # Frontend service for Tauri commands
└── app.html

src-tauri/
├── src/
│   ├── lib.rs
│   ├── main.rs
│   ├── config/
│   │   ├── mod.rs            # Config module
│   │   ├── parser.rs         # JSONC parsing
│   │   ├── schema.rs         # Schema validation
│   │   ├── merger.rs         # Config merging logic
│   │   └── context.rs        # Project context detection
│   └── commands/
│       ├── mod.rs
│       ├── load_config.rs    # Load and merge configs
│       ├── save_config.rs    # Save with format preservation
│       └── validate_config.rs # Schema validation
└── tests/
    ├── config_parsing_tests.rs
    ├── schema_validation_tests.rs
    └── integration_tests.rs
```

**Structure Decision**: This is a Tauri SPA with clear frontend/backend separation. The `src/` directory contains the Svelte 5 frontend (SvelteKit with SSR disabled), while `src-tauri/` contains the Rust backend. All file operations, JSONC parsing, and schema validation occur in Rust and are exposed via Tauri commands. The frontend focuses on UI state management using Svelte 5 runes.

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

No violations identified. All principles can be satisfied with the proposed architecture.

## Phase 0: Research & Technology Decisions

### Research Tasks Required

1. **JSONC Parser Selection** (from Technical Context "NEEDS CLARIFICATION")
   - **Question**: Which Rust library best preserves comments and formatting when parsing and serializing JSONC?
   - **Options to evaluate**:
     - `json-comments` crate
     - `jsonc-parser` crate
     - `serde_json` with custom preprocessing
     - Manual comment extraction/restoration
   - **Criteria**: Comment preservation, formatting preservation, error reporting quality, maintenance status

2. **OpenCode Schema Access**
   - **Question**: How to fetch and cache the OpenCode schema (https://opencode.ai/config.json)?
   - **Options to evaluate**:
     - HTTP request on app startup with caching
     - Bundled schema with update mechanism
     - On-demand fetch per validation
   - **Criteria**: Offline support, schema freshness, error handling for network failures

3. **Project Context Detection**
   - **Question**: What's the most reliable way to detect project context in a Tauri app?
   - **Options to evaluate**:
     - Check `current_exe()` parent directories for `.git` or `opencode.json`
     - Use environment variables or command-line args
     - Let user manually select project directory
   - **Criteria**: Reliability across platforms, alignment with OpenCode CLI behavior

4. **Configuration Merging Strategy**
   - **Question**: Should merging logic live in Rust or frontend, and what's the merge algorithm?
   - **Research needed**: OpenCode's documented merge semantics (custom > project > global, deep merge rules)
   - **Criteria**: Correctness, testability, performance

### Research Output Location

Results will be documented in `specs/001-toggle-options/research.md` with the following structure:

```markdown
# Research Findings: Toggle Options

## Decision 1: JSONC Parser
- **Chosen**: [library name]
- **Rationale**: [why chosen]
- **Alternatives considered**: [what else evaluated]

## Decision 2: OpenCode Schema Access
[same structure]

## Decision 3: Project Context Detection
[same structure]

## Decision 4: Configuration Merging
[same structure]
```

## Phase 1: Design & Contracts

*Executed after Phase 0 research completes*

### Data Model

Extract from spec entities + research findings → `data-model.md`:

**Configuration Option**:
- `name: string` - Option identifier (e.g., "autoupdate")
- `value: boolean` - Current value
- `data_type: DataType` - Enum: Boolean, String, Number, Object, Array
- `description: string` - From schema
- `default_value: Option<boolean>` - Schema default
- `source: ConfigSource` - Enum: Global, Project, Custom, Merged
- `schema_path: string` - JSON path in schema (e.g., "$.autoupdate")

**Configuration File**:
- `file_path: PathBuf` - Absolute path to opencode.json
- `raw_content: String` - Original file content with comments
- `parsed_json: serde_json::Value` - Parsed JSON structure
- `validation_status: ValidationStatus` - Enum: Valid, Invalid(Vec<Error>)
- `last_modified: SystemTime` - File modification timestamp

**Configuration Schema**:
- `schema_url: String` - https://opencode.ai/config.json
- `schema_content: serde_json::Value` - Parsed JSON Schema
- `cached_at: Option<SystemTime>` - When schema was cached
- `version: Option<String>` - Schema version if available

**Config Source** (Enum):
- `Global` - ~/.config/opencode/opencode.json
- `Project` - ./opencode.json (project-local)
- `Custom` - Via OPENCODE_CONFIG env var
- `Merged` - Computed from multiple sources

**Validation Status** (Enum):
- `Valid`
- `Invalid(Vec<ValidationError>)` where ValidationError contains field path, message, error type

### API Contracts

All contracts use Tauri command pattern (`#[tauri::command]` in Rust, invoked via `@tauri-apps/api/core`).

**File**: `contracts/tauri-commands.md`

```rust
// Load configuration from all sources and return merged view
#[tauri::command]
async fn load_configuration() -> Result<MergedConfiguration, String>

// Get list of all boolean configuration options
#[tauri::command]
async fn get_boolean_options() -> Result<Vec<ConfigOption>, String>

// Toggle a specific boolean option
#[tauri::command]
async fn toggle_option(option_name: String, new_value: bool) -> Result<(), String>

// Save pending changes to appropriate config file
#[tauri::command]
async fn save_configuration() -> Result<SaveResult, String>

// Validate current configuration against schema
#[tauri::command]
async fn validate_configuration() -> Result<ValidationResult, String>

// Get current project context (determines which file to save to)
#[tauri::command]
async fn get_project_context() -> Result<ProjectContext, String>

// Fetch and cache OpenCode schema
#[tauri::command]
async fn fetch_schema() -> Result<(), String>
```

**TypeScript Types** (generated in `src/lib/types.ts`):

```typescript
interface ConfigOption {
  name: string;
  value: boolean;
  dataType: 'boolean' | 'string' | 'number' | 'object' | 'array';
  description: string;
  defaultValue?: boolean;
  source: 'global' | 'project' | 'custom' | 'merged';
  schemaPath: string;
}

interface MergedConfiguration {
  options: ConfigOption[];
  globalPath: string | null;
  projectPath: string | null;
  customPath: string | null;
}

interface ProjectContext {
  isInProject: boolean;
  projectRoot?: string;
  targetConfigPath: string; // Where saves will go
}

interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
}

interface ValidationError {
  fieldPath: string;
  message: string;
  errorType: string;
}

interface SaveResult {
  success: boolean;
  savedPath: string;
  error?: string;
}
```

### Quickstart Guide

**File**: `quickstart.md`

```markdown
# Toggle Options Feature - Developer Quickstart

## Architecture Overview

**Frontend (Svelte 5)**: UI components using runes for state management  
**Backend (Rust)**: All file I/O, JSONC parsing, schema validation  
**Communication**: Tauri commands via `@tauri-apps/api/core`

## Key Files

- `src/routes/+page.svelte` - Main settings page
- `src-tauri/src/commands/` - Tauri command implementations
- `src-tauri/src/config/` - Config parsing, validation, merging

## Development Workflow

1. Start Tauri dev: `bun run tauri dev`
2. Make changes to frontend or backend
3. Hot reload applies automatically
4. Run tests: `cd src-tauri && cargo test`

## Testing Approach

**Rust Unit Tests**:
- Test JSONC parsing with comment preservation
- Test schema validation against various inputs
- Test config merging logic

**Integration Tests**:
- Test full command flow (load → modify → save)
- Test file system error scenarios
- Test schema validation integration

**Manual Testing**:
- Create test config files with various formats
- Test project vs. global context detection
- Verify comment preservation after save
```

### Agent Context Update

After completing Phase 1 design, run:
```bash
.specify/scripts/bash/update-agent-context.sh opencode
```

This will update `AGENTS.md` with the new technologies and architectural decisions from this plan.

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

**Status**: Ready for Phase 0 research
