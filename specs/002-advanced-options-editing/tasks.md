# Tasks: Advanced Options Editing

**Input**: Design documents from `/specs/002-advanced-options-editing/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/tauri-commands.md

**Tests**: Tests are NOT explicitly requested in the spec - focusing on implementation tasks only

**Constitution Compliance**: Tasks align with `.specify/memory/constitution.md` principles:
- Type safety (explicit TypeScript types, no `any`)
- Tauri architecture boundaries (Rust commands, frontend via `@tauri-apps/api/core`)
- Svelte 5 patterns (`$state`, `$derived`, `$effect` runes)
- Configuration integrity (schema validation, JSONC preservation via CST)
- Error handling (`Result<T, E>` in Rust, try/catch in TS, actionable messages)

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `- [ ] [ID] [P?] [Story?] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story this task belongs to (US1, US2, US3, US4)
- All tasks include exact file paths

## Path Conventions

- **Frontend**: `src/` (Svelte 5 components in `src/lib/components/`, utilities in `src/lib/`)
- **Backend**: `src-tauri/src/` (Rust modules, Tauri commands)
- **Tests**: `src-tauri/tests/` (Rust integration tests)

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Extend 001-toggle-options infrastructure for multi-type support

- [ ] T001 Extend TypeScript types in src/lib/types.ts to add ConfigValue, ValidationConstraints, McpServerConfig, FormatterConfig, ArrayItem types per data-model.md
- [ ] T002 [P] Extend Rust types in src-tauri/src/lib.rs to add ConfigValue enum, ValueType enum, ValidationConstraints struct, McpServerConfig struct, FormatterConfig struct per data-model.md
- [ ] T003 [P] Create schema inspector module in src-tauri/src/schema.rs to add SchemaInspector struct with metadata caching per research.md Decision 1
- [ ] T004 [P] Create frontend schema utilities in src/lib/schema.ts to add getPropertyEnum, getPropertyConstraints helper functions per plan.md
- [ ] T005 Create ValidationError component in src/lib/components/ValidationError.svelte using Svelte 5 runes for inline error display per plan.md

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core commands and infrastructure that MUST be complete before ANY user story implementation

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [ ] T006 Implement get_all_options Tauri command in src-tauri/src/commands/get_all_options.rs to iterate schema properties and create ConfigOption for all types per contracts/tauri-commands.md
- [ ] T007 Implement update_option Tauri command in src-tauri/src/commands/update_option.rs to accept serde_json::Value and store in pending_changes per contracts/tauri-commands.md
- [ ] T008 [P] Implement validate_option_value Tauri command in src-tauri/src/commands/validate_option.rs to check type, enum, pattern, range constraints per contracts/tauri-commands.md
- [ ] T009 [P] Implement get_validation_constraints Tauri command in src-tauri/src/commands/validate_option.rs to return ValidationConstraints from schema cache per contracts/tauri-commands.md
- [ ] T010 Register new Tauri commands in src-tauri/src/main.rs invoke_handler including get_all_options, update_option, validate_option_value, get_validation_constraints
- [ ] T011 Extend config-api.ts in src/lib/config-api.ts to add frontend wrappers for new Tauri commands with proper TypeScript types per plan.md
- [ ] T012 Update main settings page in src/routes/+page.svelte to call get_all_options on load and render options based on valueType discriminator using Svelte 5 $state per plan.md

**Checkpoint**: Foundation ready - user story implementation can now begin in parallel

---

## Phase 3: User Story 1 - Edit String Options (Priority: P1) 🎯 MVP

**Goal**: Users can edit string-type configuration options (model, theme, mode) via text inputs and enum dropdowns, with validation feedback and JSONC preservation on save

**Independent Test**: Launch app with string options in opencode.json, display them in text inputs/dropdowns, edit values, save, reopen app to verify persistence with comments preserved

### Implementation for User Story 1

- [ ] T013 [P] [US1] Create StringOption component in src/lib/components/StringOption.svelte using Svelte 5 runes with text input, enum dropdown conditional rendering, debounced validation (300ms) per research.md Decision 4
- [ ] T014 [P] [US1] Add string input validation logic to StringOption.svelte to call validate_option_value on blur and display ValidationError inline per research.md Decision 4
- [ ] T015 [US1] Update src/routes/+page.svelte to render StringOption component for options where valueType equals 'string' per plan.md
- [ ] T016 [US1] Test enum dropdown rendering in StringOption.svelte by checking if validation.enumValues exists and render select element with options per acceptance scenario 4
- [ ] T017 [US1] Implement save flow in src/routes/+page.svelte to call save_configuration command and handle success/error states with Svelte 5 $derived for canSave state per data-model.md
- [ ] T018 [US1] Add dirty state tracking in src/routes/+page.svelte using Svelte 5 $state Set to track modified fields and show save button only when hasUnsavedChanges per data-model.md

