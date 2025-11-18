# Tauri Command Contracts

**Date**: 2025-11-18  
**Purpose**: Define the API contracts between Rust backend and TypeScript frontend

---

## Overview

All backend operations are exposed via Tauri commands using the `#[tauri::command]` attribute. Commands are invoked from the frontend using `@tauri-apps/api/core`.

**Communication Pattern**:
- Frontend calls: `invoke('command_name', { param: value })`
- Rust executes: `#[tauri::command] async fn command_name(param: Type) -> Result<ReturnType, String>`
- Return value serialized as JSON and sent to frontend

---

## Command Definitions

### 1. Load Merged Configuration

**Purpose**: Load and merge all configuration files (global, project, custom) and return the merged result with source tracking.

**Rust Signature**:
```rust
#[tauri::command]
async fn load_merged_configuration() -> Result<MergedConfiguration, String>
```

**TypeScript Usage**:
```typescript
import { invoke } from '@tauri-apps/api/core';
import type { MergedConfiguration } from '$lib/types';

const config = await invoke<MergedConfiguration>('load_merged_configuration');
```

**Returns**:
```typescript
{
  options: ConfigOption[],
  globalPath?: string,
  projectPath?: string,
  customPath?: string
}
```

**Errors**:
- `"File not found: <path>"` - Configuration file doesn't exist
- `"Invalid JSONC syntax: <details>"` - Parse error
- `"IO error: <details>"` - File system error

**Behavior**:
1. Detect project context
2. Load global config from `~/.config/opencode/opencode.json` (if exists)
3. Load project config from `./opencode.json` (if in project and exists)
4. Load custom config from `OPENCODE_CONFIG` env var (if set)
5. Deep merge configs (global → project → custom)
6. Extract all options with source tracking
7. Fetch schema and enrich options with descriptions/defaults
8. Return merged configuration

---

### 2. Get Boolean Options

**Purpose**: Get only the boolean configuration options (filtered from merged config) for the toggle UI.

**Rust Signature**:
```rust
#[tauri::command]
async fn get_boolean_options() -> Result<Vec<ConfigOption>, String>
```

**TypeScript Usage**:
```typescript
import { invoke } from '@tauri-apps/api/core';
import type { ConfigOption } from '$lib/types';

const booleanOptions = await invoke<ConfigOption[]>('get_boolean_options');
```

**Returns**:
```typescript
ConfigOption[] // Only options where dataType === 'boolean'
```

**Errors**: Same as `load_merged_configuration`

**Behavior**:
1. Call `load_merged_configuration` internally
2. Filter to only boolean options
3. Return filtered list

---

### 3. Toggle Option

