# Feature Specification: Toggle Options

**Feature Branch**: `001-toggle-options`  
**Created**: 2025-11-18  
**Status**: Draft  
**Input**: User description: "Users should be able to turn on/off some options"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Enable/Disable Configuration Options (Priority: P1)

Users need to toggle boolean configuration settings in their OpenCode configuration files through a visual interface instead of manually editing JSON files.

**Why this priority**: This is the core functionality that delivers immediate value. Users can manage their most common configuration tasks (enabling/disabling features) without touching raw JSON, which is the primary use case for a settings UI.

**Independent Test**: Can be fully tested by launching the app, displaying a list of boolean configuration options from the current opencode.json file, toggling any option, and verifying the change persists in the configuration file. Delivers immediate value by making configuration changes accessible to non-technical users.

**Acceptance Scenarios**:

1. **Given** a valid opencode.json file exists with boolean options, **When** the user opens the settings UI, **Then** all boolean configuration options are displayed with their current on/off state
2. **Given** the settings UI is open, **When** the user clicks a toggle switch for an option, **Then** the option's state changes immediately in the UI
3. **Given** the user has toggled an option, **When** the change is saved, **Then** the opencode.json file is updated with the new boolean value
4. **Given** the user has made changes, **When** they reopen the settings UI, **Then** the toggles reflect the previously saved state
5. **Given** the application is launched from within a project directory, **When** the user toggles an option and saves, **Then** the change is written to the project-local opencode.json file
6. **Given** the application is launched outside of any project directory, **When** the user toggles an option and saves, **Then** the change is written to the global configuration file

---

### User Story 2 - Distinguish Option Types (Priority: P2)

Users need to see which configuration options can be toggled versus those requiring text input or other value types, ensuring they don't accidentally try to toggle non-boolean settings.

**Why this priority**: While important for user experience and preventing confusion, users can still accomplish their core task (toggling boolean options) without this. This enhancement improves clarity but isn't blocking.

**Independent Test**: Can be tested by opening the settings UI with a configuration file containing mixed data types (booleans, strings, numbers, objects) and verifying that only boolean options show toggle switches while other types are displayed differently or filtered out. Delivers value by preventing user errors.

**Acceptance Scenarios**:

1. **Given** an opencode.json file with mixed data types, **When** the user views the settings UI, **Then** boolean options show toggle switches and non-boolean options are displayed differently or excluded from the toggle interface
2. **Given** the user is viewing the settings, **When** they scan the interface, **Then** they can easily distinguish which settings are toggleable versus which require other input methods

---

### User Story 3 - Handle Missing or Invalid Configuration (Priority: P3)

Users need clear feedback when their configuration file is missing, invalid, or contains errors so they can take appropriate action rather than seeing a broken interface.

**Why this priority**: This is a polish and error-handling feature. Most users will have valid configuration files, and the core toggle functionality (P1) can work without sophisticated error handling. However, it's important for a complete user experience.

**Independent Test**: Can be tested by attempting to open the settings UI when no opencode.json exists, or when the file contains invalid JSONC syntax, and verifying that clear error messages or helpful prompts are displayed. Delivers value by guiding users through edge cases.

**Acceptance Scenarios**:

1. **Given** no opencode.json file exists, **When** the user opens the settings UI, **Then** a helpful message explains the situation and offers to create a default configuration or shows only schema-defined options
2. **Given** the opencode.json file contains invalid JSONC syntax, **When** the user opens the settings UI, **Then** an error message indicates the parsing problem and location if possible
3. **Given** the configuration file becomes invalid after external editing, **When** the user returns to the settings UI, **Then** the UI detects the change and displays appropriate error feedback

---

### Edge Cases

