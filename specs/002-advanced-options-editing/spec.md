# Feature Specification: Advanced Options Editing

**Feature Branch**: `002-advanced-options-editing`  
**Created**: 2025-11-18  
**Status**: Draft  
**Input**: User description: "I want more options to be editable, not only boolean. Add MCP, edit their configuration, formatters too and mode."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Edit String Options (Priority: P1)

Users need to edit string-type configuration options like `model`, `theme`, and `mode` through text input fields instead of manually editing JSON files.

**Why this priority**: String options are the most common non-boolean configuration values. Users frequently need to change their model selection, theme, or mode settings. This provides immediate value by making these common tasks accessible without JSON editing.

**Independent Test**: Can be fully tested by launching the app with string options in opencode.json, displaying them with text input fields, editing any string value, saving changes, and verifying the updated value persists in the configuration file. Delivers value by making model/theme/mode changes accessible to all users.

**Acceptance Scenarios**:

1. **Given** an opencode.json file with string options like `model`, `theme`, or `mode`, **When** the user opens the settings UI, **Then** these options are displayed with text input fields showing their current values
2. **Given** a text input field for a string option, **When** the user types a new value, **Then** the input updates in real-time without validation errors for valid strings
3. **Given** the user has edited a string option, **When** they save changes, **Then** the new string value is written to the opencode.json file
4. **Given** the schema defines an enum for a string option, **When** the user views that option, **Then** a dropdown selector displays available choices instead of a free-text input
5. **Given** the user selects a value from an enum dropdown, **When** they save, **Then** the selected enum value is written to the configuration file

---

### User Story 2 - Edit Formatter Configuration (Priority: P2)

Users need to configure formatter settings, which can be boolean (enabled/disabled) or objects containing formatter-specific options like command paths and arguments.

**Why this priority**: Formatters are commonly customized but less frequently than model/theme settings. Users need this for personalizing their development workflow, but it's not as critical as basic string editing (P1).

**Independent Test**: Can be tested by displaying the `formatter` configuration option, allowing users to toggle formatter enablement and edit nested properties like formatter paths or arguments, then verifying changes persist correctly in the configuration file. Delivers value by enabling formatter customization without manual JSON editing.

**Acceptance Scenarios**:

1. **Given** an opencode.json with a formatter configuration, **When** the user views the settings UI, **Then** the formatter section displays with its current configuration structure
2. **Given** a formatter object with nested properties, **When** the user expands the formatter section, **Then** individual properties (like command path, arguments) are displayed as editable fields based on their types
3. **Given** the user edits formatter properties, **When** they save, **Then** the nested formatter object is correctly updated in the configuration file while preserving structure
4. **Given** a formatter has string properties, **When** the user edits them, **Then** text input fields allow free-form entry
5. **Given** a formatter has boolean properties, **When** the user views them, **Then** toggle switches allow enabling/disabling those properties

---

### User Story 3 - Manage MCP Server Configuration (Priority: P2)

Users need to add, edit, and remove MCP (Model Context Protocol) server configurations, which are objects containing server connection details and settings.

**Why this priority**: MCP configuration is important for users who use external context servers, but it's a more advanced feature. Not all users will need MCP servers, but those who do need a way to manage them without complex JSON editing. This is parallel in priority to formatters (P2) as another object-type configuration.

**Independent Test**: Can be tested by viewing the `mcp` configuration section, adding a new MCP server entry with connection details, editing existing server properties, removing servers, and verifying all changes persist correctly in the configuration file. Delivers value by making MCP server management accessible without JSON expertise.

**Acceptance Scenarios**:

1. **Given** an opencode.json with MCP server configurations, **When** the user opens the settings UI, **Then** all configured MCP servers are listed with their key properties visible
2. **Given** the user wants to add a new MCP server, **When** they click "Add MCP Server", **Then** a form appears to enter server details (name, command, arguments, environment variables)
3. **Given** the user fills out the MCP server form, **When** they save, **Then** a new server entry is added to the `mcp` object in the configuration file
4. **Given** an existing MCP server configuration, **When** the user clicks to edit it, **Then** a form displays with current values that can be modified
5. **Given** the user wants to remove an MCP server, **When** they click delete and confirm, **Then** that server entry is removed from the configuration file
6. **Given** MCP server configuration includes arrays (like arguments), **When** the user edits them, **Then** an array editor interface allows adding/removing/reordering items

---

### User Story 4 - Edit Number Options (Priority: P3)

Users need to edit number-type configuration options through numeric input fields that validate input ranges and constraints.

**Why this priority**: Number options are less common in OpenCode configuration compared to strings, booleans, and objects. While important for completeness, most users will interact with string and boolean options more frequently. This rounds out the type coverage.

**Independent Test**: Can be tested by displaying any number-type configuration options with numeric input fields, entering valid and invalid values, and verifying that validation works and valid changes persist. Delivers value by enabling complete configuration coverage.

**Acceptance Scenarios**:

1. **Given** an opencode.json with number options, **When** the user views the settings UI, **Then** these options display with numeric input fields
2. **Given** a number input field, **When** the user enters a non-numeric value, **Then** validation feedback indicates the error
3. **Given** the schema defines min/max constraints for a number, **When** the user enters a value outside that range, **Then** validation feedback indicates the constraint violation
4. **Given** the user enters a valid number, **When** they save, **Then** the number value is written to the configuration file as a numeric type (not a string)

---

### Edge Cases

