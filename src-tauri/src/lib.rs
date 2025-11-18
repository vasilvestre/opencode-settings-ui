mod config;
mod schema;
mod schema_inspector;

use config::{ConfigManager, ConfigScope};
use schema::SchemaManager;
use schema_inspector::SchemaInspector;
use serde_json::Value;
use tauri::Manager;

// Initialize the config manager as a singleton
fn get_config_manager() -> &'static ConfigManager {
    static CONFIG_MANAGER: std::sync::OnceLock<ConfigManager> = std::sync::OnceLock::new();
    CONFIG_MANAGER.get_or_init(ConfigManager::new)
}

/// Load and merge all configuration sources
#[tauri::command]
fn load_merged_config() -> Result<Value, String> {
    get_config_manager()
        .load_merged_config()
        .map_err(|e| e.to_string())
}

/// Load configuration from a specific scope (without merging)
#[tauri::command]
fn load_config_scope(scope: String) -> Result<Option<Value>, String> {
    let config_scope = parse_scope(&scope)?;
    get_config_manager()
        .load_scope(config_scope)
        .map_err(|e| e.to_string())
}

/// Save configuration to a specific scope
#[tauri::command]
fn save_config_scope(scope: String, config: Value) -> Result<(), String> {
    let config_scope = parse_scope(&scope)?;
    get_config_manager()
        .save_scope(config_scope, &config)
        .map_err(|e| e.to_string())
}

/// Get all configuration sources with metadata
#[tauri::command]
fn get_config_sources() -> Result<Vec<ConfigSourceInfo>, String> {
    let sources = get_config_manager()
        .get_sources()
        .map_err(|e| e.to_string())?;

    Ok(sources
        .into_iter()
        .map(|source| ConfigSourceInfo {
            scope: source.scope,
            path: source.path.display().to_string(),
            content: source.content,
        })
        .collect())
}

/// Get the file path for a specific config scope
#[tauri::command]
fn get_config_path(scope: String) -> Result<String, String> {
    let config_scope = parse_scope(&scope)?;
    get_config_manager()
        .get_scope_path(config_scope)
        .map(|path| path.display().to_string())
        .map_err(|e| e.to_string())
}

/// Check if a config file exists for a given scope
#[tauri::command]
fn config_scope_exists(scope: String) -> Result<bool, String> {
    let config_scope = parse_scope(&scope)?;
    Ok(get_config_manager().scope_exists(config_scope))
}

/// Get all boolean options from the merged configuration
#[tauri::command]
fn get_boolean_options() -> Result<Vec<BooleanOption>, String> {
    let merged = get_config_manager()
        .load_merged_config()
        .map_err(|e| e.to_string())?;
    
    let options = extract_boolean_fields(&merged, "");
    Ok(options)
}

/// Get all configuration options (all types) from the merged configuration
#[tauri::command]
async fn get_all_options(
    state: tauri::State<'_, SchemaManager>,
) -> Result<Vec<ConfigOption>, String> {
    let merged = get_config_manager()
        .load_merged_config()
        .map_err(|e| e.to_string())?;
    
    let schema = state.get_schema().await;
    let inspector = SchemaInspector::new(&schema);
    
    let options = extract_all_fields_with_metadata(&merged, "", &inspector, &schema);
    Ok(options)
}

/// Get all configuration options from a specific scope
/// Returns all schema properties with is_set=true for values present in config
#[tauri::command]
async fn get_options_from_scope(
    scope: String,
    state: tauri::State<'_, SchemaManager>,
) -> Result<Vec<ConfigOption>, String> {
    let config_scope = parse_scope(&scope)?;
    let config = get_config_manager()
        .load_scope(config_scope)
        .map_err(|e| e.to_string())?
        .unwrap_or_else(|| Value::Object(serde_json::Map::new()));
    
    let schema = state.get_schema().await;
    let inspector = SchemaInspector::new(&schema);
    
    let options = extract_fields_with_schema(&config, "", &inspector, &schema, config_scope);
    Ok(options)
}