**Purpose**: Toggle a boolean configuration option (in-memory only, doesn't save to disk yet).

**Rust Signature**:
```rust
#[tauri::command]
async fn toggle_option(
    option_name: String,
    new_value: bool,
    state: tauri::State<'_, ConfigManager>
) -> Result<(), String>
```

**TypeScript Usage**:
```typescript
import { invoke } from '@tauri-apps/api/core';

await invoke('toggle_option', {
  optionName: 'autoupdate',
  newValue: true
});
```

**Parameters**:
- `option_name`: Configuration key (e.g., "autoupdate", "theme")
- `new_value`: New boolean value

**Returns**: `void` (empty success)

**Errors**:
- `"Option not found: <name>"` - Option doesn't exist in config
- `"Option is not boolean: <name>"` - Attempted to toggle non-boolean option

**Behavior**:
1. Validate option exists and is boolean
2. Update in-memory pending changes (stored in `ConfigManager` state)
3. Mark as modified (dirty flag)
4. Don't write to disk yet (allows batching multiple changes)

**Note**: This command uses Tauri state management to track pending changes. Changes aren't persisted until `save_configuration` is called.

---

### 4. Save Configuration

**Purpose**: Persist all pending configuration changes to the appropriate file.

**Rust Signature**:
```rust
#[tauri::command]
async fn save_configuration(
    state: tauri::State<'_, ConfigManager>
) -> Result<SaveResult, String>
```

**TypeScript Usage**:
```typescript
import { invoke } from '@tauri-apps/api/core';
import type { SaveResult } from '$lib/types';

const result = await invoke<SaveResult>('save_configuration');
console.log(`Saved to: ${result.savedPath}`);
```

**Returns**:
```typescript
{
  success: boolean,
  savedPath: string,
  error?: string
}
```

**Errors**:
- `"No changes to save"` - No pending modifications
- `"Permission denied: <path>"` - Can't write to config file
- `"Validation failed: <details>"` - Modified config doesn't pass schema validation
- `"IO error: <details>"` - File system error

**Behavior**:
1. Get pending changes from state
2. Determine target file based on project context
3. Load current file content (raw JSONC)
4. Use `jsonc-parser` CST to apply changes (preserves comments/formatting)
5. Validate modified config against schema
6. Create backup of original file
7. Write modified content to disk
8. Update file permissions (preserve original)
9. Clear pending changes from state
10. Return save result

---

### 5. Validate Configuration

**Purpose**: Validate the current configuration against the OpenCode schema without saving.

**Rust Signature**:
```rust
#[tauri::command]
async fn validate_configuration() -> Result<ValidationResult, String>
```

**TypeScript Usage**:
```typescript
import { invoke } from '@tauri-apps/api/core';
import type { ValidationResult } from '$lib/types';

const result = await invoke<ValidationResult>('validate_configuration');
if (!result.isValid) {
  console.error('Validation errors:', result.errors);
}
```

**Returns**:
```typescript
{
  isValid: boolean,
  errors: ValidationError[]
}

interface ValidationError {
  fieldPath: string,
  message: string,
  errorType: string
}
```

**Errors**: Generally doesn't error—validation failures are returned in the result object

**Behavior**:
1. Load merged configuration
2. Fetch schema (cached or bundled)
3. Validate using JSON Schema validation
4. Return validation results with specific error details

---

### 6. Get Project Context

**Purpose**: Get the current project context to determine which config file will be modified.

**Rust Signature**:
```rust
#[tauri::command]
async fn get_project_context(
    state: tauri::State<'_, ConfigManager>
) -> Result<ProjectContext, String>
```

**TypeScript Usage**:
```typescript
import { invoke } from '@tauri-apps/api/core';
import type { ProjectContext } from '$lib/types';

const context = await invoke<ProjectContext>('get_project_context');
console.log(`Editing: ${context.displayName}`);
console.log(`Will save to: ${context.targetConfigPath}`);
```

**Returns**:
```typescript
{
  isInProject: boolean,
  projectRoot?: string,
  targetConfigPath: string,
  displayName: string
}
```

**Errors**: Generally doesn't error—always returns a valid context (defaults to global)

**Behavior**:
1. Check CLI arguments for project path
2. Check `OPENCODE_SETTINGS_PROJECT` environment variable
3. Load saved project preference
4. Default to global context
5. Return current context

---

### 7. Set Project Context

**Purpose**: Change the project context (switch between global and project mode).

**Rust Signature**:
```rust
#[tauri::command]
async fn set_project_context(
    project_path: Option<String>,
    state: tauri::State<'_, ConfigManager>,
    app: tauri::AppHandle
) -> Result<ProjectContext, String>
```

**TypeScript Usage**:
```typescript
import { invoke } from '@tauri-apps/api/core';
import type { ProjectContext } from '$lib/types';

// Switch to global mode
const globalContext = await invoke<ProjectContext>('set_project_context', {
  projectPath: null
});

// Switch to project mode
const projectContext = await invoke<ProjectContext>('set_project_context', {
  projectPath: '/home/user/projects/my-app'
});
```

**Parameters**:
- `project_path`: Path to project directory (or `null` for global mode)

**Returns**: New `ProjectContext`

**Errors**:
- `"Path does not exist: <path>"` - Provided project path is invalid
- `"Not a directory: <path>"` - Path exists but isn't a directory

**Behavior**:
1. Validate project path (if provided)
2. Update context in state
3. Save preference for next app launch
4. Clear pending changes (context switch discards unsaved changes)
5. Return new context

---

### 8. Get Config Schema

**Purpose**: Get the OpenCode configuration schema for validation and option metadata.

**Rust Signature**:
```rust
#[tauri::command]
async fn get_config_schema(
    state: tauri::State<'_, SchemaManager>
) -> Result<serde_json::Value, String>
```

**TypeScript Usage**:
```typescript
import { invoke } from '@tauri-apps/api/core';

const schema = await invoke<Record<string, unknown>>('get_config_schema');
```

**Returns**: Full JSON Schema object

**Errors**: Generally doesn't error—uses bundled schema as fallback

**Behavior**:
1. Check in-memory cache
2. If not cached, load from disk cache
3. If not on disk, use bundled schema
4. Return schema

---

### 9. Update Config Schema

**Purpose**: Trigger a background update of the configuration schema from the remote URL.

**Rust Signature**:
```rust
#[tauri::command]
async fn update_config_schema(
    state: tauri::State<'_, SchemaManager>
) -> Result<(), String>
```

**TypeScript Usage**:
```typescript
import { invoke } from '@tauri-apps/api/core';

// Non-blocking background update
await invoke('update_config_schema');
```

**Returns**: `void` (fires and forgets)

**Errors**: Doesn't surface errors—update happens in background

**Behavior**:
1. Spawn background task
2. Fetch schema from https://opencode.ai/config.json
3. Validate fetched schema
4. Update in-memory cache
5. Write to disk cache
6. Return immediately (don't wait for completion)

---

### 10. Discard Changes

**Purpose**: Discard all pending configuration changes without saving.

**Rust Signature**:
```rust
#[tauri::command]
async fn discard_changes(
    state: tauri::State<'_, ConfigManager>
) -> Result<(), String>
```

**TypeScript Usage**:
```typescript
import { invoke } from '@tauri-apps/api/core';

await invoke('discard_changes');
```

**Returns**: `void`

**Errors**: Never errors

**Behavior**:
1. Clear pending changes from state
2. Reset dirty flag

---

## State Management

The Rust backend maintains state using Tauri's managed state:

```rust
pub struct ConfigManager {
    current_context: Arc<RwLock<ProjectContext>>,
    pending_changes: Arc<RwLock<HashMap<String, serde_json::Value>>>,
    is_dirty: Arc<RwLock<bool>>,
}

pub struct SchemaManager {
    cached_schema: Arc<RwLock<serde_json::Value>>,
    last_update: Arc<RwLock<Option<SystemTime>>>,
}

// Registration in main
tauri::Builder::default()
    .manage(ConfigManager::new())
    .manage(SchemaManager::new())
    .invoke_handler(tauri::generate_handler![
        load_merged_configuration,
        get_boolean_options,
        toggle_option,
        save_configuration,
        validate_configuration,
        get_project_context,
        set_project_context,
        get_config_schema,
        update_config_schema,
        discard_changes
    ])
```

---

## Error Handling Pattern

All commands return `Result<T, String>` where:
- `Ok(T)`: Success with typed return value
- `Err(String)`: Human-readable error message for display to user

TypeScript error handling:
```typescript
try {
  const result = await invoke('command_name', { param: value });
  // Handle success
} catch (error) {
  // error is a string - display to user
  console.error(error);
}
```

---

## Command Sequence Examples

### Example 1: Load and Toggle Option

```typescript
// 1. Load config on app startup
const config = await invoke<MergedConfiguration>('load_merged_configuration');

// 2. Get project context for display
const context = await invoke<ProjectContext>('get_project_context');
console.log(`Editing: ${context.displayName}`);

// 3. User toggles option
await invoke('toggle_option', {
  optionName: 'autoupdate',
  newValue: true
});

// 4. Save changes
const result = await invoke<SaveResult>('save_configuration');
if (result.success) {
  console.log(`Saved to: ${result.savedPath}`);
}
```

### Example 2: Switch Context

```typescript
// 1. User clicks "Configure for project"
const projectPath = await showDirectoryPicker();

// 2. Set new context
const newContext = await invoke<ProjectContext>('set_project_context', {
  projectPath: projectPath
});

// 3. Reload config for new context
const config = await invoke<MergedConfiguration>('load_merged_configuration');
```

### Example 3: Validate Before Save

```typescript
// 1. User makes multiple changes
await invoke('toggle_option', { optionName: 'autoupdate', newValue: false });
await invoke('toggle_option', { optionName: 'share', newValue: true });

// 2. Validate before saving
const validation = await invoke<ValidationResult>('validate_configuration');
if (!validation.isValid) {
  // Show errors to user
  alert(`Validation errors:\n${validation.errors.map(e => e.message).join('\n')}`);
  return;
}

// 3. Save if valid
await invoke<SaveResult>('save_configuration');
```

---

## Next Steps

With contracts defined, proceed to:
1. Generate quickstart guide
2. Update agent context with new technologies