**Checkpoint**: At this point, User Story 1 (string options) should be fully functional and testable independently with text inputs, enum dropdowns, validation, and JSONC-preserving saves

---

## Phase 4: User Story 2 - Edit Formatter Configuration (Priority: P2)

**Goal**: Users can configure formatter settings via expandable/collapsible sections, editing nested properties (command, arguments, enabled) with appropriate input types

**Independent Test**: Display formatter config, expand section, edit nested properties (strings, booleans, arrays), save, verify changes persist in opencode.json with correct nesting and comments preserved

### Implementation for User Story 2

- [ ] T019 [P] [US2] Create ObjectOption component in src/lib/components/ObjectOption.svelte using Svelte 5 runes with expandable/collapsible header, recursive rendering for nested properties per research.md Decision 2
- [ ] T020 [P] [US2] Add expansion state management to ObjectOption.svelte using Svelte 5 $state for expanded boolean, auto-expand first 2 levels per research.md Decision 2
- [ ] T021 [P] [US2] Create FormatterEditor component in src/lib/components/FormatterEditor.svelte to render formatter-specific form with command input, arguments array editor, extensions array editor per plan.md
- [ ] T022 [US2] Integrate ObjectOption into src/routes/+page.svelte to render for options where valueType equals 'object' per plan.md
- [ ] T023 [US2] Add nested property editing to ObjectOption.svelte to render appropriate component (StringOption, ToggleSwitch, ArrayOption) based on nested property valueType per data-model.md
- [ ] T024 [US2] Test formatter save flow to verify nested object updates preserve JSONC formatting and correct structure per acceptance scenario 3

**Checkpoint**: At this point, User Stories 1 AND 2 should both work independently - string options editable, formatter objects expandable and editable

---

## Phase 5: User Story 3 - Manage MCP Server Configuration (Priority: P2)

**Goal**: Users can add, edit, and remove MCP server configurations via forms, including server ID, command, arguments array, environment variables object

**Independent Test**: View MCP servers list, add new server with form, edit existing server, delete server with confirmation, verify all CRUD operations persist correctly in mcp.servers object

### Implementation for User Story 3

- [ ] T025 [P] [US3] Implement add_mcp_server Tauri command in src-tauri/src/commands/mcp_commands.rs to validate server_id uniqueness and add to mcp.servers path per contracts/tauri-commands.md
- [ ] T026 [P] [US3] Implement update_mcp_server Tauri command in src-tauri/src/commands/mcp_commands.rs to update existing server config at mcp.servers.{server_id} per contracts/tauri-commands.md
- [ ] T027 [P] [US3] Implement remove_mcp_server Tauri command in src-tauri/src/commands/mcp_commands.rs to remove key from mcp.servers object per contracts/tauri-commands.md
- [ ] T028 [P] [US3] Implement get_mcp_servers Tauri command in src-tauri/src/commands/mcp_commands.rs to return HashMap of all configured servers per contracts/tauri-commands.md
- [ ] T029 [US3] Register MCP commands in src-tauri/src/main.rs invoke_handler including add_mcp_server, update_mcp_server, remove_mcp_server, get_mcp_servers
- [ ] T030 [P] [US3] Create McpServerEditor component in src/lib/components/McpServerEditor.svelte using Svelte 5 runes with form for server_id, command, arguments array, env object per plan.md
- [ ] T031 [P] [US3] Add MCP server list UI to McpServerEditor.svelte to display all servers from get_mcp_servers with edit/delete buttons per acceptance scenario 1
- [ ] T032 [US3] Implement add MCP server flow in McpServerEditor.svelte to show form on "Add MCP Server" click, call add_mcp_server command, refresh list per acceptance scenario 2
- [ ] T033 [US3] Implement edit MCP server flow in McpServerEditor.svelte to pre-fill form with current values, call update_mcp_server command per acceptance scenario 4
- [ ] T034 [US3] Implement delete MCP server flow in McpServerEditor.svelte with confirmation dialog, call remove_mcp_server command per acceptance scenario 5
- [ ] T035 [US3] Integrate McpServerEditor into src/routes/+page.svelte in appropriate section for mcp configuration display per plan.md