/// Toggle a boolean option in the configuration
#[tauri::command]
fn toggle_option(scope: String, path: String, current_value: bool) -> Result<(), String> {
    let config_scope = parse_scope(&scope)?;
    
    // Load the current scope config
    let mut config = get_config_manager()
        .load_scope(config_scope)
        .map_err(|e| e.to_string())?
        .unwrap_or_else(|| Value::Object(serde_json::Map::new()));
    
    // Set the new value at the given path
    set_value_at_path(&mut config, &path, Value::Bool(!current_value))
        .map_err(|e| e.to_string())?;
    
    // Save the updated config
    get_config_manager()
        .save_scope(config_scope, &config)
        .map_err(|e| e.to_string())
}

/// Get validation constraints for a specific option path
#[tauri::command]
async fn get_validation_constraints(
    path: String,
    state: tauri::State<'_, SchemaManager>,
) -> Result<ValidationConstraints, String> {
    let schema = state.get_schema().await;
    let inspector = SchemaInspector::new(&schema);
    
    Ok(inspector.get_constraints(&path))
}

/// Validate a single option value against its constraints
#[tauri::command]
async fn validate_option_value(
    path: String,
    value: Value,
    state: tauri::State<'_, SchemaManager>,
) -> Result<ValidationResult, String> {
    let schema = state.get_schema().await;
    let inspector = SchemaInspector::new(&schema);
    
    let constraints = inspector.get_constraints(&path);
    let errors = validate_value_against_constraints(&path, &value, &constraints);
    
    Ok(ValidationResult {
        is_valid: errors.is_empty(),
        errors,
    })
}

/// Update a single option value in the configuration
#[tauri::command]
fn update_option(scope: String, path: String, value: Value) -> Result<(), String> {
    let config_scope = parse_scope(&scope)?;
    
    // Load the current scope config
    let mut config = get_config_manager()
        .load_scope(config_scope)
        .map_err(|e| e.to_string())?
        .unwrap_or_else(|| Value::Object(serde_json::Map::new()));
    
    // Set the new value at the given path
    set_value_at_path(&mut config, &path, value)
        .map_err(|e| e.to_string())?;
    
    // Save the updated config
    get_config_manager()
        .save_scope(config_scope, &config)
        .map_err(|e| e.to_string())
}

/// Add an item to an array-type configuration option
#[tauri::command]
fn add_array_item(
    scope: String,
    array_path: String,
    item: Value,
    position: Option<usize>,
) -> Result<(), String> {
    let config_scope = parse_scope(&scope)?;
    
    // Load the current scope config
    let mut config = get_config_manager()
        .load_scope(config_scope)
        .map_err(|e| e.to_string())?
        .unwrap_or_else(|| Value::Object(serde_json::Map::new()));
    
    // Get the current array
    let current_value = get_value_at_path(&config, &array_path)
        .ok_or_else(|| format!("Path '{}' not found", array_path))?;
    
    let mut array = current_value
        .as_array()
        .ok_or_else(|| format!("Path '{}' is not an array", array_path))?
        .clone();
    
    // Insert item at position or append
    if let Some(pos) = position {
        if pos > array.len() {
            return Err(format!(
                "Position {} out of bounds for array of length {}",
                pos,
                array.len()
            ));
        }
        array.insert(pos, item);
    } else {
        array.push(item);
    }
    
    // Update the config with the new array
    set_value_at_path(&mut config, &array_path, Value::Array(array))
        .map_err(|e| e.to_string())?;
    
    // Save the updated config
    get_config_manager()
        .save_scope(config_scope, &config)
        .map_err(|e| e.to_string())
}

/// Remove an item from an array by index
#[tauri::command]
fn remove_array_item(
    scope: String,
    array_path: String,
    index: usize,
) -> Result<(), String> {
    let config_scope = parse_scope(&scope)?;
    
    // Load the current scope config
    let mut config = get_config_manager()
        .load_scope(config_scope)
        .map_err(|e| e.to_string())?
        .unwrap_or_else(|| Value::Object(serde_json::Map::new()));
    
    // Get the current array
    let current_value = get_value_at_path(&config, &array_path)
        .ok_or_else(|| format!("Path '{}' not found", array_path))?;
    
    let mut array = current_value
        .as_array()
        .ok_or_else(|| format!("Path '{}' is not an array", array_path))?
        .clone();
    
    // Check bounds
    if index >= array.len() {
        return Err(format!(
            "Index {} out of bounds for array of length {}",
            index,
            array.len()
        ));
    }
    
    // Remove item
    array.remove(index);
    
    // Update the config with the new array
    set_value_at_path(&mut config, &array_path, Value::Array(array))
        .map_err(|e| e.to_string())?;
    
    // Save the updated config
    get_config_manager()
        .save_scope(config_scope, &config)
        .map_err(|e| e.to_string())
}

