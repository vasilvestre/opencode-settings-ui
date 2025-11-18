use serde_json::Value;

/// Handles deep merging of configuration objects
pub struct ConfigMerger;

impl ConfigMerger {
    pub fn new() -> Self {
        Self
    }

    /// Deep merge `overlay` into `base`
    /// 
    /// Behavior:
    /// - Objects are recursively merged
    /// - Arrays are REPLACED (not concatenated)
    /// - Null values OVERRIDE (can unset values)
    /// - Primitives are replaced
    pub fn deep_merge(&self, base: &mut Value, overlay: &Value) {
        Self::deep_merge_impl(base, overlay);
    }

    /// Internal implementation of deep_merge (static to avoid unused self warning)
    fn deep_merge_impl(base: &mut Value, overlay: &Value) {
        match (base.as_object_mut(), overlay.as_object()) {
            // Both are objects: recursively merge
            (Some(base_map), Some(overlay_map)) => {
                for (key, overlay_value) in overlay_map {
                    match base_map.get_mut(key) {
                        Some(base_value) => {
                            // Key exists in both: recurse or replace
                            Self::deep_merge_impl(base_value, overlay_value);
                        }
                        None => {
                            // Key only in overlay: insert it
                            base_map.insert(key.clone(), overlay_value.clone());
                        }
                    }
                }
            }
            // Overlay is not an object, or base is not an object: replace entirely
            // This handles:
            // - Primitives (numbers, strings, booleans)
            // - Arrays (replace, don't concat)
            // - Null (explicit override)
            // - Type changes (e.g., object -> array)
            _ => {
                *base = overlay.clone();
            }
        }
    }

    /// Merge multiple configs in order (first to last)
    #[allow(dead_code)]
    pub fn merge_all(&self, configs: Vec<Value>) -> Value {
        let mut result = Value::Object(serde_json::Map::new());
        for config in configs {
            self.deep_merge(&mut result, &config);
        }
        result
    }
}

impl Default for ConfigMerger {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn test_merge_simple_objects() {
        let merger = ConfigMerger::new();
        let mut base = json!({ "a": 1, "b": 2 });
        let overlay = json!({ "b": 3, "c": 4 });

        merger.deep_merge(&mut base, &overlay);

        assert_eq!(base, json!({ "a": 1, "b": 3, "c": 4 }));
    }

    #[test]
    fn test_merge_nested_objects() {
        let merger = ConfigMerger::new();
        let mut base = json!({
            "theme": "dark",
            "provider": {
                "anthropic": { "model": "claude-3" }
            }
        });
        let overlay = json!({
            "provider": {
                "anthropic": { "api_key": "xyz" },
                "openai": { "model": "gpt-4" }
            }
        });

        merger.deep_merge(&mut base, &overlay);

        assert_eq!(
            base,
            json!({
                "theme": "dark",
                "provider": {
                    "anthropic": { "model": "claude-3", "api_key": "xyz" },
                    "openai": { "model": "gpt-4" }
                }
            })
        );
    }

    #[test]
    fn test_arrays_are_replaced() {
        let merger = ConfigMerger::new();
        let mut base = json!({ "rules": ["rule1", "rule2"] });
        let overlay = json!({ "rules": ["rule3"] });

        merger.deep_merge(&mut base, &overlay);

        // Arrays are replaced, not concatenated
        assert_eq!(base, json!({ "rules": ["rule3"] }));
    }

    #[test]
    fn test_null_overrides() {
        let merger = ConfigMerger::new();
        let mut base = json!({ "theme": "dark", "model": "claude" });
        let overlay = json!({ "theme": null });

        merger.deep_merge(&mut base, &overlay);

        assert_eq!(base, json!({ "theme": null, "model": "claude" }));
    }

    #[test]
    fn test_type_changes() {
        let merger = ConfigMerger::new();
        let mut base = json!({ "value": { "nested": "object" } });
        let overlay = json!({ "value": "simple string" });

        merger.deep_merge(&mut base, &overlay);

        // Object replaced with string
        assert_eq!(base, json!({ "value": "simple string" }));
    }

    #[test]
    fn test_merge_all() {
        let merger = ConfigMerger::new();
        let configs = vec![
            json!({ "a": 1, "b": 2 }),
            json!({ "b": 3, "c": 4 }),
            json!({ "c": 5, "d": 6 }),
        ];

        let result = merger.merge_all(configs);

        assert_eq!(result, json!({ "a": 1, "b": 3, "c": 5, "d": 6 }));
    }

    #[test]
    fn test_deep_nesting() {
        let merger = ConfigMerger::new();
        let mut base = json!({
            "level1": {
                "level2": {
                    "level3": {
                        "value": "old"
                    }
                }
            }
        });
        let overlay = json!({
            "level1": {
                "level2": {
                    "level3": {
                        "value": "new",
                        "extra": "field"
                    }
                }
            }
        });

        merger.deep_merge(&mut base, &overlay);

        assert_eq!(
            base,
            json!({
                "level1": {
                    "level2": {
                        "level3": {
                            "value": "new",
                            "extra": "field"
                        }
                    }
                }
            })
        );
    }
}
