# API Contracts: Advanced Options Editing

**Feature**: 002-advanced-options-editing  
**Date**: 2025-11-18  
**Purpose**: Define Tauri command contracts for multi-type configuration editing

## Overview

All API contracts use the Tauri command pattern:
- **Backend**: Rust functions annotated with `#[tauri::command]`
- **Frontend**: Invoked via `@tauri-apps/api/core` invoke function
- **Communication**: JSON serialization via serde

This document extends the Tauri commands from 001-toggle-options to support all configuration value types.

---

## Command Summary

| Command | Purpose | Type Coverage |
|---------|---------|--------------|
| `get_all_options` | Get all config options (all types) | All |
| `update_option` | Update any option value | All |
| `validate_option_value` | Validate before saving | All |
| `get_validation_constraints` | Get constraints for option | All |
| `add_array_item` | Add item to array | Array |
| `remove_array_item` | Remove item from array | Array |
| `reorder_array_item` | Move item in array | Array |
| `add_mcp_server` | Add MCP server config | Object (MCP) |
| `update_mcp_server` | Update MCP server | Object (MCP) |
| `remove_mcp_server` | Remove MCP server | Object (MCP) |
| `get_mcp_servers` | List all MCP servers | Object (MCP) |
| `load_configuration` | Load and merge configs | All (reused) |
| `save_configuration` | Save pending changes | All (reused) |
| `get_project_context` | Get save target context | N/A (reused) |

---

## Core Commands

### get_all_options

Get all configuration options of all types from merged configuration.

**Rust Signature**:
```rust
#[tauri::command]
pub async fn get_all_options(
    state: State<'_, AppState>
) -> Result<Vec<ConfigOption>, String>
```

**TypeScript Usage**:
```typescript
import { invoke } from '@tauri-apps/api/core';
import type { ConfigOption } from '$lib/types';

const options = await invoke<ConfigOption[]>('get_all_options');
```

**Returns**: Array of `ConfigOption` (see data-model.md)

**Behavior**:
1. Reads and merges global/project/custom configs (reuses 001-toggle-options logic)
2. Iterates all properties in schema
3. For each property:
   - Extracts value from merged config (or uses schema default)
   - Determines source (global/project/merged/default)
   - Extracts validation constraints from schema inspector cache
   - Creates `ConfigOption` with correct `ValueType`
4. Returns sorted list (by path, alphabetically)

**Example Response**:
```json
[
  {
    "path": "model",
    "label": "Model",
    "value": "claude-3-5-sonnet-20241022",
    "valueType": "string",
    "description": "Default language model",
    "source": "project",
    "validation": {
      "required": false,
      "enumValues": null,
      "pattern": null,
      "minValue": null,
      "maxValue": null,
      "minLength": null,
      "maxLength": null
    }
  },
  {
    "path": "theme",
    "label": "Theme",
    "value": "dark",
    "valueType": "string",
    "description": "UI theme",
    "source": "global",
    "validation": {
      "required": false,
      "enumValues": ["light", "dark", "auto"],
      "pattern": null,
      "minValue": null,
      "maxValue": null,
      "minLength": null,
      "maxLength": null
    }
  },
  {
    "path": "autoupdate",
    "label": "Auto Update",
    "value": true,
    "valueType": "boolean",
    "description": "Enable automatic updates",
    "source": "default",
    "validation": {
      "required": false,
      "enumValues": null,
      "pattern": null,
      "minValue": null,
      "maxValue": null,
      "minLength": null,
      "maxLength": null
    }
  }
]
```

**Error Cases**:
- Config file parsing error: `"Failed to parse configuration: <details>"`
- Schema fetch error: `"Failed to load schema: <details>"`
- File system error: `"Failed to read config file: <path>: <error>"`

---

### update_option

Update a configuration option value of any type.

**Rust Signature**:
```rust
#[tauri::command]
pub async fn update_option(
    option_path: String,
    new_value: serde_json::Value,
    state: State<'_, AppState>
) -> Result<(), String>
```

**TypeScript Usage**:
```typescript
// Update string
await invoke('update_option', {
  optionPath: 'model',
  newValue: 'gpt-4'
});

// Update number
await invoke('update_option', {
  optionPath: 'agent.timeout',
  newValue: 30
});

// Update boolean
await invoke('update_option', {
  optionPath: 'autoupdate',
  newValue: false
});

// Update object
await invoke('update_option', {
  optionPath: 'mcp.servers.myserver',
  newValue: {
    command: 'mcp-server',
    args: ['--port', '8080'],
    env: {}
  }
});
```

**Behavior**:
1. Validates `new_value` against schema constraints (type, enum, pattern, range)
2. If validation fails, returns error immediately
3. Stores change in `pending_changes` (not written to file yet)
4. Returns success

