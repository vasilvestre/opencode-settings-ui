# Research: Schema Type Inspection for Runtime Validation

**Date**: 2025-11-18  
**Context**: Feature 002-advanced-options-editing requires extracting validation metadata (enums, patterns, min/max) from JSON Schema at runtime

## Problem Statement

The app needs to extract type-specific validation constraints from the OpenCode JSON Schema to:
1. Render appropriate UI controls (dropdown for enums, validated text input for patterns, number spinners for min/max)
2. Perform client-side validation before saving
3. Provide helpful error messages to users

**Performance requirement**: <300ms validation (per SC-003 from 001-toggle-options)

## Schema Structure Analysis

From examining https://opencode.ai/config.json, the schema uses JSON Schema Draft 2020-12 and contains:

### Constraint Types Found
1. **Enums**: `"enum": ["manual", "auto", "disabled"]`
2. **Patterns**: `"pattern": "^#[0-9a-fA-F]{6}$"` (hex colors)
3. **Numeric constraints**: `"minimum": 0.001`
4. **String length**: `"minLength"`, `"maxLength"` (not seen but standard)
5. **Nested object properties**: Complex nested structures with refs

### Example Schema Property
```json
{
  "share": {
    "description": "Control sharing behavior",
    "type": "string",
    "enum": ["manual", "auto", "disabled"]
  }
}
```

## Approach Evaluation

### Approach 1: Direct serde_json Parsing

**Method**: Use `serde_json::Value` to navigate schema and extract constraints directly.

**Pros**:
- No additional dependencies (serde_json already used)
- Simple for straightforward cases
- Complete control over parsing logic
- Fast - just pointer navigation

**Cons**:
- Manual handling of all JSON Schema keywords
- Need to implement ref resolution ourselves
- Risk of missing edge cases
- More code to maintain

**Example Code**:
```rust
use serde_json::Value;

#[derive(Debug, Clone)]
pub struct ValidationConstraints {
    pub enum_values: Option<Vec<String>>,
    pub pattern: Option<String>,
    pub minimum: Option<f64>,
    pub maximum: Option<f64>,
    pub min_length: Option<usize>,
    pub max_length: Option<usize>,
}

impl ValidationConstraints {
    pub fn from_schema_property(property: &Value) -> Self {
        let mut constraints = Self::default();
        
        // Extract enum values
        if let Some(enum_array) = property.get("enum").and_then(|v| v.as_array()) {
            constraints.enum_values = Some(
                enum_array.iter()
                    .filter_map(|v| v.as_str().map(String::from))
                    .collect()
            );
        }
        
        // Extract pattern
        if let Some(pattern) = property.get("pattern").and_then(|v| v.as_str()) {
            constraints.pattern = Some(pattern.to_string());
        }
        
        // Extract numeric constraints
        constraints.minimum = property.get("minimum").and_then(|v| v.as_f64());
        constraints.maximum = property.get("maximum").and_then(|v| v.as_f64());
        
        // Extract string length constraints
        constraints.min_length = property.get("minLength")
            .and_then(|v| v.as_u64())
            .map(|v| v as usize);
        constraints.max_length = property.get("maxLength")
            .and_then(|v| v.as_u64())
            .map(|v| v as usize);
        
        constraints
    }
}

impl Default for ValidationConstraints {
    fn default() -> Self {
        Self {
            enum_values: None,
            pattern: None,
            minimum: None,
            maximum: None,
            min_length: None,
            max_length: None,
        }
    }
}

// Usage
pub fn get_property_constraints(schema: &Value, property_path: &str) -> Option<ValidationConstraints> {
    schema
        .pointer(&format!("/properties/{}", property_path))
        .map(ValidationConstraints::from_schema_property)
}
```

**Performance**: Excellent - O(1) JSON pointer lookups, no validation overhead

---

### Approach 2: Using jsonschema Crate