- What happens when the user edits a deeply nested object property (e.g., `agent.build.model`)?
- How does the UI handle very long string values that exceed typical input field lengths?
- What happens when the user provides invalid JSON when editing object-type values?
- How does the system handle enum values that exist in the configuration file but are not in the current schema (schema evolution)?
- What happens when array items have complex types (objects within arrays)?
- How does the UI preserve comments and formatting when editing non-boolean values?
- What happens when the user tries to save a required field with an empty value?
- How does the UI handle default values for options not currently present in the configuration file?
- What happens when the user edits an MCP server configuration that's currently in use by OpenCode?
- How does the system handle validation errors for patterns or custom validation rules defined in the schema?

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST display string-type configuration options with text input fields showing their current values
- **FR-002**: System MUST display string options with enum constraints as dropdown selectors instead of free-text inputs
- **FR-003**: System MUST validate string inputs against schema-defined patterns before allowing saves
- **FR-004**: System MUST save string value changes to the opencode.json file while preserving JSONC formatting and comments
- **FR-005**: System MUST display number-type configuration options with numeric input fields
- **FR-006**: System MUST validate numeric inputs against schema-defined min/max constraints and display validation errors
- **FR-007**: System MUST save number values as numeric types (not strings) in the configuration file
- **FR-008**: System MUST display object-type configuration options (like formatters and MCP servers) in expandable/collapsible sections
- **FR-009**: System MUST allow users to edit nested properties within object-type configurations based on their individual types
- **FR-010**: System MUST provide a form interface for adding new MCP server configurations with fields for server name, command, arguments, and environment variables
- **FR-011**: System MUST allow users to edit existing MCP server configurations through an edit form
- **FR-012**: System MUST allow users to remove MCP server configurations with confirmation prompts
- **FR-013**: System MUST display formatter configuration with appropriate input types for each property (text inputs for strings, toggles for booleans)
- **FR-014**: System MUST handle array-type properties by providing an array editor interface that allows adding, removing, and reordering items
- **FR-015**: System MUST validate all configuration changes against the OpenCode schema before saving
- **FR-016**: System MUST display validation errors inline near the problematic field with clear error messages
- **FR-017**: System MUST prevent saving when validation errors exist, with clear indication of which fields need correction
- **FR-018**: System MUST display default values from the schema for options not currently present in the configuration file, indicating they are defaults
- **FR-019**: System MUST allow users to explicitly set a value (overriding defaults) or reset to default values
- **FR-020**: System MUST preserve the JSON structure, comments, and formatting of the configuration file when saving non-boolean changes

### Key Entities

- **String Option**: Represents a string-type configuration setting with properties including name, current value, enum values (if applicable), pattern constraint, and whether it's required
- **Number Option**: Represents a number-type configuration setting with properties including name, current value, minimum, maximum, and whether it's required
- **Object Option**: Represents an object-type configuration (like formatters or MCP servers) with nested properties that can be of any type
- **MCP Server Configuration**: Represents an MCP server entry with properties including server identifier, command, arguments array, environment variables object, and optional metadata
- **Formatter Configuration**: Represents formatter settings with properties that can include enabled status, command path, arguments, and formatter-specific options
- **Array Property**: Represents an array-type configuration with items that can be strings, numbers, or objects, supporting operations like add, remove, and reorder

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Users can locate and edit any string option (model, theme, mode) in under 15 seconds
- **SC-002**: String and number value changes persist correctly in 100% of save operations while preserving JSONC formatting
- **SC-003**: Validation feedback appears within 300 milliseconds of user input for invalid entries
- **SC-004**: Users can add a new MCP server configuration with all required fields in under 1 minute
- **SC-005**: Users can distinguish between different option types (string, number, object, array) at a glance through visual differentiation
- **SC-006**: 95% of users can successfully configure formatters without consulting external documentation
- **SC-007**: Enum-based options display all available choices without requiring users to remember or look up valid values
- **SC-008**: Configuration changes for complex objects (MCP, formatters) are saved with correct nesting in 100% of cases
- **SC-009**: Validation errors are specific enough that 90% of users can correct the issue without external help
- **SC-010**: The UI can handle configuration files up to 200KB with nested objects without performance degradation

## Assumptions

- The OpenCode schema provides sufficient type information, validation rules, and default values for all configurable options
- JSONC parsing library can preserve comments and formatting for all value types (not just booleans)
- MCP server configurations follow a consistent schema structure with standard properties
- Formatter configurations have a well-defined schema structure
- Users understand the purpose of the options they're configuring (option descriptions from schema provide sufficient context)
- Array items are typically simple types (strings, numbers) or flat objects, not deeply nested structures
- The configuration file's JSON structure will not be dramatically reorganized during saves (only values change)
- Validation rules defined in the schema are sufficient for ensuring configuration correctness
- Users have basic familiarity with the concepts of models, formatters, and MCP servers in the OpenCode context

## Dependencies

- OpenCode configuration schema must provide complete type definitions for all options
- JSONC parsing library that preserves comments and formatting for all value types
- Schema validation library that can validate complex nested objects and arrays
- Access to schema-defined enums, patterns, and constraints for validation
- Understanding of MCP server configuration schema structure
- Understanding of formatter configuration schema structure

## Out of Scope

- Creating custom configuration options not defined in the schema
- Advanced array editing features like drag-and-drop reordering (basic add/remove/reorder is in scope)
- Visual JSON editor for free-form object editing beyond structured forms
- Configuration value suggestions based on common patterns or AI recommendations
- Real-time validation against running OpenCode instance (e.g., testing if MCP server connection works)
- Import/export of individual MCP server or formatter configurations
- Configuration templates or presets for common setups
- Bulk editing of multiple options simultaneously
- Configuration diffing to compare project vs global values side-by-side
- Integration with OpenCode CLI for real-time config updates during active sessions