**Notes**:
- Changes are not persisted until `save_configuration()` is called
- Allows batching multiple updates before saving
- Optimistic updates in frontend should assume success

**Error Cases**:
- Invalid type: `"Expected string, got number for path: model"`
- Enum violation: `"Value must be one of: light, dark, auto"`
- Pattern violation: `"Value does not match pattern: ^[a-z0-9-]+$"`
- Range violation: `"Value must be between 0 and 100"`
- Required field: `"Field 'model' cannot be empty"`

---

### validate_option_value

Validate a value against schema constraints without saving.

**Rust Signature**:
```rust
#[tauri::command]
pub async fn validate_option_value(
    option_path: String,
    value: serde_json::Value,
    state: State<'_, AppState>
) -> Result<ValidationResult, String>
```

**TypeScript Usage**:
```typescript
const result = await invoke<ValidationResult>('validate_option_value', {
  optionPath: 'theme',
  value: 'purple'
});

if (!result.isValid) {
  console.error('Validation errors:', result.errors);
  // errors[0].message: "Value must be one of: light, dark, auto"
  // errors[0].errorType: "enum"
}
```

**Returns**:
```typescript
interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
}

interface ValidationError {
  fieldPath: string;
  message: string;
  errorType: 'required' | 'pattern' | 'range' | 'type' | 'enum';
}
```

**Validation Rules**:
1. **Type check**: Value matches schema type (string/number/boolean/object/array)
2. **Required check**: Non-empty if `required: true` in schema
3. **Enum check**: Value in `enum_values` list if defined
4. **Pattern check**: Value matches regex `pattern` if defined
5. **Range check**: Number within `min_value` / `max_value` if defined
6. **Length check**: String/array length within `min_length` / `max_length` if defined

**Performance**: <1ms per validation (cached schema lookup, simple checks)

---

### get_validation_constraints

Get validation constraints for a specific option (for UI rendering).

**Rust Signature**:
```rust
#[tauri::command]
pub async fn get_validation_constraints(
    option_path: String,
    state: State<'_, AppState>
) -> Result<ValidationConstraints, String>
```

**TypeScript Usage**:
```typescript
const constraints = await invoke<ValidationConstraints>('get_validation_constraints', {
  optionPath: 'theme'
});

if (constraints.enumValues) {
  // Render dropdown with options: ['light', 'dark', 'auto']
} else {
  // Render text input
}
```

**Returns**:
```typescript
interface ValidationConstraints {
  required: boolean;
  enumValues?: string[];
  pattern?: string;
  minValue?: number;
  maxValue?: number;
  minLength?: number;
  maxLength?: number;
}
```

**Use Case**: Frontend calls this once per option to determine UI rendering (enum dropdown vs. text input, show min/max labels, etc.)

---

## Array Commands

### add_array_item

Add an item to an array-type configuration option.

**Rust Signature**:
```rust
#[tauri::command]
pub async fn add_array_item(
    array_path: String,
    item: serde_json::Value,
    position: Option<usize>,
    state: State<'_, AppState>
) -> Result<(), String>
```

**TypeScript Usage**:
```typescript
// Append to end (position = null)
await invoke('add_array_item', {
  arrayPath: 'formatter.myformatter.args',
  item: '--write',
  position: null
});

// Insert at specific position
await invoke('add_array_item', {
  arrayPath: 'formatter.myformatter.args',
  item: '--config',
  position: 1
});
```

**Behavior**:
1. Reads current array from config
2. Inserts `item` at `position` (or appends if `position` is `null`)
3. Validates item type matches array schema
4. Stores in `pending_changes`

**JSONC Preservation**: Array is replaced wholesale (see research.md Decision 3)

**Error Cases**:
- Path not array: `"Path 'model' is not an array"`
- Invalid position: `"Position 10 out of bounds for array of length 3"`
- Type mismatch: `"Array expects string items, got number"`

---

### remove_array_item

Remove an item from an array by index.

**Rust Signature**:
```rust
#[tauri::command]
pub async fn remove_array_item(
    array_path: String,
    index: usize,
    state: State<'_, AppState>
) -> Result<(), String>
```

**TypeScript Usage**:
```typescript
await invoke('remove_array_item', {
  arrayPath: 'formatter.myformatter.args',
  index: 2
});
```

**Error Cases**:
- Index out of bounds: `"Index 5 out of bounds for array of length 3"`

---

### reorder_array_item

Move an array item to a different position.

**Rust Signature**:
```rust
#[tauri::command]
pub async fn reorder_array_item(
    array_path: String,
    from_index: usize,
    to_index: usize,
    state: State<'_, AppState>
) -> Result<(), String>
```