- What happens when the opencode.json file is modified by another process while the settings UI is open?
- How does the system handle race conditions if multiple instances of the settings UI attempt to save changes simultaneously?
- What happens when the configuration file is read-only or the user lacks write permissions?
- How does the UI handle very large configuration files with hundreds of options?
- What happens if the configuration file contains comments (JSONC) that should be preserved after toggling?
- How does the UI indicate to users which configuration file (global or project) will be modified based on launch context?
- What happens if a project-local opencode.json file doesn't exist yet when the user tries to save from within a project context?
- What happens if the application cannot reliably determine whether it's in a project context (e.g., ambiguous directory structure)?

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST display all boolean configuration options from the current opencode.json file with their current on/off state
- **FR-002**: System MUST allow users to toggle boolean options between true and false states
- **FR-003**: System MUST save toggle changes back to the opencode.json file while preserving file structure and comments
- **FR-004**: System MUST read and parse JSONC format (JSON with comments) correctly
- **FR-005**: System MUST validate configuration changes against the OpenCode schema (https://opencode.ai/config.json) before saving
- **FR-006**: System MUST display option names and descriptions from the schema to help users understand each setting
- **FR-007**: System MUST differentiate between boolean options (toggleable) and non-boolean options (not toggleable)
- **FR-008**: System MUST handle missing configuration files gracefully with clear user messaging
- **FR-009**: System MUST handle invalid JSONC syntax with clear error messages
- **FR-010**: System MUST determine which configuration file to modify based on the launch context: if the application is launched from within a project directory (containing or within a Git repository with an opencode.json file), modifications should be saved to the project-local file (./opencode.json); otherwise, modifications should be saved to the global configuration file (~/.config/opencode/opencode.json)
- **FR-011**: System MUST indicate whether an option value is coming from global, project, or merged configuration
- **FR-012**: Users MUST be able to see changes reflected immediately in the UI before saving
- **FR-013**: System MUST preserve file permissions when saving configuration changes
- **FR-014**: System MUST clearly display to users which configuration file (global or project) will be modified when they make changes, based on the current launch context

### Key Entities

- **Configuration Option**: Represents a single configurable setting with properties including name, current value, data type (boolean/string/number/object), description, default value, and source file (global/project/custom)
- **Configuration File**: Represents an opencode.json or JSONC file with properties including file path, raw content, parsed JSON structure, validation status, and last modified timestamp
- **Configuration Schema**: Represents the OpenCode configuration schema defining valid options, their types, descriptions, and constraints

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Users can locate and toggle any boolean configuration option in under 10 seconds
- **SC-002**: Configuration changes persist correctly in 100% of save operations
- **SC-003**: System correctly parses JSONC files with comments and preserves formatting in 100% of cases
- **SC-004**: Users can distinguish between toggleable and non-toggleable options at a glance without trial and error
- **SC-005**: Error messages for invalid configurations are clear enough that 90% of users can resolve the issue without external help
- **SC-006**: UI responds to toggle interactions within 200 milliseconds
- **SC-007**: Configuration file reads and writes complete within 1 second for files up to 100KB

## Assumptions

- The OpenCode schema (https://opencode.ai/config.json) is accessible and provides sufficient metadata for displaying option descriptions
- Standard OpenCode configuration file locations are used (global: ~/.config/opencode/opencode.json, project: ./opencode.json)
- Users have appropriate file system permissions to read and write configuration files
- The application will primarily handle configuration files under 100KB in size
- JSONC parsing will use a standard library that preserves comments and formatting
- Configuration merging follows OpenCode's documented precedence rules (custom > project > global)
- Project context can be reliably detected by checking for the presence of a Git repository and/or an opencode.json file in the current directory or parent directories
- Users understand that launching the application from different locations will affect which configuration file is modified (this behavior aligns with OpenCode CLI conventions)

## Dependencies

- OpenCode configuration schema must be stable and accessible
- JSONC parsing library that preserves comments and formatting
- Access to file system for reading/writing configuration files
- OpenCode configuration merging logic must be understood or available as a library

## Out of Scope

- Editing non-boolean configuration values (strings, numbers, arrays, objects) - future feature
- Creating new configuration options not defined in the schema
- Managing multiple configuration profiles or environments
- Real-time synchronization across multiple settings UI instances
- Importing/exporting configuration files
- Configuration backup and version history
- Advanced configuration validation beyond schema compliance
- Integration with OpenCode CLI for live configuration updates
