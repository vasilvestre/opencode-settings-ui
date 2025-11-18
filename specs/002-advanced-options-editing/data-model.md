# Data Model: Advanced Options Editing

**Feature**: 002-advanced-options-editing  
**Date**: 2025-11-18  
**Purpose**: Define data structures for multi-type configuration editing

## Overview

This data model extends 001-toggle-options to support all configuration value types (boolean, string, number, object, array) while maintaining compatibility with existing JSONC parsing, schema validation, and config merging infrastructure.

---

## Core Entities

### ConfigOption (Extended)

Represents a single configuration option of any type.

**Rust Definition**:
```rust
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConfigOption {
    /// Full dotted path (e.g., "model", "agent.build.model", "mcp.servers.myserver")
    pub path: String,
    
    /// Human-readable label for display
    pub label: String,
    
    /// Current value (can be any JSON type)
    pub value: ConfigValue,
    
    /// Type of the value
    pub value_type: ValueType,
    
    /// Description from schema
    pub description: String,
    
    /// Where this value comes from
    pub source: ConfigSource,
    
    /// Validation constraints from schema
    pub validation: ValidationConstraints,
}
```

**TypeScript Definition**:
```typescript
interface ConfigOption {
  path: string;              // e.g., "model", "mcp.servers.myserver"
  label: string;             // Human-readable name
  value: ConfigValue;        // Current value (any JSON type)
  valueType: ConfigValueType; // Type discriminator
  description: string;       // From schema
  source: ConfigSource;      // Where value comes from
  validation: ValidationConstraints; // Type-specific constraints
}
```

**Key Changes from 001-toggle-options**:
- `value` changed from `boolean` to `ConfigValue` enum (supports all types)
- Added `value_type` field to discriminate types
- Added `validation` field for type-specific constraints

---

### ConfigValue (NEW)

Represents a configuration value of any JSON type.

**Rust Definition**:
```rust
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(untagged)]
pub enum ConfigValue {
    Boolean(bool),
    String(String),
    Number(f64),
    Object(serde_json::Map<String, serde_json::Value>),
    Array(Vec<serde_json::Value>),
    Null,
}
```

**TypeScript Definition**:
```typescript
type ConfigValue = 
  | boolean 
  | string 
  | number 
  | Record<string, unknown> 
  | unknown[] 
  | null;
```

**Notes**:
- Uses `#[serde(untagged)]` for clean JSON serialization
- `Object` and `Array` use `serde_json::Value` for flexibility
- Maps directly to JSON Schema types

---

### ValueType (NEW)

Enum discriminator for configuration value types.

**Rust Definition**:
```rust
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ValueType {
    Boolean,
    String,
    Number,
    Object,
    Array,
    Null,
}
```

**TypeScript Definition**:
```typescript
type ConfigValueType = 
  | 'boolean' 
  | 'string' 
  | 'number' 
  | 'object' 
  | 'array' 
  | 'null';
```

**Usage**: Determines which UI component to render (ToggleSwitch, StringOption, NumberOption, etc.)

---

### ValidationConstraints (NEW)

Type-specific validation rules extracted from JSON Schema.

**Rust Definition**:
```rust
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ValidationConstraints {
    /// Whether field is required (cannot be null/empty)
    pub required: bool,
    
    /// Allowed values for enum-constrained strings
    pub enum_values: Option<Vec<String>>,
    
    /// Regex pattern for string validation
    pub pattern: Option<String>,
    
    /// Minimum value for numbers
    pub min_value: Option<f64>,
    
    /// Maximum value for numbers
    pub max_value: Option<f64>,
    
    /// Minimum length for strings/arrays
    pub min_length: Option<usize>,
    
    /// Maximum length for strings/arrays
    pub max_length: Option<usize>,
}

impl Default for ValidationConstraints {
    fn default() -> Self {
        Self {
            required: false,
            enum_values: None,
            pattern: None,
            min_value: None,
            max_value: None,
            min_length: None,
            max_length: None,
        }
    }
}
```

**TypeScript Definition**:
```typescript
interface ValidationConstraints {
  required: boolean;
  enumValues?: string[];     // For enum-constrained strings
  pattern?: string;          // Regex pattern for strings
  minValue?: number;         // Minimum for numbers
  maxValue?: number;         // Maximum for numbers
  minLength?: number;        // Minimum array/string length
  maxLength?: number;        // Maximum array/string length
}
```

**Usage**: Extracted from schema at startup (Decision 1 from research.md), used for runtime validation

---

### ConfigSource (Reused)