**TypeScript Usage**:
```typescript
// Move item at index 2 to index 0 (move up)
await invoke('reorder_array_item', {
  arrayPath: 'formatter.myformatter.args',
  fromIndex: 2,
  toIndex: 0
});
```

**Implementation**: Uses `Vec::swap` internally (efficient O(1) operation)

**Error Cases**:
- Invalid indices: `"Index 10 out of bounds for array of length 5"`

---

## MCP Server Commands

### add_mcp_server

Add a new MCP server configuration.

**Rust Signature**:
```rust
#[tauri::command]
pub async fn add_mcp_server(
    server_id: String,
    config: McpServerConfig,
    state: State<'_, AppState>
) -> Result<(), String>
```

**TypeScript Usage**:
```typescript
await invoke('add_mcp_server', {
  serverId: 'github',
  config: {
    serverId: 'github',
    command: 'mcp-server-github',
    arguments: ['--token', '{env:GITHUB_TOKEN}'],
    env: {},
    metadata: null
  }
});
```

**Behavior**:
1. Checks if `mcp.servers.{server_id}` already exists (error if duplicate)
2. Validates `config` structure
3. Adds to `pending_changes` at path `mcp.servers.{server_id}`

**Error Cases**:
- Duplicate ID: `"MCP server 'github' already exists"`
- Invalid command: `"Command path cannot be empty"`

---

### update_mcp_server

Update an existing MCP server configuration.

**Rust Signature**:
```rust
#[tauri::command]
pub async fn update_mcp_server(
    server_id: String,
    config: McpServerConfig,
    state: State<'_, AppState>
) -> Result<(), String>
```

**TypeScript Usage**:
```typescript
await invoke('update_mcp_server', {
  serverId: 'github',
  config: {
    serverId: 'github',
    command: 'mcp-server-github',
    arguments: ['--token', '{env:NEW_TOKEN}'],
    env: { PATH: '/usr/local/bin' },
    metadata: null
  }
});
```

**Error Cases**:
- Server not found: `"MCP server 'nonexistent' not found"`

---

### remove_mcp_server

Remove an MCP server configuration.

**Rust Signature**:
```rust
#[tauri::command]
pub async fn remove_mcp_server(
    server_id: String,
    state: State<'_, AppState>
) -> Result<(), String>
```

**TypeScript Usage**:
```typescript
await invoke('remove_mcp_server', {
  serverId: 'github'
});
```

**Behavior**: Removes key from `mcp.servers` object

**Error Cases**:
- Server not found: `"MCP server 'nonexistent' not found"`

---

### get_mcp_servers

Get all configured MCP servers.

**Rust Signature**:
```rust
#[tauri::command]
pub async fn get_mcp_servers(
    state: State<'_, AppState>
) -> Result<HashMap<String, McpServerConfig>, String>
```

**TypeScript Usage**:
```typescript
const servers = await invoke<Record<string, McpServerConfig>>('get_mcp_servers');

// servers = {
//   "filesystem": { command: "npx", arguments: [...], ... },
//   "github": { command: "mcp-server-github", arguments: [...], ... }
// }
```

**Returns**: HashMap where keys are server IDs and values are `McpServerConfig`

---

## Reused Commands from 001-toggle-options

These commands are reused as-is (no changes needed):

### load_configuration

Loads and merges configuration from all sources.

```rust
#[tauri::command]
pub async fn load_configuration(
    state: State<'_, AppState>
) -> Result<MergedConfiguration, String>
```

**Usage**: Called once on app startup to initialize configuration

---

### save_configuration

Saves all pending changes to the appropriate config file.

```rust
#[tauri::command]
pub async fn save_configuration(
    state: State<'_, AppState>
) -> Result<SaveResult, String>
```

**Behavior**:
1. Reads target config file (determined by project context)
2. Parses with CST (preserves comments)
3. Applies all `pending_changes`
4. Validates full config against schema
5. Writes back to file
6. Clears `pending_changes`

**Returns**:
```typescript
interface SaveResult {
  success: boolean;
  savedPath: string;
  error?: string;
}
```

---

### get_project_context

Get current project context (determines save target).

```rust
#[tauri::command]
pub async fn get_project_context(
    state: State<'_, AppState>
) -> Result<ProjectContext, String>
```

**Returns**:
```typescript
interface ProjectContext {
  isInProject: boolean;
  projectRoot?: string;
  targetConfigPath: string; // Where saves will go
}
```

---

## Error Handling

All commands return `Result<T, String>` where:
- `Ok(T)`: Command succeeded, returns data
- `Err(String)`: Command failed, returns user-friendly error message

