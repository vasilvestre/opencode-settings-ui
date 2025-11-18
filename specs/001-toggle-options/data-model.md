# Data Model: Toggle Options

**Date**: 2025-11-18  
**Purpose**: Define data structures and entities for the toggle options feature

---

## Overview

This document defines the core data structures used in the toggle options feature. Structures are defined in both Rust (backend) and TypeScript (frontend) with matching shapes for serialization across the Tauri boundary.

---

## Core Entities

### 1. Configuration Option

Represents a single configurable setting extracted from an opencode.json file.

**Rust Definition** (`src-tauri/src/models/config_option.rs`):
```rust
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConfigOption {
    /// Option identifier (e.g., "autoupdate", "theme")
    pub name: String,
    
    /// Current value (for boolean options)
    pub value: serde_json::Value,
    
    /// Data type of the option
    pub data_type: DataType,
    
    /// Human-readable description from schema
    pub description: String,
    
    /// Default value from schema (if available)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub default_value: Option<serde_json::Value>,
    
    /// Where this value came from
    pub source: ConfigSource,
    
    /// JSON path in schema (e.g., "$.autoupdate")
    pub schema_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum DataType {
    Boolean,
    String,
    Number,
    Object,
    Array,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum ConfigSource {
    /// From ~/.config/opencode/opencode.json
    Global,
    
    /// From ./opencode.json (project-specific)
    Project,
    
    /// From OPENCODE_CONFIG environment variable
    Custom,
    
    /// Computed from multiple sources via deep merge
    Merged,
}
```

**TypeScript Definition** (`src/lib/types.ts`):
```typescript
export interface ConfigOption {
  name: string;
  value: unknown;
  dataType: 'boolean' | 'string' | 'number' | 'object' | 'array';
  description: string;
  defaultValue?: unknown;
  source: 'global' | 'project' | 'custom' | 'merged';
  schemaPath: string;
}
```

**Validation Rules**:
- `name` must not be empty
- `data_type` determines allowed values for `value` field
- `source` indicates config precedence for UI display

**State Transitions**: None (immutable value object)

---

### 2. Configuration File

Represents a physical opencode.json or JSONC file with metadata.

**Rust Definition** (`src-tauri/src/models/config_file.rs`):
```rust
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::time::SystemTime;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConfigFile {
    /// Absolute path to the configuration file
    pub file_path: PathBuf,
    
    /// Raw file content (preserves comments and formatting)
    #[serde(skip)]
    pub raw_content: String,
    
    /// Parsed JSON structure
    pub parsed_json: serde_json::Value,
    
    /// Validation status against schema
    pub validation_status: ValidationStatus,
    
    /// Last modification time
    #[serde(with = "systemtime_serde")]
    pub last_modified: SystemTime,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "status", rename_all = "lowercase")]
pub enum ValidationStatus {
    Valid,
    Invalid { errors: Vec<ValidationError> },
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ValidationError {
    /// JSON path to the invalid field (e.g., "$.model")
    pub field_path: String,
    
    /// Human-readable error message
    pub message: String,
    
    /// Error category (e.g., "type_mismatch", "required_field")
    pub error_type: String,
}

// Custom serialization for SystemTime
mod systemtime_serde {
    use serde::{Deserialize, Deserializer, Serializer};
    use std::time::{SystemTime, UNIX_EPOCH};

    pub fn serialize<S>(time: &SystemTime, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: Serializer,
    {
        let duration = time.duration_since(UNIX_EPOCH).unwrap();
        serializer.serialize_u64(duration.as_secs())
    }

    pub fn deserialize<'de, D>(deserializer: D) -> Result<SystemTime, D::Error>
    where
        D: Deserializer<'de>,
    {
        let secs = u64::deserialize(deserializer)?;
        Ok(UNIX_EPOCH + std::time::Duration::from_secs(secs))
    }
}
```

**TypeScript Definition** (`src/lib/types.ts`):
```typescript
export interface ConfigFile {
  filePath: string;
  parsedJson: Record<string, unknown>;
  validationStatus: ValidationStatus;
  lastModified: number; // Unix timestamp in seconds
}

export type ValidationStatus =
  | { status: 'valid' }
  | { status: 'invalid'; errors: ValidationError[] };

export interface ValidationError {
  fieldPath: string;
  message: string;
  errorType: string;
}
```