Where a configuration value originates from.

**Rust Definition**:
```rust
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ConfigSource {
    /// From ~/.config/opencode/opencode.json
    Global,
    
    /// From ./opencode.json (project-local)
    Project,
    
    /// From OPENCODE_CONFIG environment variable
    Custom,
    
    /// Merged from multiple sources
    Merged,
    
    /// Not set anywhere, using schema default
    Default,
}
```

**TypeScript Definition**:
```typescript
type ConfigSource = 
  | 'global' 
  | 'project' 
  | 'custom' 
  | 'merged' 
  | 'default';
```

**Notes**: Unchanged from 001-toggle-options, works for all value types

---

### McpServerConfig (NEW)

Configuration for an MCP (Model Context Protocol) server.

**Rust Definition**:
```rust
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct McpServerConfig {
    /// Unique identifier for this server
    pub server_id: String,
    
    /// Executable command to start the server
    pub command: String,
    
    /// Command-line arguments
    #[serde(default)]
    pub arguments: Vec<String>,
    
    /// Environment variables for the server process
    #[serde(default)]
    pub env: std::collections::HashMap<String, String>,
    
    /// Additional server-specific configuration
    #[serde(default)]
    pub metadata: Option<serde_json::Value>,
}
```

**TypeScript Definition**:
```typescript
interface McpServerConfig {
  serverId: string;          // Unique identifier
  command: string;           // Executable path
  arguments: string[];       // Command arguments
  env: Record<string, string>; // Environment variables
  metadata?: Record<string, unknown>; // Server-specific config
}
```

**JSON Representation** (in opencode.json):
```jsonc
{
  "mcp": {
    "servers": {
      "filesystem": {
        "command": "npx",
        "args": ["-y", "@modelcontextprotocol/server-filesystem", "/home/user"],
        "env": {
          "PATH": "/usr/local/bin:/usr/bin"
        }
      },
      "github": {
        "command": "mcp-server-github",
        "args": ["--token", "{env:GITHUB_TOKEN}"],
        "env": {}
      }
    }
  }
}
```

**Notes**: 
- Server ID is the key in the `mcp.servers` object
- Supports variable substitution in args (e.g., `{env:GITHUB_TOKEN}`)

---

### FormatterConfig (NEW)

Configuration for code formatters.

**Rust Definition**:
```rust
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FormatterConfig {
    /// Whether formatter is enabled
    pub enabled: bool,
    
    /// Formatter executable command
    pub command: Option<String>,
    
    /// Command-line arguments
    #[serde(default)]
    pub arguments: Option<Vec<String>>,
    
    /// File extensions to format (e.g., ["js", "ts"])
    #[serde(default)]
    pub extensions: Option<Vec<String>>,
    
    /// Formatter-specific options
    #[serde(flatten)]
    pub custom_properties: Option<serde_json::Map<String, serde_json::Value>>,
}
```

**TypeScript Definition**:
```typescript
interface FormatterConfig {
  enabled: boolean;
  command?: string;
  arguments?: string[];
  extensions?: string[];
  customProperties?: Record<string, unknown>;
}
```

**JSON Representation** (in opencode.json):
```jsonc
{
  "formatter": {
    "myformatter": {
      "command": "prettier",
      "args": ["--write", "**/*.{js,ts}"],
      "extensions": ["js", "ts", "json"],
      "printWidth": 80,  // Custom property
      "tabWidth": 2      // Custom property
    }
  }
}
```

**Notes**:
- Uses `#[serde(flatten)]` to capture arbitrary formatter-specific options
- Each formatter has its own key in the `formatter` object

---

### ArrayItem (NEW)

Represents an item within an array-type configuration.

**Rust Definition**:
```rust
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ArrayItem {
    /// Position in array (0-based)
    pub index: usize,
    
    /// Item value (can be any JSON type)
    pub value: serde_json::Value,
    
    /// Type of items in this array (all items same type)
    pub item_type: ValueType,
}
```

**TypeScript Definition**:
```typescript
interface ArrayItem {
  index: number;             // Position in array
  value: unknown;            // Item value (any JSON type)
  itemType: ConfigValueType; // Type of items in array
}
```

**Usage**: Used in array editor UI to display and manipulate individual items

---

### ValidationResult (Reused, Extended)

Result of validating a configuration value.

**Rust Definition**:
```rust
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ValidationResult {
    /// Whether validation passed
    pub is_valid: bool,
    
    /// List of validation errors (empty if valid)
    pub errors: Vec<ValidationError>,
}
```

**TypeScript Definition**:
```typescript
interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
}
```

