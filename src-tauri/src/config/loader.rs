use super::{ConfigError, ConfigResult, ConfigScope, ConfigSource};
use serde_json::Value;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};

/// Handles loading configuration files from various sources
pub struct ConfigLoader;

impl ConfigLoader {
    pub fn new() -> Self {
        Self
    }

    /// Load all config sources in precedence order (lowest to highest)
    pub fn load_all_sources(&self) -> ConfigResult<Vec<ConfigSource>> {
        let mut sources = Vec::new();

        // 1. Global config
        if let Some(global) = self.load_global()? {
            sources.push(global);
        }

        // 2. Project config (traverse from current dir to git root)
        if let Some(project_sources) = self.load_project_hierarchy()? {
            sources.extend(project_sources);
        }

        // 3. Custom config (OPENCODE_CONFIG env var)
        if let Some(custom) = self.load_custom()? {
            sources.push(custom);
        }

        Ok(sources)
    }

    /// Load config from a specific scope
    pub fn load_scope(&self, scope: ConfigScope) -> ConfigResult<Option<Value>> {
        match scope {
            ConfigScope::Global => self.load_global().map(|opt| opt.map(|s| s.content)),
            ConfigScope::Project => {
                // Get the closest project config
                self.load_project_hierarchy()
                    .map(|opt| opt.and_then(|sources| sources.last().map(|s| s.content.clone())))
            }
            ConfigScope::Custom => self.load_custom().map(|opt| opt.map(|s| s.content)),
        }
    }