**Checkpoint**: All P1 and P2 user stories should now be independently functional - string options, formatter config, MCP server CRUD all working

---

## Phase 6: User Story 4 - Edit Number Options (Priority: P3)

**Goal**: Users can edit number-type configuration options via numeric input fields with min/max validation and type checking

**Independent Test**: Display number options with numeric inputs, enter valid/invalid numbers, verify validation fires for non-numeric or out-of-range values, save valid numbers as numeric types

### Implementation for User Story 4

- [ ] T036 [P] [US4] Create NumberOption component in src/lib/components/NumberOption.svelte using Svelte 5 runes with numeric input, immediate NaN validation, blur-triggered range validation per research.md Decision 4
- [ ] T037 [P] [US4] Add number validation logic to NumberOption.svelte to check isNaN on input immediately, call validate_option_value on blur for min/max constraints per research.md Decision 4
- [ ] T038 [US4] Update src/routes/+page.svelte to render NumberOption component for options where valueType equals 'number' per plan.md
- [ ] T039 [US4] Add min/max labels to NumberOption.svelte to display validation.minValue and validation.maxValue from constraints if present per acceptance scenario 3
- [ ] T040 [US4] Test number save flow to verify numeric values are saved as numbers not strings in opencode.json per acceptance scenario 4

**Checkpoint**: All user stories (P1, P2, P3) should now be independently functional - complete type coverage (string, number, object, array, boolean)

---

## Phase 7: Array Editing (Cross-Cutting for US2 and US3)

**Purpose**: Array item add/remove/reorder functionality needed by formatter arguments (US2) and MCP server arguments (US3)

- [ ] T041 [P] Implement add_array_item Tauri command in src-tauri/src/commands/array_commands.rs to insert item at position or append, validate item type per contracts/tauri-commands.md
- [ ] T042 [P] Implement remove_array_item Tauri command in src-tauri/src/commands/array_commands.rs to remove item at index with bounds checking per contracts/tauri-commands.md
- [ ] T043 [P] Implement reorder_array_item Tauri command in src-tauri/src/commands/array_commands.rs to swap items using Vec::swap per contracts/tauri-commands.md
- [ ] T044 Register array commands in src-tauri/src/main.rs invoke_handler including add_array_item, remove_array_item, reorder_array_item
- [ ] T045 [P] Create ArrayOption component in src/lib/components/ArrayOption.svelte using Svelte 5 runes with list display, add button, up/down/delete buttons per item per research.md Decision 3
- [ ] T046 [P] Add array item operations to ArrayOption.svelte to call add_array_item, remove_array_item, reorder_array_item commands with Svelte 5 $state for items array per research.md Decision 3
- [ ] T047 Update src/routes/+page.svelte to render ArrayOption component for options where valueType equals 'array' per plan.md
- [ ] T048 Test array operations to verify JSONC preservation - add/remove/reorder items and confirm comments and formatting preserved per research.md Decision 3

**Checkpoint**: Array editing now functional for all user stories that need it (formatter args, MCP server args)

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Improvements that affect multiple user stories and final validation