**Validation Rules**:
- `file_path` must exist and be readable
- `raw_content` must be valid JSONC (JSON with comments)
- `parsed_json` must match OpenCode schema
- `last_modified` tracks file changes for reload detection

**State Transitions**:
```
Initial → Loading → Parsed → Validated
                        ↓
                     Invalid (with errors)
```

---

### 3. Configuration Schema

Represents the OpenCode configuration schema used for validation and descriptions.

**Rust Definition** (`src-tauri/src/models/schema.rs`):
```rust
use serde::{Deserialize, Serialize};
use std::time::SystemTime;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConfigSchema {
    /// Schema URL (https://opencode.ai/config.json)
    pub schema_url: String,
    
    /// Parsed JSON Schema content
    pub schema_content: serde_json::Value,
    
    /// When this schema was cached (None if bundled)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cached_at: Option<SystemTime>,
    
    /// Schema version if available in $id or version field
    #[serde(skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
}

impl ConfigSchema {
    /// Get description for a specific config option
    pub fn get_description(&self, path: &str) -> Option<String> {
        // Navigate JSON Schema to find description field
        self.schema_content
            .pointer(&format!("/properties/{}", path))
            .and_then(|v| v.get("description"))
            .and_then(|v| v.as_str())
            .map(String::from)
    }
    
    /// Get default value for a config option
    pub fn get_default(&self, path: &str) -> Option<serde_json::Value> {
        self.schema_content
            .pointer(&format!("/properties/{}", path))
            .and_then(|v| v.get("default"))
            .cloned()
    }
    
    /// Get data type for a config option
    pub fn get_type(&self, path: &str) -> Option<DataType> {
        self.schema_content
            .pointer(&format!("/properties/{}", path))
            .and_then(|v| v.get("type"))
            .and_then(|v| v.as_str())
            .and_then(|s| match s {
                "boolean" => Some(DataType::Boolean),
                "string" => Some(DataType::String),
                "number" | "integer" => Some(DataType::Number),
                "object" => Some(DataType::Object),
                "array" => Some(DataType::Array),
                _ => None,
            })
    }
}
```

**TypeScript Definition** (`src/lib/types.ts`):
```typescript
export interface ConfigSchema {
  schemaUrl: string;
  schemaContent: Record<string, unknown>;
  cachedAt?: number; // Unix timestamp
  version?: string;
}
```

**Validation Rules**:
- `schema_url` must be a valid URL
- `schema_content` must be valid JSON Schema
- `version` extracted from `$id` or `version` field if present

---

### 4. Project Context

Represents the current context determining which configuration file to modify.

**Rust Definition** (`src-tauri/src/models/context.rs`):
```rust
use serde::{Deserialize, Serialize};
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectContext {
    /// Whether we're in a project directory
    pub is_in_project: bool,
    
    /// Project root directory (if in project)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub project_root: Option<PathBuf>,
    
    /// Path to the configuration file that will be modified
    pub target_config_path: PathBuf,
    
    /// Display name for UI (e.g., "Global" or "Project: my-app")
    pub display_name: String,
}

impl ProjectContext {
    pub fn global() -> Self {
        let config_dir = dirs::config_dir()
            .expect("No config directory")
            .join("opencode");
        
        Self {
            is_in_project: false,
            project_root: None,
            target_config_path: config_dir.join("opencode.json"),
            display_name: "Global".to_string(),
        }
    }
    
    pub fn project(root: PathBuf) -> Self {
        let name = root
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("Unknown")
            .to_string();
        
        Self {
            is_in_project: true,
            project_root: Some(root.clone()),
            target_config_path: root.join("opencode.json"),
            display_name: format!("Project: {}", name),
        }
    }
}
```

**TypeScript Definition** (`src/lib/types.ts`):
```typescript
export interface ProjectContext {
  isInProject: boolean;
  projectRoot?: string;
  targetConfigPath: string;
  displayName: string;
}
```

**Validation Rules**:
- If `is_in_project` is true, `project_root` must be set
- `target_config_path` must be an absolute path
- `display_name` used for UI display

---

### 5. Merged Configuration

