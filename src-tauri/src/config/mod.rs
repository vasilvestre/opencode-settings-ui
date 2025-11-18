pub mod error;
pub mod loader;
pub mod merger;
pub mod resolver;

#[cfg(test)]
mod tests;

use error::ConfigError;
use serde_json::Value;
use std::path::PathBuf;

pub type ConfigResult<T> = Result<T, ConfigError>;

/// Configuration scope indicating where a config file is located
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ConfigScope {
    /// Global user configuration (~/.config/opencode/opencode.json)
    Global,
    /// Project-specific configuration (opencode.json in project/git root)
    Project,
    /// Custom configuration (via OPENCODE_CONFIG environment variable)
    Custom,
}

impl ConfigScope {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Global => "global",
            Self::Project => "project",
            Self::Custom => "custom",
        }
    }
}

/// Represents a configuration file with its source location
#[derive(Debug, Clone)]
pub struct ConfigSource {
    pub scope: ConfigScope,
    pub path: PathBuf,
    pub content: Value,
}

/// Main configuration manager
pub struct ConfigManager {
    loader: loader::ConfigLoader,
    merger: merger::ConfigMerger,
    resolver: resolver::VariableResolver,
}

impl ConfigManager {
    pub fn new() -> Self {
        Self {
            loader: loader::ConfigLoader::new(),
            merger: merger::ConfigMerger::new(),
            resolver: resolver::VariableResolver::new(),
        }
    }

    /// Load and merge all configuration sources
    pub fn load_merged_config(&self) -> ConfigResult<Value> {
        // 1. Load all config sources in precedence order
        let sources = self.loader.load_all_sources()?;

        // 2. Merge configs in order
        let mut merged = Value::Object(serde_json::Map::new());
        for source in sources {
            self.merger.deep_merge(&mut merged, &source.content);
        }

        // 3. Resolve variables ({env:VAR}, {file:path})
        let resolved = self.resolver.resolve_variables(&merged)?;

        Ok(resolved)
    }

    /// Load config from a specific scope without merging
    pub fn load_scope(&self, scope: ConfigScope) -> ConfigResult<Option<Value>> {
        self.loader.load_scope(scope)
    }

    /// Save config to a specific scope
    pub fn save_scope(&self, scope: ConfigScope, config: &Value) -> ConfigResult<()> {
        self.loader.save_scope(scope, config)
    }

    /// Get all config sources with their metadata (for UI display)
    pub fn get_sources(&self) -> ConfigResult<Vec<ConfigSource>> {
        self.loader.load_all_sources()
    }

    /// Get the path for a specific config scope
    pub fn get_scope_path(&self, scope: ConfigScope) -> ConfigResult<PathBuf> {
        self.loader.get_scope_path(scope)
    }

    /// Check if a config file exists for a given scope
    pub fn scope_exists(&self, scope: ConfigScope) -> bool {
        self.loader.scope_exists(scope)
    }
}

impl Default for ConfigManager {
    fn default() -> Self {
        Self::new()
    }
}