---

### ValidationError (NEW, Extended)

Details about a validation failure.

**Rust Definition**:
```rust
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ValidationError {
    /// Dotted path to the field with error
    pub field_path: String,
    
    /// Human-readable error message
    pub message: String,
    
    /// Type of validation error
    pub error_type: ValidationErrorType,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ValidationErrorType {
    /// Required field is missing or empty
    Required,
    
    /// Value doesn't match regex pattern
    Pattern,
    
    /// Number outside min/max range
    Range,
    
    /// Wrong value type (e.g., string where number expected)
    Type,
    
    /// Value not in enum list
    Enum,
}
```

**TypeScript Definition**:
```typescript
interface ValidationError {
  fieldPath: string;         // e.g., "mcp.servers.myserver.command"
  message: string;           // User-friendly error message
  errorType: ValidationErrorType;
}

type ValidationErrorType = 
  | 'required' 
  | 'pattern' 
  | 'range' 
  | 'type' 
  | 'enum';
```

**Examples**:
```typescript
{
  fieldPath: "model",
  message: "Model name cannot be empty",
  errorType: "required"
}

{
  fieldPath: "agent.build.timeout",
  message: "Timeout must be between 0 and 3600 seconds",
  errorType: "range"
}

{
  fieldPath: "theme",
  message: "Must be one of: light, dark, auto",
  errorType: "enum"
}
```

---

## Relationships

```
ConfigOption (all types)
    ├─ value: ConfigValue (boolean | string | number | object | array | null)
    ├─ value_type: ValueType (discriminator for UI rendering)
    ├─ source: ConfigSource (global | project | custom | merged | default)
    └─ validation: ValidationConstraints (from schema)
        ├─ enum_values? (for string enums)
        ├─ pattern? (for string regex)
        ├─ min_value? / max_value? (for numbers)
        └─ min_length? / max_length? (for strings/arrays)

ConfigValue::Object
    ├─ Can contain McpServerConfig (mcp.servers.*)
    ├─ Can contain FormatterConfig (formatter.*)
    └─ Can contain nested ConfigOptions (recursive)

ConfigValue::Array
    └─ Contains ArrayItem[] (each with index, value, item_type)

ValidationResult
    └─ errors: ValidationError[] (if validation fails)
        └─ error_type: ValidationErrorType (categorizes error)
```

---

## State Management

### Frontend State (Svelte 5)

```typescript
// Main configuration state
let options = $state<ConfigOption[]>([]);

// Validation state per field
let validationErrors = $state<Map<string, string>>(new Map());
let validationInProgress = $state<Set<string>>(new Set());

// Derived states
let hasErrors = $derived(validationErrors.size > 0);
let isValidating = $derived(validationInProgress.size > 0);
let canSave = $derived(!hasErrors && !isValidating);

// Dirty tracking (which fields have been modified)
let dirtyFields = $state<Set<string>>(new Set());
let hasUnsavedChanges = $derived(dirtyFields.size > 0);
```

### Backend State (Rust)

```rust
/// Application state (shared across Tauri commands)
pub struct AppState {
    /// Schema inspector for validation metadata lookups
    pub schema_inspector: Arc<Mutex<SchemaInspector>>,
    
    /// Current project context (determines save target)
    pub project_context: Arc<Mutex<ProjectContext>>,
    
    /// Pending configuration changes (not yet saved)
    pub pending_changes: Arc<Mutex<HashMap<String, serde_json::Value>>>,
}
```

**Notes**:
- Backend is stateless per Tauri command (no session state)
- `pending_changes` tracks modifications before save
- `schema_inspector` caches schema metadata (built once at startup)

---

## Data Flow

### Load Configuration Flow

```
1. User opens app
   ↓
2. Frontend calls `load_configuration()` Tauri command
   ↓
3. Backend (Rust):
   - Reads global/project/custom config files
   - Parses JSONC with comment preservation
   - Merges configs (custom > project > global)
   - Fetches schema and builds metadata cache
   ↓
4. Backend calls `get_all_options()` internally:
   - Iterates schema properties
   - For each property:
     * Extracts value from merged config
     * Determines source (global/project/merged/default)
     * Extracts validation constraints from schema
     * Creates ConfigOption
   ↓
5. Returns Vec<ConfigOption> to frontend
   ↓
6. Frontend updates state:
   options = result;
```

### Edit Configuration Flow