Represents the final merged configuration from all sources.

**Rust Definition** (`src-tauri/src/models/merged_config.rs`):
```rust
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use super::config_option::ConfigOption;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MergedConfiguration {
    /// All configuration options (including non-boolean)
    pub options: Vec<ConfigOption>,
    
    /// Path to global config (if it exists)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub global_path: Option<PathBuf>,
    
    /// Path to project config (if it exists)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub project_path: Option<PathBuf>,
    
    /// Path to custom config from OPENCODE_CONFIG (if set)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub custom_path: Option<PathBuf>,
}

impl MergedConfiguration {
    /// Get only boolean options (for toggle UI)
    pub fn boolean_options(&self) -> Vec<ConfigOption> {
        self.options
            .iter()
            .filter(|opt| matches!(opt.data_type, DataType::Boolean))
            .cloned()
            .collect()
    }
}
```

**TypeScript Definition** (`src/lib/types.ts`):
```typescript
export interface MergedConfiguration {
  options: ConfigOption[];
  globalPath?: string;
  projectPath?: string;
  customPath?: string;
}
```

---

### 6. Save Result

Represents the outcome of a save operation.

**Rust Definition** (`src-tauri/src/models/save_result.rs`):
```rust
use serde::{Deserialize, Serialize};
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SaveResult {
    /// Whether save was successful
    pub success: bool,
    
    /// Path to the file that was saved
    pub saved_path: PathBuf,
    
    /// Error message (if save failed)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}
```

**TypeScript Definition** (`src/lib/types.ts`):
```typescript
export interface SaveResult {
  success: boolean;
  savedPath: string;
  error?: string;
}
```

---

## Entity Relationships

```
ProjectContext
    ↓ determines
ConfigFile (target)
    ↓ contains
ConfigOption (many)
    ↓ validated against
ConfigSchema

MergedConfiguration
    ← aggregates from
ConfigFile (global, project, custom)
    ↓ produces
ConfigOption (many with source tracking)
```

---

## Data Flow

1. **Load Phase**:
   - Detect `ProjectContext`
   - Load `ConfigFile` instances (global, project, custom)
   - Parse each file to `serde_json::Value`
   - Deep merge using research-defined algorithm
   - Extract `ConfigOption` instances with source tracking
   - Validate against `ConfigSchema`
   - Return `MergedConfiguration`

2. **Toggle Phase**:
   - User toggles `ConfigOption` in UI
   - Frontend updates local state (optimistic update)
   - No backend call yet (changes pending)

3. **Save Phase**:
   - Frontend sends modified options to backend
   - Backend identifies target `ConfigFile` from `ProjectContext`
   - Load raw content (preserves comments)
   - Use `jsonc-parser` CST to modify only changed values
   - Validate modified config against `ConfigSchema`
   - Write back to file system
   - Return `SaveResult`

---

## Error Handling

All operations use Rust's `Result<T, E>` pattern with custom error types:

```rust
#[derive(Debug, thiserror::Error)]
pub enum ConfigError {
    #[error("File not found: {0}")]
    FileNotFound(PathBuf),
    
    #[error("Invalid JSONC syntax: {0}")]
    ParseError(String),
    
    #[error("Schema validation failed: {0}")]
    ValidationError(String),
    
    #[error("Permission denied: {0}")]
    PermissionDenied(PathBuf),
    
    #[error("IO error: {0}")]
    IoError(#[from] std::io::Error),
}

pub type ConfigResult<T> = Result<T, ConfigError>;
```

TypeScript receives errors as strings via Tauri command error mapping.

---

## Storage Format

Configuration files are stored as JSONC on disk:

```jsonc
{
  // User preferences
  "theme": "opencode",
  "autoupdate": true,
  
  // Model configuration
  "model": "anthropic/claude-sonnet-4-5",
  
  /* Advanced settings */
  "agent": {
    "retries": 3
  }
}
```

**Preservation requirements** (from research):
- Comments (single-line `//` and multi-line `/* */`)
- Formatting (indentation, line breaks)
- Trailing commas
- Property order

---

## Next Steps

With the data model defined, proceed to:
1. Generate API contracts (Tauri commands)
2. Create quickstart guide
3. Update agent context