/// Reorder an array item by moving it from one position to another
#[tauri::command]
fn reorder_array_item(
    scope: String,
    array_path: String,
    from_index: usize,
    to_index: usize,
) -> Result<(), String> {
    let config_scope = parse_scope(&scope)?;
    
    // Load the current scope config
    let mut config = get_config_manager()
        .load_scope(config_scope)
        .map_err(|e| e.to_string())?
        .unwrap_or_else(|| Value::Object(serde_json::Map::new()));
    
    // Get the current array
    let current_value = get_value_at_path(&config, &array_path)
        .ok_or_else(|| format!("Path '{}' not found", array_path))?;
    
    let mut array = current_value
        .as_array()
        .ok_or_else(|| format!("Path '{}' is not an array", array_path))?
        .clone();
    
    // Check bounds
    if from_index >= array.len() || to_index >= array.len() {
        return Err(format!(
            "Index out of bounds for array of length {}",
            array.len()
        ));
    }
    
    // Remove item from old position
    let item = array.remove(from_index);
    
    // Insert at new position
    array.insert(to_index, item);
    
    // Update the config with the new array
    set_value_at_path(&mut config, &array_path, Value::Array(array))
        .map_err(|e| e.to_string())?;
    
    // Save the updated config
    get_config_manager()
        .save_scope(config_scope, &config)
        .map_err(|e| e.to_string())
}

/// Validate configuration against schema
#[tauri::command]
async fn validate_configuration(
    config: Value,
    state: tauri::State<'_, SchemaManager>,
) -> Result<ValidationResult, String> {
    let schema = state.get_schema().await;
    
    // For MVP, just check that boolean fields have boolean values
    let issues = validate_boolean_types(&config, &schema);
    
    Ok(ValidationResult {
        is_valid: issues.is_empty(),
        errors: issues,
    })
}

// Helper types and functions

#[derive(serde::Serialize)]
struct ConfigSourceInfo {
    scope: ConfigScope,
    path: String,
    content: Value,
}

#[derive(serde::Serialize)]
struct BooleanOption {
    path: String,
    value: bool,
    label: String,
}

/// Configuration value type discriminator
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ValueType {
    Boolean,
    String,
    Number,
    Object,
    Array,
    Null,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(untagged)]
pub enum ConfigValue {
    Boolean(bool),
    String(String),
    Number(f64),
    Object(serde_json::Map<String, Value>),
    Array(Vec<Value>),
    Null,
}

impl ConfigValue {
    /// Get the type discriminator for this value
    fn value_type(&self) -> ValueType {
        match self {
            ConfigValue::Boolean(_) => ValueType::Boolean,
            ConfigValue::String(_) => ValueType::String,
            ConfigValue::Number(_) => ValueType::Number,
            ConfigValue::Object(_) => ValueType::Object,
            ConfigValue::Array(_) => ValueType::Array,
            ConfigValue::Null => ValueType::Null,
        }
    }
    
    /// Create ConfigValue from serde_json::Value
    fn from_json(value: &Value) -> Self {
        match value {
            Value::Bool(b) => ConfigValue::Boolean(*b),
            Value::String(s) => ConfigValue::String(s.clone()),
            Value::Number(n) => ConfigValue::Number(n.as_f64().unwrap_or(0.0)),
            Value::Object(obj) => ConfigValue::Object(obj.clone()),
            Value::Array(arr) => ConfigValue::Array(arr.clone()),
            Value::Null => ConfigValue::Null,
        }
    }
}