- [ ] T049 [P] Add loading states to src/routes/+page.svelte using Svelte 5 $state for isLoading and validationInProgress per data-model.md
- [ ] T050 [P] Add error boundary handling in src/routes/+page.svelte to catch Tauri command errors and display user-friendly messages per Constitution Principle V
- [ ] T051 [P] Add TypeScript strict mode validation by running bun run check to ensure no any types and explicit return types per Constitution Principle I
- [ ] T052 [P] Verify JSONC preservation by manually testing save operations and checking comments remain intact per FR-020
- [ ] T053 [P] Performance testing for 200KB config files to verify SC-010 requirement of no degradation per success criteria
- [ ] T054 [P] Add keyboard navigation support to all interactive components (ObjectOption expand/collapse, ArrayOption up/down, forms) per accessibility best practices
- [ ] T055 [P] Style consistency pass across all new components (StringOption, NumberOption, ObjectOption, ArrayOption, FormatterEditor, McpServerEditor) to match existing ToggleSwitch design
- [ ] T056 Validation timing verification to confirm SC-003 requirement of <300ms validation feedback using browser DevTools performance profiling
- [ ] T057 Manual testing of all user stories per quickstart.md manual testing scenarios including deeply nested objects and edge cases
- [ ] T058 [P] Update AGENTS.md if any new patterns or conventions were established during implementation per project conventions
- [ ] T059 Run full type checking with bun run check and fix any TypeScript errors per Constitution compliance

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies - extends existing 001-toggle-options types and infrastructure
- **Foundational (Phase 2)**: Depends on Setup completion - BLOCKS all user stories
- **User Story 1 (Phase 3)**: Depends on Foundational (Phase 2) - MVP priority, no dependencies on other stories
- **User Story 2 (Phase 4)**: Depends on Foundational (Phase 2) - Independent of US1, can proceed in parallel
- **User Story 3 (Phase 5)**: Depends on Foundational (Phase 2) - Independent of US1/US2, can proceed in parallel
- **User Story 4 (Phase 6)**: Depends on Foundational (Phase 2) - Independent of all other stories, can proceed in parallel
- **Array Editing (Phase 7)**: Depends on Foundational (Phase 2) - Needed by US2 and US3, but can be implemented whenever those stories need it
- **Polish (Phase 8)**: Depends on all desired user stories being complete

### User Story Dependencies

- **User Story 1 (P1)**: Can start after Foundational - No dependencies on other stories - **MVP target**
- **User Story 2 (P2)**: Can start after Foundational - Needs Array Editing (Phase 7) for formatter arguments - Independently testable
- **User Story 3 (P2)**: Can start after Foundational - Needs Array Editing (Phase 7) for MCP server arguments - Independently testable
- **User Story 4 (P3)**: Can start after Foundational - No dependencies on other stories - Independently testable

### Within Each User Story

**User Story 1 (String Options)**:
- T013, T014 (StringOption component) can run in parallel
- T015 (integrate into page) depends on T013/T014
- T016 (enum dropdown) depends on T013
- T017, T018 (save flow) depends on T015

**User Story 2 (Formatter)**:
- T019, T020, T021 (components) can run in parallel
- T022 (integrate ObjectOption) depends on T019/T020
- T023 (nested editing) depends on T022
- T024 (test) depends on T023

**User Story 3 (MCP)**:
- T025-T028 (Tauri commands) can run in parallel
- T029 (register commands) depends on T025-T028
- T030, T031 (McpServerEditor UI) can run in parallel
- T032-T034 (CRUD flows) depend on T030/T031
- T035 (integrate) depends on T032-T034

**User Story 4 (Number)**:
- T036, T037 (NumberOption component) can run in parallel
- T038 (integrate into page) depends on T036/T037
- T039, T040 (labels and testing) depend on T038

**Array Editing**:
- T041-T043 (Tauri commands) can run in parallel
- T044 (register) depends on T041-T043
- T045, T046 (ArrayOption component) can run in parallel
- T047 (integrate) depends on T045/T046
- T048 (test) depends on T047

### Parallel Opportunities

**Setup (Phase 1)**:
- T002, T003, T004 can run in parallel (different files)

**Foundational (Phase 2)**:
- T008, T009 can run in parallel (same file, different functions)

**After Foundational completes, these can proceed in parallel**:
- Entire Phase 3 (US1) team member A
- Entire Phase 4 (US2) team member B
- Entire Phase 5 (US3) team member C
- Entire Phase 6 (US4) team member D
- Phase 7 (Array) team member E (or integrated into US2/US3)

**Polish (Phase 8)**:
- T049-T051, T053-T055, T058-T059 can run in parallel (different files/concerns)

---

## Parallel Example: Foundational Phase

```bash
# After Setup (Phase 1) completes, launch Foundational tasks:
Task: "Implement validate_option_value Tauri command in src-tauri/src/commands/validate_option.rs"
Task: "Implement get_validation_constraints Tauri command in src-tauri/src/commands/validate_option.rs"
```

## Parallel Example: User Stories After Foundation