    /// Save config to a specific scope
    pub fn save_scope(&self, scope: ConfigScope, config: &Value) -> ConfigResult<()> {
        let path = self.get_scope_path(scope)?;

        // Ensure parent directory exists
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|e| ConfigError::WriteError {
                path: parent.display().to_string(),
                source: e,
            })?;
        }

        // Serialize with pretty formatting
        let json_str = serde_json::to_string_pretty(config).map_err(|e| ConfigError::ParseError {
            path: path.display().to_string(),
            source: e,
        })?;

        // Write to file
        fs::write(&path, json_str).map_err(|e| {
            if e.kind() == std::io::ErrorKind::PermissionDenied {
                ConfigError::PermissionDenied {
                    path: path.display().to_string(),
                }
            } else {
                ConfigError::WriteError {
                    path: path.display().to_string(),
                    source: e,
                }
            }
        })?;

        Ok(())
    }

    /// Get the file path for a config scope
    pub fn get_scope_path(&self, scope: ConfigScope) -> ConfigResult<PathBuf> {
        match scope {
            ConfigScope::Global => self.get_global_path(),
            ConfigScope::Project => self.get_project_path(),
            ConfigScope::Custom => self.get_custom_path(),
        }
    }

    /// Check if a config file exists for a scope
    pub fn scope_exists(&self, scope: ConfigScope) -> bool {
        self.get_scope_path(scope)
            .ok()
            .map(|path| path.exists())
            .unwrap_or(false)
    }

    // Private helper methods

    fn load_global(&self) -> ConfigResult<Option<ConfigSource>> {
        let path = self.get_global_path()?;
        self.load_from_path(&path, ConfigScope::Global)
    }

    fn load_project_hierarchy(&self) -> ConfigResult<Option<Vec<ConfigSource>>> {
        let mut sources = Vec::new();
        let mut current_dir = env::current_dir().map_err(|e| ConfigError::ReadError {
            path: ".".to_string(),
            source: e,
        })?;

        // Traverse upward until we find a git root or reach the filesystem root
        loop {
            // Check for opencode.jsonc first, then opencode.json
            for filename in ["opencode.jsonc", "opencode.json"] {
                let config_path = current_dir.join(filename);
                if let Some(source) = self.load_from_path(&config_path, ConfigScope::Project)? {
                    sources.push(source);
                    break; // Only load one file per directory
                }
            }

            // Check if this is a git root
            if current_dir.join(".git").exists() {
                break;
            }

            // Move up to parent directory
            match current_dir.parent() {
                Some(parent) => current_dir = parent.to_path_buf(),
                None => break, // Reached filesystem root
            }
        }

        if sources.is_empty() {
            Ok(None)
        } else {
            Ok(Some(sources))
        }
    }

    fn load_custom(&self) -> ConfigResult<Option<ConfigSource>> {
        if let Ok(path_str) = env::var("OPENCODE_CONFIG") {
            let path = PathBuf::from(path_str);
            self.load_from_path(&path, ConfigScope::Custom)
        } else {
            Ok(None)
        }
    }

    fn load_from_path(
        &self,
        path: &Path,
        scope: ConfigScope,
    ) -> ConfigResult<Option<ConfigSource>> {
        if !path.exists() {
            return Ok(None);
        }

        let content_str = fs::read_to_string(path).map_err(|e| {
            if e.kind() == std::io::ErrorKind::PermissionDenied {
                ConfigError::PermissionDenied {
                    path: path.display().to_string(),
                }
            } else {
                ConfigError::ReadError {
                    path: path.display().to_string(),
                    source: e,
                }
            }
        })?;

        // Parse JSON/JSONC (strip comments for JSONC)
        let content = self.parse_jsonc(&content_str, path)?;

        // Validate that it's an object
        if !content.is_object() {
            return Err(ConfigError::InvalidFormat {
                path: path.display().to_string(),
                message: "Config must be a JSON object".to_string(),
            });
        }

        Ok(Some(ConfigSource {
            scope,
            path: path.to_path_buf(),
            content,
        }))
    }

    fn parse_jsonc(&self, content: &str, path: &Path) -> ConfigResult<Value> {
        // Try parsing as regular JSON first
        if let Ok(value) = serde_json::from_str(content) {
            return Ok(value);
        }

        // If that fails, try stripping comments (simple JSONC support)
        let stripped = self.strip_json_comments(content);
        serde_json::from_str(&stripped).map_err(|e| ConfigError::ParseError {
            path: path.display().to_string(),
            source: e,
        })
    }

    fn strip_json_comments(&self, content: &str) -> String {
        let mut result = String::new();
        let mut in_string = false;
        let mut in_line_comment = false;
        let mut in_block_comment = false;
        let mut escape_next = false;
        let mut chars = content.chars().peekable();

        while let Some(ch) = chars.next() {
            if escape_next {
                if in_string {
                    result.push('\\');
                    result.push(ch);
                }
                escape_next = false;
                continue;
            }

            if ch == '\\' && in_string {
                escape_next = true;
                continue;
            }

            if in_line_comment {
                if ch == '\n' {
                    in_line_comment = false;
                    result.push(ch);
                }
                continue;
            }

            if in_block_comment {
                if ch == '*' && chars.peek() == Some(&'/') {
                    chars.next();
                    in_block_comment = false;
                }
                continue;
            }

            if ch == '"' {
                in_string = !in_string;
                result.push(ch);
                continue;
            }

            if !in_string && ch == '/' {
                if let Some(&next_ch) = chars.peek() {
                    if next_ch == '/' {
                        chars.next();
                        in_line_comment = true;
                        continue;
                    } else if next_ch == '*' {
                        chars.next();
                        in_block_comment = true;
                        continue;
                    }
                }
            }

            result.push(ch);
        }

        result
    }

    fn get_global_path(&self) -> ConfigResult<PathBuf> {
        let home = dirs::home_dir().ok_or(ConfigError::HomeNotFound)?;
        Ok(home
            .join(".config")
            .join("opencode")
            .join("opencode.json"))
    }

    fn get_project_path(&self) -> ConfigResult<PathBuf> {
        let current_dir = env::current_dir().map_err(|e| ConfigError::ReadError {
            path: ".".to_string(),
            source: e,
        })?;

        // Find git root or use current directory
        let mut dir = current_dir.clone();
        loop {
            if dir.join(".git").exists() {
                return Ok(dir.join("opencode.json"));
            }
            match dir.parent() {
                Some(parent) => dir = parent.to_path_buf(),
                None => return Ok(current_dir.join("opencode.json")),
            }
        }
    }

    fn get_custom_path(&self) -> ConfigResult<PathBuf> {
        env::var("OPENCODE_CONFIG")
            .map(PathBuf::from)
            .map_err(|_| ConfigError::InvalidScope {
                scope: "custom".to_string(),
            })
    }
}

impl Default for ConfigLoader {
    fn default() -> Self {
        Self::new()
    }
}
