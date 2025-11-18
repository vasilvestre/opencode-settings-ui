# Tasks: Toggle Options

**Input**: Design documents from `/specs/001-toggle-options/`  
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/tauri-commands.md

**Tests**: No explicit test requirements found in specification - tests not generated

**Constitution Compliance**: Ensure tasks align with `.specify/memory/constitution.md` principles:
- Type safety (explicit TypeScript types)
- Tauri architecture boundaries (Rust commands, frontend via API)
- Svelte 5 patterns (runes, not legacy syntax)
- Configuration integrity (schema validation, JSONC preservation)
- Error handling (Result types, try/catch, actionable messages)

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- Tauri SPA structure: `src/` (frontend), `src-tauri/` (backend)
- Frontend paths: `src/routes/`, `src/lib/`
- Backend paths: `src-tauri/src/`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Project initialization and Rust/Tauri configuration

- [ ] T001 Update src-tauri/Cargo.toml with required dependencies: jsonc-parser v0.23 with cst feature, reqwest v0.12 with json feature, tokio v1 with rt-multi-thread feature, dirs v5
- [ ] T002 Create fallback schema file at src-tauri/resources/config-schema.json (copy from https://opencode.ai/config.json or create minimal fallback)
- [ ] T003 Update src-tauri/build.rs to download OpenCode schema at build time per research.md decision

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core data structures and modules that ALL user stories depend on

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [ ] T004 [P] Create src-tauri/src/models/mod.rs module declaration file
- [ ] T005 [P] Implement DataType and ConfigSource enums in src-tauri/src/models/config_option.rs per data-model.md
- [ ] T006 [P] Implement ConfigOption struct in src-tauri/src/models/config_option.rs with serde serialization per data-model.md
- [ ] T007 [P] Implement ValidationStatus and ValidationError types in src-tauri/src/models/config_file.rs per data-model.md
- [ ] T008 [P] Implement ConfigFile struct with systemtime_serde module in src-tauri/src/models/config_file.rs per data-model.md
- [ ] T009 [P] Implement ConfigSchema struct with helper methods (get_description, get_default, get_type) in src-tauri/src/models/schema.rs per data-model.md
- [ ] T010 [P] Implement ProjectContext struct with global() and project() constructors in src-tauri/src/models/context.rs per data-model.md
- [ ] T011 [P] Implement MergedConfiguration struct with boolean_options() method in src-tauri/src/models/merged_config.rs per data-model.md
- [ ] T012 [P] Implement SaveResult struct in src-tauri/src/models/save_result.rs per data-model.md
- [ ] T013 Create src-tauri/src/config/mod.rs module declaration file
- [ ] T014 Implement deep_merge function in src-tauri/src/config/merger.rs per research.md (deep merge with array replacement and null override semantics)
- [ ] T015 Create SchemaManager struct in src-tauri/src/managers/schema_manager.rs with in-memory cache, bundled schema loading, and background update capability per research.md
- [ ] T016 Create ConfigManager struct in src-tauri/src/managers/config_manager.rs with pending_changes HashMap, is_dirty flag, and current_context per contracts
- [ ] T017 [P] Create TypeScript type definitions in src/lib/types.ts matching all Rust structs (ConfigOption, ConfigFile, ProjectContext, MergedConfiguration, SaveResult, ValidationResult, ValidationError, ConfigSchema) per data-model.md

**Checkpoint**: Foundation ready - user story implementation can now begin in parallel

---

## Phase 3: User Story 1 - Enable/Disable Configuration Options (Priority: P1) 🎯 MVP

**Goal**: Users can load their opencode.json configuration, see all boolean options with current values, toggle them, and save changes back to the appropriate file (global or project-local) based on launch context.

**Independent Test**: Launch the app, display a list of boolean configuration options from the current opencode.json file, toggle any option, and verify the change persists in the configuration file. Delivers immediate value by making configuration changes accessible to non-technical users.

### Backend - Configuration Loading & Context Detection for US1

- [ ] T018 [P] [US1] Implement find_git_root helper in src-tauri/src/config/context.rs to walk directory tree looking for .git or opencode.json per research.md
- [ ] T019 [P] [US1] Implement ProjectContext detection logic in src-tauri/src/config/context.rs checking CLI args, OPENCODE_SETTINGS_PROJECT env var, and saved preferences per research.md
- [ ] T020 [P] [US1] Implement JSONC parser wrapper in src-tauri/src/config/parser.rs using jsonc-parser with CST per research.md
- [ ] T021 [US1] Implement config file loader in src-tauri/src/config/loader.rs to read global (~/.config/opencode/opencode.json), project (./opencode.json), and custom (OPENCODE_CONFIG env var) files
- [ ] T022 [US1] Implement config merger in src-tauri/src/config/loader.rs using deep_merge to combine global → project → custom per research.md precedence rules

### Backend - Tauri Commands for US1

- [ ] T023 [US1] Create src-tauri/src/commands/mod.rs module declaration file
- [ ] T024 [US1] Implement get_project_context Tauri command in src-tauri/src/commands/context.rs per contracts/tauri-commands.md
- [ ] T025 [US1] Implement load_merged_configuration Tauri command in src-tauri/src/commands/load.rs per contracts/tauri-commands.md (detect context, load files, merge, extract options, enrich with schema)
- [ ] T026 [US1] Implement get_boolean_options Tauri command in src-tauri/src/commands/load.rs per contracts/tauri-commands.md (call load_merged_configuration and filter to boolean dataType)
- [ ] T027 [US1] Implement toggle_option Tauri command in src-tauri/src/commands/toggle.rs per contracts/tauri-commands.md (update pending_changes in ConfigManager state)
- [ ] T028 [US1] Implement save_configuration Tauri command in src-tauri/src/commands/save.rs per contracts/tauri-commands.md (use jsonc-parser CST to preserve comments/formatting, validate, write to target file)
- [ ] T029 [US1] Implement discard_changes Tauri command in src-tauri/src/commands/toggle.rs per contracts/tauri-commands.md (clear pending_changes)

### Backend - Main Application Setup for US1

- [ ] T030 [US1] Register ConfigManager and SchemaManager in src-tauri/src/lib.rs using .manage()
- [ ] T031 [US1] Register all Tauri commands in src-tauri/src/lib.rs invoke_handler (get_project_context, load_merged_configuration, get_boolean_options, toggle_option, save_configuration, discard_changes)
- [ ] T032 [US1] Add setup hook in src-tauri/src/lib.rs to trigger background schema update on app startup per research.md

### Frontend - Service Layer for US1

- [ ] T033 [P] [US1] Create config service wrapper in src/lib/config-service.ts with typed functions for all US1 Tauri commands (getProjectContext, getBooleanOptions, toggleOption, saveConfiguration, discardChanges)

### Frontend - UI Components for US1

- [ ] T034 [P] [US1] Create ToggleSwitch component in src/routes/components/ToggleSwitch.svelte using Svelte 5 runes (accepts name, value, disabled, onChange props)
- [ ] T035 [P] [US1] Create ConfigOption component in src/routes/components/ConfigOption.svelte using Svelte 5 runes (displays option name, description, source badge, and ToggleSwitch)
- [ ] T036 [P] [US1] Create ErrorMessage component in src/routes/components/ErrorMessage.svelte using Svelte 5 runes (displays error text with appropriate styling)
- [ ] T037 [US1] Implement main settings page in src/routes/+page.svelte using Svelte 5 runes: $state for options/context/pendingChanges, onMount to load data, handleToggle to call toggleOption, handleSave to call saveConfiguration
- [ ] T038 [US1] Add context display UI in src/routes/+page.svelte showing current mode (Global or Project: name) and target config path per FR-014

**Checkpoint**: At this point, User Story 1 should be fully functional - users can load config, toggle boolean options, see changes immediately in UI, and save to correct file based on context

---

## Phase 4: User Story 2 - Distinguish Option Types (Priority: P2)

**Goal**: Users can easily distinguish which configuration options are toggleable (boolean) versus those requiring other input methods, preventing confusion and errors.

**Independent Test**: Open the settings UI with a configuration file containing mixed data types (booleans, strings, numbers, objects) and verify that only boolean options show toggle switches while other types are displayed differently or filtered out.

### Backend for US2

- [ ] T039 [US2] Implement get_all_options Tauri command in src-tauri/src/commands/load.rs per contracts/tauri-commands.md (returns ALL options including non-boolean)

### Frontend for US2

- [ ] T040 [P] [US2] Add getAllOptions function to src/lib/config-service.ts
- [ ] T041 [P] [US2] Create NonBooleanOption component in src/routes/components/NonBooleanOption.svelte using Svelte 5 runes (displays option name, type, value in read-only format with visual distinction from toggles)
- [ ] T042 [US2] Add "View All Options" toggle in src/routes/+page.svelte to switch between boolean-only view and all-options view
- [ ] T043 [US2] Update option list rendering in src/routes/+page.svelte to conditionally render ConfigOption (for boolean) or NonBooleanOption (for other types) based on dataType

**Checkpoint**: At this point, User Stories 1 AND 2 should both work - users can toggle boolean options AND see non-boolean options with clear visual distinction

---

## Phase 5: User Story 3 - Handle Missing or Invalid Configuration (Priority: P3)

**Goal**: Users receive clear, actionable feedback when configuration files are missing, invalid, or contain errors, enabling self-service resolution rather than seeing a broken interface.

**Independent Test**: Attempt to open the settings UI when no opencode.json exists, or when the file contains invalid JSONC syntax, and verify that clear error messages or helpful prompts are displayed.

### Backend for US3

- [ ] T044 [P] [US3] Implement validate_configuration Tauri command in src-tauri/src/commands/validate.rs per contracts/tauri-commands.md (validate merged config against schema, return ValidationResult)
- [ ] T045 [P] [US3] Add JSONC parse error detection in src-tauri/src/config/parser.rs with detailed error messages including line/column location
- [ ] T046 [US3] Update load_merged_configuration in src-tauri/src/commands/load.rs to handle missing files gracefully and return partial config with error metadata

### Frontend for US3

- [ ] T047 [P] [US3] Add validateConfiguration function to src/lib/config-service.ts
- [ ] T048 [P] [US3] Create ValidationErrors component in src/routes/components/ValidationErrors.svelte using Svelte 5 runes (displays list of validation errors with field paths and messages)
- [ ] T049 [P] [US3] Create EmptyState component in src/routes/components/EmptyState.svelte using Svelte 5 runes (displays helpful message when no config file exists with action button to create default config)
- [ ] T050 [US3] Add error handling in src/routes/+page.svelte onMount to catch loading errors and display appropriate ErrorMessage or EmptyState
- [ ] T051 [US3] Add validation check before save in src/routes/+page.svelte handleSave, display ValidationErrors component if validation fails
- [ ] T052 [US3] Add try/catch around saveConfiguration call in src/routes/+page.svelte with user-friendly error display for file permission and IO errors

**Checkpoint**: All user stories should now be independently functional - users can toggle options (US1), distinguish types (US2), and receive clear feedback on errors (US3)

---

## Phase 6: Additional Commands & Polish

**Purpose**: Supporting commands and cross-cutting improvements

### Backend Additional Commands

- [ ] T053 [P] Implement set_project_context Tauri command in src-tauri/src/commands/context.rs per contracts/tauri-commands.md (allows switching between global and project mode via UI)
- [ ] T054 [P] Implement get_config_schema Tauri command in src-tauri/src/commands/schema.rs per contracts/tauri-commands.md (returns cached or bundled schema)
- [ ] T055 [P] Implement update_config_schema Tauri command in src-tauri/src/commands/schema.rs per contracts/tauri-commands.md (triggers background schema update)

### Frontend Additional Features

- [ ] T056 [P] Add setProjectContext function to src/lib/config-service.ts
- [ ] T057 [P] Add getConfigSchema and updateConfigSchema functions to src/lib/config-service.ts
- [ ] T058 Create context switcher UI in src/routes/+page.svelte with button to toggle between Global and Project modes, triggering file picker for project selection
- [ ] T059 [P] Add "Check for Schema Updates" button in src/routes/+page.svelte that calls updateConfigSchema

### Polish & Documentation

- [ ] T060 [P] Add loading states and spinners in src/routes/+page.svelte during async operations (loading config, saving, validating)
- [ ] T061 [P] Add success toast/notification in src/routes/+page.svelte after successful save showing saved file path
- [ ] T062 [P] Add unsaved changes warning in src/routes/+page.svelte when user attempts to close app or switch context with pending changes
- [ ] T063 [P] Verify all UI text follows constitution naming conventions (camelCase TypeScript, PascalCase components)
- [ ] T064 Run quickstart.md validation: verify app starts with `bun run tauri dev`, test manual scenarios (load, toggle, save, error handling)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies - can start immediately
- **Foundational (Phase 2)**: Depends on Setup completion - BLOCKS all user stories
- **User Stories (Phase 3, 4, 5)**: All depend on Foundational phase completion
  - User stories can then proceed in parallel (if staffed)
  - Or sequentially in priority order (P1 → P2 → P3)
- **Polish (Phase 6)**: Depends on US1 (core functionality) being complete; US2 and US3 are optional but recommended

### User Story Dependencies

- **User Story 1 (P1)**: Can start after Foundational (Phase 2) - No dependencies on other stories
- **User Story 2 (P2)**: Can start after Foundational (Phase 2) - Uses same backend as US1, adds frontend filtering/display
- **User Story 3 (P3)**: Can start after Foundational (Phase 2) - Adds error handling to US1 flows but doesn't block core functionality

### Within Each User Story

- Backend models/modules before commands
- Commands before frontend service layer
- Service layer before UI components
- Individual components can be built in parallel
- Main page integration after components exist

### Parallel Opportunities

#### Within Foundational Phase (After T004)
- T005-T012 (all models) can run in parallel
- T017 (TypeScript types) can run in parallel with models

#### Within US1
- T018-T020 (context detection, parser) can run in parallel after Foundational
- T034-T036 (UI components) can run in parallel after T033
- T024, T026, T027 (independent commands) can run in parallel after loader/merger complete

#### Within US2
- T040-T041 (service + component) can run in parallel

#### Within US3
- T044-T045 (validation + parse error) can run in parallel
- T047-T049 (service + components) can run in parallel

#### Within Phase 6
- T053-T055 (additional commands) can run in parallel
- T056-T057 (service functions) can run in parallel
- T060-T062 (polish tasks) can run in parallel

---

## Parallel Example: User Story 1 Backend

```bash
# After Foundational phase completes, launch these US1 backend tasks together:
Task T018: "Implement find_git_root helper in src-tauri/src/config/context.rs"
Task T019: "Implement ProjectContext detection logic in src-tauri/src/config/context.rs"
Task T020: "Implement JSONC parser wrapper in src-tauri/src/config/parser.rs"

# Then after T021-T022 complete, launch these commands in parallel:
Task T024: "Implement get_project_context command"
Task T026: "Implement get_boolean_options command"
Task T027: "Implement toggle_option command"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup (T001-T003)
2. Complete Phase 2: Foundational (T004-T017) - CRITICAL, blocks all stories
3. Complete Phase 3: User Story 1 (T018-T038)
4. **STOP and VALIDATE**: Test US1 independently using quickstart.md manual test scenarios
5. Deploy/demo if ready - users can now toggle boolean config options!

### Incremental Delivery

1. Complete Setup + Foundational (T001-T017) → Foundation ready
2. Add User Story 1 (T018-T038) → Test independently → Deploy/Demo (MVP - core toggle functionality!)
3. Add User Story 2 (T039-T043) → Test independently → Deploy/Demo (better UX with type distinction)
4. Add User Story 3 (T044-T052) → Test independently → Deploy/Demo (production-ready error handling)
5. Add Phase 6 (T053-T064) → Final polish and additional features
6. Each story adds value without breaking previous stories

### Parallel Team Strategy

With multiple developers:

1. Team completes Setup + Foundational together (T001-T017)
2. Once Foundational is done:
   - Developer A: User Story 1 backend (T018-T032)
   - Developer B: User Story 1 frontend (T033-T038, depends on T023-T028 commands)
   - Developer C: Can start on User Story 2 or 3 foundations in parallel
3. Stories complete and integrate independently

---

## Task Summary

- **Total Tasks**: 64
- **Phase 1 (Setup)**: 3 tasks
- **Phase 2 (Foundational)**: 14 tasks - BLOCKS all stories
- **Phase 3 (US1 - MVP)**: 21 tasks
- **Phase 4 (US2)**: 5 tasks
- **Phase 5 (US3)**: 9 tasks
- **Phase 6 (Polish)**: 12 tasks

**Parallel Opportunities**: 27 tasks marked [P] can run in parallel with other tasks in the same phase

**Suggested MVP Scope**: Phases 1-3 only (T001-T038) delivers independently testable core toggle functionality

---

## Notes

- [P] tasks = different files, no dependencies within that phase
- [Story] label maps task to specific user story for traceability
- Each user story should be independently completable and testable
- Commit after each task or logical group
- Stop at any checkpoint to validate story independently
- All tasks follow constitution compliance (type safety, Tauri boundaries, Svelte 5 runes, error handling)
- File paths are absolute from repository root