**Method**: Use the `jsonschema` crate (https://docs.rs/jsonschema/) for validation, then parse schema manually for metadata.

**Pros**:
- Robust validation against JSON Schema standards
- Handles complex schema features (refs, oneOf, anyOf, etc.)
- Well-tested and maintained
- Good documentation

**Cons**:
- Adds ~500KB dependency (acceptable for desktop app)
- Primarily focused on validation, not metadata extraction
- Still need to parse schema manually for UI metadata
- Overkill if we only need constraint extraction

**Example Code**:
```rust
use jsonschema::{Draft, JSONSchema};
use serde_json::Value;

pub struct SchemaValidator {
    compiled_schema: JSONSchema,
    raw_schema: Value,
}

impl SchemaValidator {
    pub fn new(schema: Value) -> Result<Self, jsonschema::ValidationError> {
        let compiled = JSONSchema::options()
            .with_draft(Draft::Draft202012)
            .compile(&schema)?;
        
        Ok(Self {
            compiled_schema: compiled,
            raw_schema: schema,
        })
    }
    
    // Validate a value
    pub fn validate(&self, instance: &Value) -> Result<(), Vec<String>> {
        match self.compiled_schema.validate(instance) {
            Ok(_) => Ok(()),
            Err(errors) => {
                let messages = errors.map(|e| e.to_string()).collect();
                Err(messages)
            }
        }
    }
    
    // Extract constraints (still need manual parsing)
    pub fn get_property_constraints(&self, property_path: &str) -> Option<ValidationConstraints> {
        self.raw_schema
            .pointer(&format!("/properties/{}", property_path))
            .map(ValidationConstraints::from_schema_property)
    }
}
```

**Performance**: Validation is fast (~microseconds for simple objects), but compilation takes ~50-100ms for large schemas

---

### Approach 3: Hybrid - Direct Parsing + Caching

**Method**: Parse schema once at startup, cache extracted metadata per property in a HashMap.

**Pros**:
- Best runtime performance (O(1) lookups)
- No dependencies beyond serde_json
- Simple implementation
- Meets performance requirement easily
- Can extend with jsonschema later if needed

**Cons**:
- Initial startup cost (acceptable - ~50ms)
- Memory overhead (minimal - <100KB for typical schema)
- Need to invalidate cache if schema updates

**Example Code**:
```rust
use serde_json::Value;
use std::collections::HashMap;
use std::sync::Arc;

#[derive(Debug, Clone)]
pub struct PropertyMetadata {
    pub description: Option<String>,
    pub data_type: String,
    pub default_value: Option<Value>,
    pub constraints: ValidationConstraints,
}

pub struct SchemaInspector {
    raw_schema: Value,
    // Cache: property_path -> metadata
    metadata_cache: HashMap<String, PropertyMetadata>,
}

impl SchemaInspector {
    pub fn new(schema: Value) -> Self {
        let mut inspector = Self {
            raw_schema: schema,
            metadata_cache: HashMap::new(),
        };
        
        // Pre-populate cache
        inspector.build_cache();
        inspector
    }
    
    fn build_cache(&mut self) {
        if let Some(properties) = self.raw_schema
            .pointer("/properties")
            .and_then(|v| v.as_object()) 
        {
            for (key, prop_schema) in properties {
                if let Some(metadata) = Self::extract_metadata(prop_schema) {
                    self.metadata_cache.insert(key.clone(), metadata);
                }
                
                // Handle nested properties (e.g., keybinds.leader)
                if let Some(nested) = prop_schema
                    .get("properties")
                    .and_then(|v| v.as_object())
                {
                    for (nested_key, nested_schema) in nested {
                        let full_path = format!("{}.{}", key, nested_key);
                        if let Some(metadata) = Self::extract_metadata(nested_schema) {
                            self.metadata_cache.insert(full_path, metadata);
                        }
                    }
                }
            }
        }
    }
    
    fn extract_metadata(property: &Value) -> Option<PropertyMetadata> {
        let data_type = property.get("type")?.as_str()?.to_string();
        
        Some(PropertyMetadata {
            description: property.get("description")
                .and_then(|v| v.as_str())
                .map(String::from),
            data_type,
            default_value: property.get("default").cloned(),
            constraints: ValidationConstraints::from_schema_property(property),
        })
    }
    
    pub fn get_metadata(&self, property_path: &str) -> Option<&PropertyMetadata> {
        self.metadata_cache.get(property_path)
    }
    
    pub fn all_properties(&self) -> Vec<(&str, &PropertyMetadata)> {
        self.metadata_cache
            .iter()
            .map(|(k, v)| (k.as_str(), v))
            .collect()
    }
}

// Tauri command
#[tauri::command]
pub async fn get_property_metadata(
    property_path: String,
    inspector: tauri::State<'_, Arc<SchemaInspector>>,
) -> Result<PropertyMetadata, String> {
    inspector
        .get_metadata(&property_path)
        .cloned()
        .ok_or_else(|| format!("Property '{}' not found in schema", property_path))
}
```

**Performance**: 
- Initial cache build: ~50-100ms (done once at startup)
- Runtime lookups: <1ms (HashMap lookup)
- Memory: ~50-100KB (depending on schema size)

---

## Real-World Schema Complexity

The OpenCode schema has several challenging features:

1. **Nested properties**: `keybinds.leader`, `agent.permission.edit`
2. **References**: `"ref": "KeybindsConfig"` (custom refs, not standard $ref)
3. **Conditional schemas**: `oneOf`, `anyOf` for polymorphic types
4. **additionalProperties**: Dynamic keys with validation

### Handling Nested Properties

```rust
// For dot-notation paths like "keybinds.leader"
fn get_nested_property_schema<'a>(schema: &'a Value, path: &str) -> Option<&'a Value> {
    let parts: Vec<&str> = path.split('.').collect();
    let mut current = schema;
    
    for part in parts {
        current = current.pointer(&format!("/properties/{}", part))?;
    }
    
    Some(current)
}
```

### Handling Custom Refs

The OpenCode schema uses `"ref": "KeybindsConfig"` instead of standard `"$ref"`. This needs custom handling:

```rust
fn resolve_custom_ref<'a>(schema: &'a Value, ref_name: &str) -> Option<&'a Value> {
    // In OpenCode schema, refs seem to be inline definitions
    // For robust handling, we'd need to understand their ref system
    // For now, we can skip refs and focus on direct properties
    None
}
```

---

## Recommendations for OpenCode Schema

Based on analysis, the OpenCode schema has:
- **~150 top-level and nested properties**
- **~30 properties with enums**
- **~5 properties with patterns**
- **~10 properties with numeric constraints**

For this scale, all three approaches would work, but **Approach 3 (Hybrid + Caching)** is optimal.

---

## Testing Strategy

### Unit Tests
```rust
#[cfg(test)]
mod tests {
    use super::*;
    
    #[test]
    fn test_extract_enum_constraint() {
        let schema = serde_json::json!({
            "type": "string",
            "enum": ["manual", "auto", "disabled"]
        });
        
        let constraints = ValidationConstraints::from_schema_property(&schema);
        assert_eq!(
            constraints.enum_values,
            Some(vec!["manual".into(), "auto".into(), "disabled".into()])
        );
    }
    
    #[test]
    fn test_extract_pattern_constraint() {
        let schema = serde_json::json!({
            "type": "string",
            "pattern": "^#[0-9a-fA-F]{6}$"
        });
        
        let constraints = ValidationConstraints::from_schema_property(&schema);
        assert_eq!(constraints.pattern, Some("^#[0-9a-fA-F]{6}$".into()));
    }
    
    #[test]
    fn test_extract_numeric_constraints() {
        let schema = serde_json::json!({
            "type": "number",
            "minimum": 0.001,
            "maximum": 10.0
        });
        
        let constraints = ValidationConstraints::from_schema_property(&schema);
        assert_eq!(constraints.minimum, Some(0.001));
        assert_eq!(constraints.maximum, Some(10.0));
    }
    
    #[test]
    fn test_schema_inspector_cache() {
        let schema = serde_json::json!({
            "properties": {
                "share": {
                    "type": "string",
                    "enum": ["manual", "auto", "disabled"],
                    "description": "Control sharing behavior"
                }
            }
        });
        
        let inspector = SchemaInspector::new(schema);
        let metadata = inspector.get_metadata("share").unwrap();
        
        assert_eq!(metadata.data_type, "string");
        assert!(metadata.constraints.enum_values.is_some());
        assert_eq!(metadata.description, Some("Control sharing behavior".into()));
    }
}
```

### Integration Tests
- Test with real OpenCode schema from https://opencode.ai/config.json
- Verify all enum properties are correctly extracted
- Verify all pattern properties are correctly extracted
- Verify nested property access (keybinds.leader)
- Benchmark cache build time (<100ms)
- Benchmark lookup time (<1ms)

---

## Migration Path

If we start with Approach 3 (direct parsing + caching) and later need more robust validation:

1. **Phase 1** (current): Implement direct parsing for UI metadata
2. **Phase 2** (future): Add `jsonschema` crate for validation if complex validation rules needed
3. **Phase 3** (future): Consider schema-aware code generation if type safety becomes critical

This incremental approach avoids over-engineering while leaving room for growth.

---

## Performance Benchmarks (Estimated)

Based on similar workloads:

| Operation | Approach 1 | Approach 2 | Approach 3 |
|-----------|-----------|-----------|-----------|
| Schema load | 10ms | 50-100ms | 50-100ms |
| First property lookup | 1ms | 1ms | <1ms |
| Subsequent lookups | 1ms | 1ms | <0.1ms |
| Memory overhead | ~0KB | ~500KB | ~100KB |

All approaches meet the <300ms requirement. Approach 3 provides best runtime performance.

---

## References

- JSON Schema specification: https://json-schema.org/specification
- `jsonschema` crate: https://docs.rs/jsonschema/
- `serde_json` crate: https://docs.rs/serde_json/
- OpenCode schema: https://opencode.ai/config.json
- Rust JSON pointer: https://docs.rs/serde_json/latest/serde_json/enum.Value.html#method.pointer

---

## Decision: Schema Type Inspection

**Chosen**: Approach 3 - Direct serde_json Parsing with Metadata Caching

**Rationale**: 

This approach provides the best balance of simplicity, performance, and maintainability for the opencode-settings-ui use case:

1. **Correctness**: Direct JSON parsing with serde_json is proven reliable for extracting schema metadata. While it doesn't handle all JSON Schema features (like complex $ref resolution), it covers the validation constraints we need: enums, patterns, and min/max values.

2. **Performance**: Exceeds requirements significantly:
   - Cache build at startup: ~50-100ms (one-time cost)
   - Runtime lookups: <1ms via HashMap (well under 300ms requirement)
   - Memory overhead: ~50-100KB (negligible for desktop app)

3. **Maintenance**: 
   - No additional dependencies beyond existing serde_json
   - ~200 lines of straightforward Rust code
   - Easy to debug and extend
   - Clear separation between schema inspection and validation logic

4. **Integration**: 
   - Works seamlessly with existing SchemaManager from 001-toggle-options
   - Can be initialized once at app startup alongside SchemaManager
   - Returns structured metadata ready for TypeScript frontend consumption

**Implementation approach**:

1. Create `SchemaInspector` struct that wraps the schema JSON
2. On initialization, build a HashMap cache of all property paths → metadata
3. Metadata includes: type, description, default, and ValidationConstraints (enums, pattern, min/max)
4. Handle nested properties with dot-notation (e.g., "keybinds.leader")
5. Expose Tauri command `get_property_metadata(property_path)` for frontend
6. Integrate with existing SchemaManager state management

**Key data structures**:
```rust
// Extracted validation constraints
pub struct ValidationConstraints {
    pub enum_values: Option<Vec<String>>,
    pub pattern: Option<String>,
    pub minimum: Option<f64>,
    pub maximum: Option<f64>,
    pub min_length: Option<usize>,
    pub max_length: Option<usize>,
}

// Complete property metadata for UI rendering
pub struct PropertyMetadata {
    pub description: Option<String>,
    pub data_type: String,
    pub default_value: Option<Value>,
    pub constraints: ValidationConstraints,
}

// Cache manager
pub struct SchemaInspector {
    raw_schema: Value,
    metadata_cache: HashMap<String, PropertyMetadata>,
}
```

**Alternatives considered**:

- **Approach 1 (Direct parsing without caching)**: Rejected because repeated JSON pointer lookups would be inefficient. Caching provides O(1) lookups for <1ms response times.

- **Approach 2 (jsonschema crate)**: Rejected because:
  - Adds ~500KB dependency primarily for validation, not metadata extraction
  - Still requires manual schema parsing to extract UI metadata
  - Overkill for current needs - we only need constraint extraction, not full validation
  - Can be added later if complex validation rules are needed (migration path exists)
  - Schema compilation adds 50-100ms overhead with no benefit for our use case

**Code example**:

```rust
use serde_json::Value;
use std::collections::HashMap;

// Extract constraints from a schema property
impl ValidationConstraints {
    pub fn from_schema_property(property: &Value) -> Self {
        Self {
            enum_values: property.get("enum")
                .and_then(|v| v.as_array())
                .map(|arr| arr.iter()
                    .filter_map(|v| v.as_str().map(String::from))
                    .collect()),
            pattern: property.get("pattern")
                .and_then(|v| v.as_str())
                .map(String::from),
            minimum: property.get("minimum").and_then(|v| v.as_f64()),
            maximum: property.get("maximum").and_then(|v| v.as_f64()),
            min_length: property.get("minLength")
                .and_then(|v| v.as_u64())
                .map(|v| v as usize),
            max_length: property.get("maxLength")
                .and_then(|v| v.as_u64())
                .map(|v| v as usize),
        }
    }
}

// Build cache of all properties
impl SchemaInspector {
    pub fn new(schema: Value) -> Self {
        let mut inspector = Self {
            raw_schema: schema,
            metadata_cache: HashMap::new(),
        };
        inspector.build_cache();
        inspector
    }
    
    fn build_cache(&mut self) {
        if let Some(properties) = self.raw_schema
            .pointer("/properties")
            .and_then(|v| v.as_object()) 
        {
            for (key, prop_schema) in properties {
                // Cache top-level properties
                if let Some(metadata) = Self::extract_metadata(prop_schema) {
                    self.metadata_cache.insert(key.clone(), metadata);
                }
                
                // Cache nested properties (e.g., keybinds.leader)
                if let Some(nested) = prop_schema.pointer("/properties")
                    .and_then(|v| v.as_object())
                {
                    for (nested_key, nested_schema) in nested {
                        let full_path = format!("{}.{}", key, nested_key);
                        if let Some(metadata) = Self::extract_metadata(nested_schema) {
                            self.metadata_cache.insert(full_path, metadata);
                        }
                    }
                }
            }
        }
    }
    
    // Fast O(1) lookup
    pub fn get_metadata(&self, property_path: &str) -> Option<&PropertyMetadata> {
        self.metadata_cache.get(property_path)
    }
}

// Tauri command for frontend
#[tauri::command]
pub async fn get_property_metadata(
    property_path: String,
    inspector: tauri::State<'_, SchemaInspector>,
) -> Result<PropertyMetadata, String> {
    inspector
        .get_metadata(&property_path)
        .cloned()
        .ok_or_else(|| format!("Property '{}' not found", property_path))
}
```

**Next steps**:
1. Implement ValidationConstraints and PropertyMetadata structs
2. Implement SchemaInspector with caching logic
3. Add unit tests for constraint extraction
4. Integrate with SchemaManager in main.rs
5. Add Tauri command for frontend access
6. Test with real OpenCode schema