```
1. User edits a field (e.g., changes "model" string)
   ↓
2. Frontend:
   - Updates local state immediately (optimistic update)
   - Marks field as dirty
   - Triggers validation (debounced or on blur)
   ↓
3. Frontend calls `validate_option_value(path, value)`
   ↓
4. Backend validates:
   - Checks type correctness
   - Checks constraints (enum, pattern, range)
   - Returns ValidationResult
   ↓
5. Frontend displays validation errors inline
   ↓
6. User clicks "Save"
   ↓
7. Frontend calls `save_configuration()`
   ↓
8. Backend:
   - Reads current config file
   - Parses with CST (preserves comments)
   - Applies all pending changes
   - Validates full config against schema
   - Writes back to appropriate file (global/project)
   ↓
9. Returns SaveResult
   ↓
10. Frontend clears dirty state
```

### MCP Server CRUD Flow

```
Add:
  1. User clicks "Add MCP Server"
  2. Frontend shows form (server ID, command, args, env)
  3. User fills form and saves
  4. Frontend calls `add_mcp_server(serverId, config)`
  5. Backend adds to `mcp.servers.{serverId}` in config
  6. Returns success

Edit:
  1. User clicks edit on existing server
  2. Frontend pre-fills form with current values
  3. User modifies and saves
  4. Frontend calls `update_mcp_server(serverId, config)`
  5. Backend updates `mcp.servers.{serverId}` in config
  6. Returns success

Delete:
  1. User clicks delete on server
  2. Frontend shows confirmation dialog
  3. User confirms
  4. Frontend calls `remove_mcp_server(serverId)`
  5. Backend removes `mcp.servers.{serverId}` from config
  6. Returns success
```

---

## Migration from 001-toggle-options

### Breaking Changes

None! The data model is backward compatible:
- `ConfigOption.value` changed from `bool` to `ConfigValue` enum
- Boolean values still work: `ConfigValue::Boolean(true)`
- Existing Tauri commands still work (internally convert booleans to `ConfigValue`)

### Deprecated

- `get_boolean_options()` command: Replaced by `get_all_options()` (filters by `value_type`)
- `toggle_option()` command: Replaced by `update_option()` (more general)

### New Exports

```rust
// In src-tauri/src/lib.rs
pub use config::{
    ConfigOption,
    ConfigValue,
    ValueType,
    ValidationConstraints,
    McpServerConfig,
    FormatterConfig,
    ArrayItem,
    ValidationError,
    ValidationErrorType,
};
```

```typescript
// In src/lib/types.ts
export type {
  ConfigOption,
  ConfigValue,
  ConfigValueType,
  ValidationConstraints,
  McpServerConfig,
  FormatterConfig,
  ArrayItem,
  ValidationError,
  ValidationErrorType,
};
```

---

## Testing Considerations

### Unit Test Cases

**Rust**:
- Parse `ConfigValue` from JSON (all types)
- Serialize `ConfigValue` to JSON (preserves types)
- Extract `ValidationConstraints` from schema
- Validate values against constraints (pattern, range, enum)
- Handle nested object paths (e.g., "agent.build.model")
- Array operations (add/remove/reorder) preserve JSONC

**TypeScript**:
- Type guards for `ConfigValue` discrimination
- Validation error message formatting
- Dirty state tracking (mark field as modified)

### Integration Test Cases

- Load config with mixed types (boolean, string, number, object, array)
- Edit string option and save (preserves JSONC)
- Edit number with constraints (validation fires)
- Add/edit/remove MCP server (CRUD operations)
- Edit nested object (e.g., formatter config)
- Add/remove array items (preserves formatting)

---

## Performance Considerations

### Memory

- `ConfigOption` size: ~200 bytes each
- Expected count: 50-100 options from schema
- Total memory: ~10-20KB for all options
- `ValidationConstraints` cache: ~50-100KB

### Lookups

- Schema metadata: O(1) HashMap lookup by path
- Option by path: O(n) linear search (acceptable for <100 options)
- Validation: O(1) constraint lookup + O(n) regex/range check

### Bottlenecks

- JSONC parsing: ~10-50ms for typical config files
- Schema fetch: ~100-500ms on first load (cached thereafter)
- Validation: <1ms per field (meets SC-003 <300ms requirement)

---

## Summary

This data model:
- ✅ Extends 001-toggle-options for all value types
- ✅ Maintains backward compatibility
- ✅ Supports type-specific validation (strings, numbers, objects, arrays)
- ✅ Enables specialized UIs (MCP servers, formatters, arrays)
- ✅ Preserves JSONC comments and formatting
- ✅ Follows Constitution principles (type safety, Tauri boundaries, Svelte 5 runes)