**Error Message Guidelines** (per Constitution Principle V):
- ✅ Specific: Include file paths, field names, constraint details
- ✅ Actionable: Suggest resolution steps
- ❌ Generic: Avoid "operation failed", "invalid input"

**Examples**:
```rust
// ✅ Good
Err(format!(
    "Failed to parse configuration file at {}: invalid JSONC syntax at line 42",
    path.display()
))

// ✅ Good
Err(format!(
    "Validation failed for 'theme': must be one of: light, dark, auto (got: '{}')",
    value
))

// ❌ Bad
Err("Configuration error".to_string())

// ❌ Bad
Err("Invalid value".to_string())
```

---

## Frontend Error Handling Pattern

```typescript
try {
  await invoke('update_option', { optionPath, newValue });
} catch (error) {
  // error is the String from Rust Err()
  validationErrors.set(optionPath, error as string);
  validationErrors = new Map(validationErrors); // Trigger reactivity
}
```

---

## Performance Characteristics

| Command | Time Complexity | Typical Duration |
|---------|----------------|------------------|
| `get_all_options` | O(n) schema properties | 10-50ms |
| `update_option` | O(1) map insert | <1ms |
| `validate_option_value` | O(1) constraint checks | <1ms |
| `get_validation_constraints` | O(1) cached lookup | <1ms |
| `add_array_item` | O(n) array copy | <5ms |
| `remove_array_item` | O(n) array copy | <5ms |
| `reorder_array_item` | O(1) swap | <1ms |
| `add_mcp_server` | O(1) map insert | <1ms |
| `update_mcp_server` | O(1) map update | <1ms |
| `remove_mcp_server` | O(1) map delete | <1ms |
| `get_mcp_servers` | O(n) servers | <5ms |
| `save_configuration` | O(m) file size | 50-200ms |

**Notes**:
- n = number of items in collection
- m = config file size in bytes
- Meets SC-003 requirement (<300ms validation feedback)
- Meets SC-002 requirement (<1s for 200KB files)

---

## Testing Strategy

### Unit Tests (Rust)

```rust
#[cfg(test)]
mod tests {
    use super::*;
    
    #[tokio::test]
    async fn test_update_string_option() {
        let state = setup_test_state().await;
        
        let result = update_option(
            "model".to_string(),
            json!("gpt-4"),
            state.clone()
        ).await;
        
        assert!(result.is_ok());
    }
    
    #[tokio::test]
    async fn test_validate_enum_violation() {
        let state = setup_test_state().await;
        
        let result = validate_option_value(
            "theme".to_string(),
            json!("invalid"),
            state.clone()
        ).await;
        
        assert!(result.is_ok());
        let validation = result.unwrap();
        assert!(!validation.is_valid);
        assert_eq!(validation.errors[0].error_type, ValidationErrorType::Enum);
    }
    
    #[tokio::test]
    async fn test_array_add_remove() {
        let state = setup_test_state().await;
        
        // Add item
        add_array_item(
            "formatter.args".to_string(),
            json!("--write"),
            None,
            state.clone()
        ).await.unwrap();
        
        // Remove item
        remove_array_item(
            "formatter.args".to_string(),
            0,
            state.clone()
        ).await.unwrap();
    }
}
```

### Integration Tests (TypeScript)

```typescript
import { describe, it, expect } from 'vitest';
import { invoke } from '@tauri-apps/api/core';

describe('Configuration Editing', () => {
  it('should load all options', async () => {
    const options = await invoke<ConfigOption[]>('get_all_options');
    expect(options).toBeDefined();
    expect(options.length).toBeGreaterThan(0);
  });
  
  it('should update string option', async () => {
    await invoke('update_option', {
      optionPath: 'model',
      newValue: 'test-model'
    });
    
    const options = await invoke<ConfigOption[]>('get_all_options');
    const modelOption = options.find(o => o.path === 'model');
    expect(modelOption?.value).toBe('test-model');
  });
  
  it('should validate enum constraint', async () => {
    const result = await invoke<ValidationResult>('validate_option_value', {
      optionPath: 'theme',
      value: 'invalid'
    });
    
    expect(result.isValid).toBe(false);
    expect(result.errors[0].errorType).toBe('enum');
  });
});
```

---

## Summary

This API contract:
- ✅ Extends 001-toggle-options for all value types
- ✅ Follows Tauri architecture boundaries (Constitution Principle II)
- ✅ Uses explicit types throughout (Constitution Principle I)
- ✅ Provides actionable error messages (Constitution Principle V)
- ✅ Supports all requirements from spec.md (FR-001 through FR-020)
- ✅ Meets performance criteria (SC-003, SC-002, SC-010)