/// Type-specific validation rules extracted from JSON Schema
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ValidationConstraints {
    pub required: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub enum_values: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pattern: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub min_value: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max_value: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub min_length: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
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

/// Type of validation error
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ValidationErrorType {
    Required,
    Pattern,
    Range,
    Type,
    Enum,
}

/// Details about a validation failure
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ValidationError {
    pub field_path: String,
    pub message: String,
    pub error_type: ValidationErrorType,
}

/// Configuration for an MCP (Model Context Protocol) server
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct McpServerConfig {
    pub server_id: String,
    pub command: String,
    #[serde(default)]
    pub arguments: Vec<String>,
    #[serde(default)]
    pub env: std::collections::HashMap<String, String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub metadata: Option<Value>,
}

/// Configuration for code formatters
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct FormatterConfig {
    pub enabled: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub command: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub arguments: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub extensions: Option<Vec<String>>,
    #[serde(flatten, skip_serializing_if = "Option::is_none")]
    pub custom_properties: Option<serde_json::Map<String, Value>>,
}

/// Represents an item within an array-type configuration
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ArrayItem {
    pub index: usize,
    pub value: Value,
    pub item_type: ValueType,
}

#[derive(serde::Serialize, serde::Deserialize)]
pub struct ConfigOption {
    pub path: String,
    pub label: String,
    pub value: ConfigValue,
    #[serde(rename = "valueType")]
    pub value_type: ValueType,
    pub description: String,
    pub source: ConfigScope,
    pub validation: ValidationConstraints,
    #[serde(rename = "isSet")]
    pub is_set: bool,
}

/// Result of validating a configuration value
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ValidationResult {
    #[serde(rename = "isValid")]
    pub is_valid: bool,
    pub errors: Vec<ValidationError>,
}

fn parse_scope(scope: &str) -> Result<ConfigScope, String> {
    match scope.to_lowercase().as_str() {
        "global" => Ok(ConfigScope::Global),
        "project" => Ok(ConfigScope::Project),
        "custom" => Ok(ConfigScope::Custom),
        _ => Err(format!("Invalid scope: '{}'", scope)),
    }
}

/// Extract boolean fields from a JSON value recursively
fn extract_boolean_fields(value: &Value, prefix: &str) -> Vec<BooleanOption> {
    let mut options = Vec::new();
    
    if let Some(obj) = value.as_object() {
        for (key, val) in obj {
            let path = if prefix.is_empty() {
                key.clone()
            } else {
                format!("{}.{}", prefix, key)
            };
            
            if let Some(bool_val) = val.as_bool() {
                options.push(BooleanOption {
                    path: path.clone(),
                    value: bool_val,
                    label: path_to_label(&path),
                });
            } else if val.is_object() {
                // Recurse into nested objects
                options.extend(extract_boolean_fields(val, &path));
            }
        }
    }
    
    options
}

/// Extract all fields from a JSON value recursively with schema metadata
fn extract_all_fields_with_metadata(
    value: &Value,
    prefix: &str,
    inspector: &SchemaInspector,
    schema: &Value,
) -> Vec<ConfigOption> {
    let mut options = Vec::new();
    
    if let Some(obj) = value.as_object() {
        for (key, val) in obj {
            let path = if prefix.is_empty() {
                key.clone()
            } else {
                format!("{}.{}", prefix, key)
            };
            
            let config_value = ConfigValue::from_json(val);
            let value_type = config_value.value_type();
            
            // Get metadata from schema
            let validation = inspector.get_constraints(&path);
            let description = inspector.get_description(schema, &path);
            
            // For objects, recurse into them but also include the object itself
            if val.is_object() {
                options.push(ConfigOption {
                    path: path.clone(),
                    label: path_to_label(&path),
                    value: config_value,
                    value_type,
                    description,
                    source: ConfigScope::Global, // TODO: Track actual source from merger
                    validation,
                    is_set: true,
                });
                options.extend(extract_all_fields_with_metadata(val, &path, inspector, schema));
            } else {
                options.push(ConfigOption {
                    path: path.clone(),
                    label: path_to_label(&path),
                    value: config_value,
                    value_type,
                    description,
                    source: ConfigScope::Global, // TODO: Track actual source from merger
                    validation,
                    is_set: true,
                });
            }
        }
    }
    
    options
}

/// Extract fields from schema with is_set flags based on config values
fn extract_fields_with_schema(
    config: &Value,
    prefix: &str,
    inspector: &SchemaInspector,
    schema: &Value,
    scope: ConfigScope,
) -> Vec<ConfigOption> {
    let mut options = Vec::new();
    
    // Get all properties from current schema level
    if let Some(schema_obj) = schema.get("properties").and_then(|p| p.as_object()) {
        for (key, prop_schema) in schema_obj {
            let path = if prefix.is_empty() {
                key.clone()
            } else {
                format!("{}.{}", prefix, key)
            };
            
            // Check if this property is set in the config
            let config_value_opt = get_value_at_path(config, &path);
            let is_set = config_value_opt.is_some();
            
            // Get metadata from schema
            let validation = inspector.get_constraints(&path);
            let description = inspector.get_description(schema, &path);
            
            // If set, use actual value; otherwise use a default value based on schema type
            let (config_value, value_type) = if let Some(val) = config_value_opt {
                let cv = ConfigValue::from_json(val);
                let vt = cv.value_type();
                (cv, vt)
            } else {
                // Not set - use schema type to create an appropriate default
                let schema_type = inspector.get_value_type(&path).unwrap_or(ValueType::Null);
                let default_value = match schema_type {
                    ValueType::Boolean => ConfigValue::Boolean(false),
                    ValueType::String => ConfigValue::String(String::new()),
                    ValueType::Number => ConfigValue::Number(0.0),
                    ValueType::Object => ConfigValue::Object(serde_json::Map::new()),
                    ValueType::Array => ConfigValue::Array(Vec::new()),
                    ValueType::Null => ConfigValue::Null,
                };
                (default_value, schema_type)
            };
            
            options.push(ConfigOption {
                path: path.clone(),
                label: path_to_label(&path),
                value: config_value,
                value_type,
                description,
                source: scope,
                validation,
                is_set,
            });
            
            // Recurse into objects (both set and unset)
            if value_type == ValueType::Object {
                if is_set {
                    // For set objects, recurse with actual config values
                    if let Some(val) = config_value_opt {
                        options.extend(extract_fields_with_schema(val, &path, inspector, prop_schema, scope));
                    }
                } else {
                    // For unset objects, recurse with empty config to extract schema properties
                    let empty_config = Value::Object(serde_json::Map::new());
                    options.extend(extract_fields_with_schema(&empty_config, &path, inspector, prop_schema, scope));
                }
            }
        }
    }
    
    // Also extract any config values not in schema (for dynamic keys like mcp.*, formatter.*)
    if let Some(config_obj) = config.as_object() {
        for (key, val) in config_obj {
            let path = if prefix.is_empty() {
                key.clone()
            } else {
                format!("{}.{}", prefix, key)
            };
            
            // Skip if already processed from schema
            let is_schema_prop = schema
                .get("properties")
                .and_then(|p| p.as_object())
                .map(|obj| obj.contains_key(key))
                .unwrap_or(false);
            
            if !is_schema_prop {
                let config_value = ConfigValue::from_json(val);
                let value_type = config_value.value_type();
                let validation = inspector.get_constraints(&path);
                let description = inspector.get_description(schema, &path);
                
                options.push(ConfigOption {
                    path: path.clone(),
                    label: path_to_label(&path),
                    value: config_value,
                    value_type,
                    description,
                    source: scope,
                    validation,
                    is_set: true,
                });
                
                // Recurse for objects
                if val.is_object() {
                    options.extend(extract_fields_with_schema(val, &path, inspector, schema, scope));
                }
            }
        }
    }
    
    options
}

/// Extract all fields from a JSON value recursively (legacy, for backward compatibility)
fn extract_all_fields(value: &Value, prefix: &str) -> Vec<ConfigOption> {
    let mut options = Vec::new();
    
    if let Some(obj) = value.as_object() {
        for (key, val) in obj {
            let path = if prefix.is_empty() {
                key.clone()
            } else {
                format!("{}.{}", prefix, key)
            };
            
            let config_value = ConfigValue::from_json(val);
            let value_type = config_value.value_type();
            
            // For objects, recurse into them but also include the object itself
            if val.is_object() {
                options.push(ConfigOption {
                    path: path.clone(),
                    label: path_to_label(&path),
                    value: config_value,
                    value_type,
                    description: String::new(),
                    source: ConfigScope::Global,
                    validation: ValidationConstraints::default(),
                    is_set: true,
                });
                options.extend(extract_all_fields(val, &path));
            } else {
                options.push(ConfigOption {
                    path: path.clone(),
                    label: path_to_label(&path),
                    value: config_value,
                    value_type,
                    description: String::new(),
                    source: ConfigScope::Global,
                    validation: ValidationConstraints::default(),
                    is_set: true,
                });
            }
        }
    }
    
    options
}

/// Convert a full path to a human-readable label
/// Smart labeling based on context:
/// - "mcp.deepwiki.enabled" -> "Deepwiki" (MCP plugin name)
/// - "formatter.stylelint.disabled" -> "Stylelint" (formatter name)
/// - "autoupdate" -> "Autoupdate"
/// - "other.path.enabled" -> "Other > Path > Enabled" (full path for context)
fn path_to_label(path: &str) -> String {
    let parts: Vec<&str> = path.split('.').collect();
    
    // For mcp.X.enabled/disabled -> use X (the plugin/service name is what matters)
    if parts.len() == 3 && parts[0] == "mcp" && (parts[2] == "enabled" || parts[2] == "disabled") {
        return capitalize_segment(parts[1]);
    }
    
    // For formatter.X.enabled/disabled -> use X (the formatter name is what matters)
    if parts.len() == 3 && parts[0] == "formatter" && (parts[2] == "enabled" || parts[2] == "disabled") {
        return capitalize_segment(parts[1]);
    }
    
    // Default: show full path with separators for context
    parts.iter()
        .map(|segment| capitalize_segment(segment))
        .collect::<Vec<_>>()
        .join(" > ")
}

/// Capitalize a path segment, handling snake_case and kebab-case
fn capitalize_segment(segment: &str) -> String {
    segment.replace(['-', '_'], " ")
        .split_whitespace()
        .map(|word| {
            let mut chars = word.chars();
            match chars.next() {
                None => String::new(),
                Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

/// Get a value at a dot-separated path in a JSON object
fn get_value_at_path<'a>(obj: &'a Value, path: &str) -> Option<&'a Value> {
    let parts: Vec<&str> = path.split('.').collect();
    
    if parts.is_empty() {
        return None;
    }
    
    let mut current = obj;
    for part in parts {
        current = current.get(part)?;
    }
    
    Some(current)
}

/// Set a value at a dot-separated path in a JSON object
fn set_value_at_path(obj: &mut Value, path: &str, value: Value) -> Result<(), String> {
    let parts: Vec<&str> = path.split('.').collect();
    
    if parts.is_empty() {
        return Err("Empty path".to_string());
    }
    
    // Ensure obj is an object
    if !obj.is_object() {
        *obj = Value::Object(serde_json::Map::new());
    }
    
    let mut current = obj;
    for (i, part) in parts.iter().enumerate() {
        if i == parts.len() - 1 {
            // Last part: set the value
            current.as_object_mut()
                .ok_or_else(|| format!("Path '{}' is not an object", parts[..=i].join(".")))?
                .insert(part.to_string(), value.clone());
        } else {
            // Intermediate part: traverse or create
            let map = current.as_object_mut()
                .ok_or_else(|| format!("Path '{}' is not an object", parts[..=i].join(".")))?;
            
            if !map.contains_key(*part) {
                map.insert(part.to_string(), Value::Object(serde_json::Map::new()));
            }
            
            current = map.get_mut(*part)
                .ok_or_else(|| format!("Failed to access '{}'", part))?;
        }
    }
    
    Ok(())
}

/// Validate a value against its constraints
fn validate_value_against_constraints(
    path: &str,
    value: &Value,
    constraints: &ValidationConstraints,
) -> Vec<ValidationError> {
    let mut errors = Vec::new();
    
    // Check required constraint
    if constraints.required && value.is_null() {
        errors.push(ValidationError {
            field_path: path.to_string(),
            message: format!("Field '{}' is required", path),
            error_type: ValidationErrorType::Required,
        });
        return errors;
    }
    
    // String validations
    if let Some(string_val) = value.as_str() {
        // Check enum constraint
        if let Some(ref enum_values) = constraints.enum_values {
            if !enum_values.contains(&string_val.to_string()) {
                errors.push(ValidationError {
                    field_path: path.to_string(),
                    message: format!(
                        "Value must be one of: {}",
                        enum_values.join(", ")
                    ),
                    error_type: ValidationErrorType::Enum,
                });
            }
        }
        
        // Check pattern constraint
        if let Some(ref pattern) = constraints.pattern {
            if let Ok(regex) = regex::Regex::new(pattern) {
                if !regex.is_match(string_val) {
                    errors.push(ValidationError {
                        field_path: path.to_string(),
                        message: format!("Value must match pattern: {}", pattern),
                        error_type: ValidationErrorType::Pattern,
                    });
                }
            }
        }
        
        // Check length constraints
        if let Some(min_len) = constraints.min_length {
            if string_val.len() < min_len {
                errors.push(ValidationError {
                    field_path: path.to_string(),
                    message: format!("Minimum length is {}", min_len),
                    error_type: ValidationErrorType::Range,
                });
            }
        }
        if let Some(max_len) = constraints.max_length {
            if string_val.len() > max_len {
                errors.push(ValidationError {
                    field_path: path.to_string(),
                    message: format!("Maximum length is {}", max_len),
                    error_type: ValidationErrorType::Range,
                });
            }
        }
    }
    
    // Number validations
    if let Some(num_val) = value.as_f64() {
        if let Some(min_val) = constraints.min_value {
            if num_val < min_val {
                errors.push(ValidationError {
                    field_path: path.to_string(),
                    message: format!("Value must be at least {}", min_val),
                    error_type: ValidationErrorType::Range,
                });
            }
        }
        if let Some(max_val) = constraints.max_value {
            if num_val > max_val {
                errors.push(ValidationError {
                    field_path: path.to_string(),
                    message: format!("Value must be at most {}", max_val),
                    error_type: ValidationErrorType::Range,
                });
            }
        }
    }
    
    // Array validations
    if let Some(arr_val) = value.as_array() {
        if let Some(min_len) = constraints.min_length {
            if arr_val.len() < min_len {
                errors.push(ValidationError {
                    field_path: path.to_string(),
                    message: format!("Array must have at least {} items", min_len),
                    error_type: ValidationErrorType::Range,
                });
            }
        }
        if let Some(max_len) = constraints.max_length {
            if arr_val.len() > max_len {
                errors.push(ValidationError {
                    field_path: path.to_string(),
                    message: format!("Array must have at most {} items", max_len),
                    error_type: ValidationErrorType::Range,
                });
            }
        }
    }
    
    errors
}

/// Validate that boolean fields in config match schema
fn validate_boolean_types(config: &Value, schema: &Value) -> Vec<ValidationError> {
    let mut errors = Vec::new();
    
    // Extract boolean field names from schema
    if let Some(properties) = schema.get("properties").and_then(|p| p.as_object()) {
        for (key, prop_schema) in properties {
            if let Some(type_str) = prop_schema.get("type").and_then(|t| t.as_str()) {
                if type_str == "boolean" {
                    if let Some(value) = config.get(key) {
                        if !value.is_boolean() {
                            errors.push(ValidationError {
                                field_path: key.clone(),
                                message: format!("Field '{}' must be a boolean", key),
                                error_type: ValidationErrorType::Type,
                            });
                        }
                    }
                }
            }
        }
    }
    
    errors
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            // Initialize schema manager
            let schema_manager = SchemaManager::new();
            app.manage(schema_manager);
            
            // Trigger background schema update on startup
            let sm = SchemaManager::new();
            tauri::async_runtime::spawn(async move {
                sm.update_schema_background().await;
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_merged_config,
            load_config_scope,
            save_config_scope,
            get_config_sources,
            get_config_path,
            config_scope_exists,
            get_boolean_options,
            get_all_options,
            get_options_from_scope,
            toggle_option,
            update_option,
            get_validation_constraints,
            validate_option_value,
            validate_configuration,
            add_array_item,
            remove_array_item,
            reorder_array_item,
            schema::get_config_schema,
            schema::update_config_schema,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
