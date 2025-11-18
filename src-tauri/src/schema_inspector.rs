use serde_json::Value;
use std::collections::HashMap;

use crate::{ValidationConstraints, ValueType};

/// Inspects JSON Schema to extract validation metadata
pub struct SchemaInspector {
    /// Cached validation constraints by field path
    constraints_cache: HashMap<String, ValidationConstraints>,
    /// Cached type information by field path
    type_cache: HashMap<String, ValueType>,
}

impl SchemaInspector {
    /// Create a new SchemaInspector from a JSON Schema
    pub fn new(schema: &Value) -> Self {
        let mut inspector = Self {
            constraints_cache: HashMap::new(),
            type_cache: HashMap::new(),
        };
        
        // Build caches from schema
        if let Some(properties) = schema.get("properties").and_then(|p| p.as_object()) {
            inspector.build_caches(properties, String::new());
        }
        
        inspector
    }
    
    /// Recursively build validation and type caches from schema properties
    fn build_caches(&mut self, properties: &serde_json::Map<String, Value>, prefix: String) {
        for (key, prop_schema) in properties {
            let path = if prefix.is_empty() {
                key.clone()
            } else {
                format!("{}.{}", prefix, key)
            };
            
            // Extract and cache value type
            if let Some(value_type) = Self::extract_value_type(prop_schema) {
                self.type_cache.insert(path.clone(), value_type);
            }
            
            // Extract and cache validation constraints
            let constraints = Self::extract_constraints(prop_schema);
            self.constraints_cache.insert(path.clone(), constraints);
            
            // Recurse into nested object properties
            if let Some(nested_props) = prop_schema.get("properties").and_then(|p| p.as_object()) {
                self.build_caches(nested_props, path);
            }
        }
    }
    
    /// Extract ValueType from a schema property
    fn extract_value_type(prop_schema: &Value) -> Option<ValueType> {
        let type_str = prop_schema.get("type")?.as_str()?;
        
        Some(match type_str {
            "boolean" => ValueType::Boolean,
            "string" => ValueType::String,
            "number" | "integer" => ValueType::Number,
            "object" => ValueType::Object,
            "array" => ValueType::Array,
            "null" => ValueType::Null,
            _ => return None,
        })
    }
    
    /// Extract validation constraints from a schema property
    fn extract_constraints(prop_schema: &Value) -> ValidationConstraints {
        let mut constraints = ValidationConstraints::default();
        
        // Check if required (from parent schema)
        // Note: This is simplified - actual required check should come from parent's "required" array
        constraints.required = false;
        
        // Extract enum values
        if let Some(enum_array) = prop_schema.get("enum").and_then(|e| e.as_array()) {
            let enum_values: Vec<String> = enum_array
                .iter()
                .filter_map(|v| v.as_str().map(String::from))
                .collect();
            
            if !enum_values.is_empty() {
                constraints.enum_values = Some(enum_values);
            }
        }
        
        // Extract pattern
        if let Some(pattern) = prop_schema.get("pattern").and_then(|p| p.as_str()) {
            constraints.pattern = Some(pattern.to_string());
        }
        
        // Extract number constraints
        if let Some(minimum) = prop_schema.get("minimum").and_then(|m| m.as_f64()) {
            constraints.min_value = Some(minimum);
        }
        if let Some(maximum) = prop_schema.get("maximum").and_then(|m| m.as_f64()) {
            constraints.max_value = Some(maximum);
        }
        
        // Extract string/array length constraints
        if let Some(min_len) = prop_schema.get("minLength").and_then(|m| m.as_u64()) {
            constraints.min_length = Some(min_len as usize);
        }
        if let Some(max_len) = prop_schema.get("maxLength").and_then(|m| m.as_u64()) {
            constraints.max_length = Some(max_len as usize);
        }
        
        // Array length constraints
        if let Some(min_items) = prop_schema.get("minItems").and_then(|m| m.as_u64()) {
            constraints.min_length = Some(min_items as usize);
        }
        if let Some(max_items) = prop_schema.get("maxItems").and_then(|m| m.as_u64()) {
            constraints.max_length = Some(max_items as usize);
        }
        
        constraints
    }
    
    /// Get validation constraints for a field path (O(1) lookup)
    pub fn get_constraints(&self, path: &str) -> ValidationConstraints {
        self.constraints_cache
            .get(path)
            .cloned()
            .unwrap_or_default()
    }
    
    /// Get value type for a field path (O(1) lookup)
    pub fn get_value_type(&self, path: &str) -> Option<ValueType> {
        self.type_cache.get(path).copied()
    }
    
    /// Get description for a field path from schema
    pub fn get_description(&self, schema: &Value, path: &str) -> String {
        let parts: Vec<&str> = path.split('.').collect();
        let mut current = schema;
        
        // Navigate to the property
        for part in &parts {
            if let Some(props) = current.get("properties").and_then(|p| p.as_object()) {
                if let Some(prop) = props.get(*part) {
                    current = prop;
                } else {
                    return String::new();
                }
            } else {
                return String::new();
            }
        }
        
        // Extract description
        current
            .get("description")
            .and_then(|d| d.as_str())
            .unwrap_or("")
            .to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    
    #[test]
    fn test_extract_string_constraints() {
        let schema = json!({
            "properties": {
                "model": {
                    "type": "string",
                    "enum": ["gpt-4", "claude-3"],
                    "description": "AI model to use"
                }
            }
        });
        
        let inspector = SchemaInspector::new(&schema);
        let constraints = inspector.get_constraints("model");
        
        assert_eq!(
            constraints.enum_values,
            Some(vec!["gpt-4".to_string(), "claude-3".to_string()])
        );
        assert_eq!(inspector.get_value_type("model"), Some(ValueType::String));
    }
    
    #[test]
    fn test_extract_number_constraints() {
        let schema = json!({
            "properties": {
                "timeout": {
                    "type": "number",
                    "minimum": 0,
                    "maximum": 3600
                }
            }
        });
        
        let inspector = SchemaInspector::new(&schema);
        let constraints = inspector.get_constraints("timeout");
        
        assert_eq!(constraints.min_value, Some(0.0));
        assert_eq!(constraints.max_value, Some(3600.0));
        assert_eq!(inspector.get_value_type("timeout"), Some(ValueType::Number));
    }
    
    #[test]
    fn test_nested_properties() {
        let schema = json!({
            "properties": {
                "agent": {
                    "type": "object",
                    "properties": {
                        "build": {
                            "type": "object",
                            "properties": {
                                "model": {
                                    "type": "string"
                                }
                            }
                        }
                    }
                }
            }
        });
        
        let inspector = SchemaInspector::new(&schema);
        assert_eq!(
            inspector.get_value_type("agent.build.model"),
            Some(ValueType::String)
        );
    }
}
