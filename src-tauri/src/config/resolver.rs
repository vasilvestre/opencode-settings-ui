use super::{ConfigError, ConfigResult};
use serde_json::Value;
use std::collections::HashSet;
use std::env;
use std::fs;
use std::path::Path;

/// Handles variable substitution in config values
/// Supports: {env:VAR_NAME} and {file:path/to/file}
pub struct VariableResolver {
    /// Track visited variables to detect circular references
    visited: HashSet<String>,
}

impl VariableResolver {
    pub fn new() -> Self {
        Self {
            visited: HashSet::new(),
        }
    }

    /// Resolve all variables in a config object
    pub fn resolve_variables(&self, value: &Value) -> ConfigResult<Value> {
        let mut resolver = Self::new();
        resolver.resolve_value(value)
    }

    fn resolve_value(&mut self, value: &Value) -> ConfigResult<Value> {
        match value {
            Value::String(s) => self.resolve_string(s),
            Value::Array(arr) => {
                let resolved: ConfigResult<Vec<Value>> =
                    arr.iter().map(|v| self.resolve_value(v)).collect();
                Ok(Value::Array(resolved?))
            }
            Value::Object(obj) => {
                let mut resolved_obj = serde_json::Map::new();
                for (key, val) in obj {
                    resolved_obj.insert(key.clone(), self.resolve_value(val)?);
                }
                Ok(Value::Object(resolved_obj))
            }
            // Primitives and null: pass through
            _ => Ok(value.clone()),
        }
    }

    fn resolve_string(&mut self, s: &str) -> ConfigResult<Value> {
        // Check for variable patterns: {env:VAR} or {file:path}
        if !s.contains('{') || !s.contains('}') {
            return Ok(Value::String(s.to_string()));
        }

        let mut result = s.to_string();
        let mut changed = true;

        // Resolve variables iteratively (handles nested cases)
        while changed {
            changed = false;
            let before = result.clone();

            // Find all {env:VAR} patterns
            while let Some(start) = result.find("{env:") {
                if let Some(end) = result[start..].find('}') {
                    let full_var = &result[start..start + end + 1];
                    let var_name = &result[start + 5..start + end];

                    // Check for circular references
                    if self.visited.contains(full_var) {
                        return Err(ConfigError::CircularReference {
                            chain: self.visited.iter().cloned().collect(),
                        });
                    }
                    self.visited.insert(full_var.to_string());

                    // Resolve environment variable
                    let value = env::var(var_name).map_err(|_| ConfigError::EnvVarNotFound {
                        var_name: var_name.to_string(),
                    })?;

                    result.replace_range(start..start + end + 1, &value);
                    changed = true;
                } else {
                    break;
                }
            }

            // Find all {file:path} patterns
            while let Some(start) = result.find("{file:") {
                if let Some(end) = result[start..].find('}') {
                    let full_var = &result[start..start + end + 1];
                    let file_path = &result[start + 6..start + end];

                    // Check for circular references
                    if self.visited.contains(full_var) {
                        return Err(ConfigError::CircularReference {
                            chain: self.visited.iter().cloned().collect(),
                        });
                    }
                    self.visited.insert(full_var.to_string());

                    // Resolve file path (expand ~ if present)
                    let expanded_path = self.expand_home_dir(file_path)?;

                    // Read file contents
                    let content =
                        fs::read_to_string(&expanded_path).map_err(|_| {
                            ConfigError::FileRefNotFound {
                                path: file_path.to_string(),
                            }
                        })?;

                    // Trim trailing newline
                    let trimmed = content.trim_end();
                    result.replace_range(start..start + end + 1, trimmed);
                    changed = true;
                } else {
                    break;
                }
            }

            // If we've gone through a full iteration without changes, we're done
            if result == before {
                break;
            }
        }

        Ok(Value::String(result))
    }

    fn expand_home_dir(&self, path: &str) -> ConfigResult<std::path::PathBuf> {
        if path.starts_with('~') {
            let home = dirs::home_dir().ok_or(ConfigError::HomeNotFound)?;
            Ok(home.join(path.trim_start_matches("~/")))
        } else {
            Ok(Path::new(path).to_path_buf())
        }
    }
}

impl Default for VariableResolver {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::env;
    use std::fs;

    #[test]
    fn test_no_variables() {
        let resolver = VariableResolver::new();
        let input = json!({ "key": "value" });
        let output = resolver.resolve_variables(&input).unwrap();
        assert_eq!(input, output);
    }

    #[test]
    fn test_env_variable() {
        env::set_var("TEST_VAR", "test_value");
        let resolver = VariableResolver::new();
        let input = json!({ "key": "{env:TEST_VAR}" });
        let output = resolver.resolve_variables(&input).unwrap();
        assert_eq!(output, json!({ "key": "test_value" }));
        env::remove_var("TEST_VAR");
    }

    #[test]
    fn test_missing_env_variable() {
        let resolver = VariableResolver::new();
        let input = json!({ "key": "{env:NONEXISTENT_VAR}" });
        let result = resolver.resolve_variables(&input);
        assert!(matches!(result, Err(ConfigError::EnvVarNotFound { .. })));
    }

    #[test]
    fn test_file_variable() {
        // Create a temp file
        let temp_dir = env::temp_dir();
        let test_file = temp_dir.join("test_config.txt");
        fs::write(&test_file, "file content\n").unwrap();

        let resolver = VariableResolver::new();
        let input = json!({ "key": format!("{{file:{}}}", test_file.display()) });
        let output = resolver.resolve_variables(&input).unwrap();
        assert_eq!(output, json!({ "key": "file content" }));

        // Cleanup
        fs::remove_file(test_file).ok();
    }

    #[test]
    fn test_nested_object() {
        env::set_var("TEST_VAR", "nested_value");
        let resolver = VariableResolver::new();
        let input = json!({
            "outer": {
                "inner": {
                    "key": "{env:TEST_VAR}"
                }
            }
        });
        let output = resolver.resolve_variables(&input).unwrap();
        assert_eq!(
            output,
            json!({
                "outer": {
                    "inner": {
                        "key": "nested_value"
                    }
                }
            })
        );
        env::remove_var("TEST_VAR");
    }

    #[test]
    fn test_array_with_variables() {
        env::set_var("VAR1", "value1");
        env::set_var("VAR2", "value2");
        let resolver = VariableResolver::new();
        let input = json!({ "list": ["{env:VAR1}", "{env:VAR2}"] });
        let output = resolver.resolve_variables(&input).unwrap();
        assert_eq!(output, json!({ "list": ["value1", "value2"] }));
        env::remove_var("VAR1");
        env::remove_var("VAR2");
    }

    #[test]
    fn test_mixed_string() {
        env::set_var("TEST_VAR", "world");
        let resolver = VariableResolver::new();
        let input = json!({ "greeting": "hello {env:TEST_VAR}!" });
        let output = resolver.resolve_variables(&input).unwrap();
        assert_eq!(output, json!({ "greeting": "hello world!" }));
        env::remove_var("TEST_VAR");
    }
}