```bash
# After Foundational (Phase 2) completes, launch all P1-P3 stories:
Task Team A: "Phase 3: User Story 1 - Edit String Options (all tasks T013-T018)"
Task Team B: "Phase 4: User Story 2 - Edit Formatter Configuration (all tasks T019-T024)"
Task Team C: "Phase 5: User Story 3 - Manage MCP Server Configuration (all tasks T025-T035)"
Task Team D: "Phase 6: User Story 4 - Edit Number Options (all tasks T036-T040)"
Task Team E: "Phase 7: Array Editing (all tasks T041-T048)"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup (T001-T005)
2. Complete Phase 2: Foundational (T006-T012) - CRITICAL blocker
3. Complete Phase 3: User Story 1 (T013-T018)
4. **STOP and VALIDATE**: Test string option editing independently
5. Deploy/demo MVP - users can edit model, theme, mode with enum dropdowns

### Incremental Delivery

1. **Foundation**: Setup + Foundational → All core commands and types ready
2. **MVP (US1)**: Add string editing → Test independently → Deploy (model/theme/mode editable!)
3. **Increment 1 (US2)**: Add formatter config → Test independently → Deploy (formatters configurable!)
4. **Increment 2 (US3)**: Add MCP server CRUD → Test independently → Deploy (MCP servers manageable!)
5. **Increment 3 (US4)**: Add number editing → Test independently → Deploy (complete type coverage!)
6. **Polish**: Refine UX, performance, accessibility

Each increment adds value without breaking previous functionality.

### Parallel Team Strategy

With 3-4 developers after Foundational phase:

1. **Team completes Setup + Foundational together** (everyone works T001-T012)
2. **Once Foundational is done (T012 complete)**:
   - Developer A: Phase 3 - User Story 1 (T013-T018)
   - Developer B: Phase 4 - User Story 2 (T019-T024) + Phase 7 Array support (T041-T048)
   - Developer C: Phase 5 - User Story 3 (T025-T035) + uses Array from Dev B
   - Developer D: Phase 6 - User Story 4 (T036-T040)
3. Stories complete independently, merge without conflicts

---

## Success Validation

### After User Story 1 (MVP)

- ✅ String options display with text inputs
- ✅ Enum options display with dropdowns (theme, mode)
- ✅ Validation errors appear within 300ms
- ✅ Save preserves JSONC comments
- ✅ Changes persist across app restarts

### After User Story 2

- ✅ Formatter objects are expandable/collapsible
- ✅ Nested properties editable based on type
- ✅ Arguments array has add/remove/reorder
- ✅ Formatter config saves with correct nesting

### After User Story 3

- ✅ MCP servers list displays all servers
- ✅ "Add MCP Server" form works
- ✅ Edit pre-fills form with current values
- ✅ Delete removes server after confirmation
- ✅ All CRUD operations persist correctly

### After User Story 4

- ✅ Number inputs validate type immediately
- ✅ Range validation shows min/max errors
- ✅ Numbers save as numeric types not strings
- ✅ Complete type coverage achieved

### After Polish

- ✅ All SC-001 through SC-010 success criteria met
- ✅ Constitution compliance verified
- ✅ Performance targets achieved (<300ms validation, <1s saves)
- ✅ No TypeScript errors (bun run check passes)
- ✅ Manual test scenarios pass (quickstart.md)

---

## Notes

- **[P] tasks** = different files or independent functions, no blocking dependencies
- **[Story] label** maps task to user story for traceability and independent testing
- **Each user story** is independently completable and testable without others
- **Commit frequently** after each task or logical group
- **Stop at checkpoints** to validate story independence
- **Reuses 001-toggle-options** infrastructure (JSONC parsing, schema validation, config merging)
- **Extends not replaces** - boolean toggle support remains functional throughout
- **Constitution-compliant** - all tasks follow type safety, Tauri boundaries, Svelte 5 runes, JSONC preservation principles

---

## Task Count Summary

- **Phase 1 (Setup)**: 5 tasks
- **Phase 2 (Foundational)**: 7 tasks (BLOCKS all stories)
- **Phase 3 (US1 - String Options)**: 6 tasks ← MVP
- **Phase 4 (US2 - Formatter Config)**: 6 tasks
- **Phase 5 (US3 - MCP Servers)**: 11 tasks
- **Phase 6 (US4 - Number Options)**: 5 tasks
- **Phase 7 (Array Editing)**: 8 tasks
- **Phase 8 (Polish)**: 11 tasks

**Total**: 59 tasks

**MVP Scope** (Setup + Foundational + US1): 18 tasks
**Full Feature Scope**: 59 tasks

**Parallel Opportunities**:
- Setup: 3 tasks can run in parallel
- Foundational: 2 tasks can run in parallel
- After Foundational: All 4 user stories + array editing can proceed in parallel (36 tasks across 4-5 developers)
- Polish: 7 tasks can run in parallel
